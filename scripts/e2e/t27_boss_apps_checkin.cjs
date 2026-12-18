// Boss login in the agent app and the order app (his own records) + agent check-in / check-out with location.
// LOCAL TEST COPY ONLY (scripts/e2e/local/start.sh): it makes an agent record, check-ins and one order.
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t27_boss_apps_checkin.cjs
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium, BASE, OUT, newContext, login, openExact, clickSave, fits360, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t27 writes records: run it on the local test copy only.");
const db = (sql) => execFileSync("psql", ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", "sf_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();
if (db("select count(*) from app.agent_checkins") !== "0" || db("select count(*) from app.profiles where own_agent_id is not null or own_customer_id is not null") !== "0")
  throw new Error("This local copy already has check-ins or boss links. Start a fresh local copy first (scripts/e2e/local/start.sh).");

const OWNER = "00000000-0000-0000-0000-0000000000a1";
const TEST_AGENT = "a0000000-0000-0000-0000-0000000000a8";
const TEST_CAFE = "c0000000-0000-0000-0000-0000000000a7";
// two places far apart, so a mixed-up line would show: the boss in Makati, the agent in Cebu
const MAKATI = { latitude: 14.5547, longitude: 121.0244, accuracy: 15 };
const CEBU = { latitude: 10.3157, longitude: 123.8854, accuracy: 40 };
// set-up on the local copy: one product with a price and stock, and a second customer nobody is linked to
const PRODUCT = db("select id from app.products where sku = 'ST-RIBEYE'");
const OTHER_CUSTOMER = "c0000000-0000-0000-0000-0000000000b7";
db(`update app.products set default_price = 1000 where id = '${PRODUCT}';
    insert into app.customers (id, name, status, address) values ('${OTHER_CUSTOMER}', 'TEST Other Cafe', 'approved', 'Pasig');
    set role authenticated; select set_config('request.jwt.claims', '{"sub":"${OWNER}"}', false);
    select test_support.stock_packs('${PRODUCT}', 'T27', current_date, current_date + 10, 'freezer_1', 50);`);
const withPlace = (browser, place) => newContext(browser, { geolocation: place, permissions: ["geolocation"] });
const onPath = (page) => new URL(page.url()).pathname;
/** Tap Check in / Check out and wait for the card itself to show the new state (never a pause). */
async function tapCheck(page, kind) {
  await page.locator(`[data-checkin-btn="${kind}"]`).click();
  await page.locator(`[data-checkin-state="${kind === "in" ? "in" : "out"}"] [data-checkin-btn="${kind === "in" ? "out" : "in"}"]`).waitFor({ timeout: 30000 });
}
/**
 * A call to the order app's server from the page itself (same login, same page address as a real tap).
 * A write carries a key of its own, as the app's own api() sends it (one key per save, rule #67/#85): the test
 * copy refuses a write without one.
 */
const call = (page, url, body) => page.evaluate(async ([u, b]) => {
  const r = await fetch(u, b ? { method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, body: JSON.stringify(b) } : undefined);
  return { status: r.status, json: await r.json().catch(() => null) };
}, [url, body ?? null]);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const watch = (page, who) => page.on("pageerror", (e) => errors.push(`${who}: ${e.message}`));
  try {
    // ---------------- A. the boss in the AGENT app ----------------
    const bossCtx = await withPlace(browser, MAKATI);
    const boss = await bossCtx.newPage();
    watch(boss, "boss");
    await login(boss, "owner", "/agent");
    ok(onPath(boss) === "/agent", "Boss: the boss login is accepted at the agent app's login page");
    await boss.locator('main[data-boss-no-record="agent"]').waitFor({ timeout: 20000 });
    ok(true, "Boss, no agent record yet: sees the page with the steps (not a blank or 'locked' page)");
    ok(await fits360(boss), "Steps page fits 360 px");
    await boss.screenshot({ path: path.join(OUT, "t27_boss_no_agent_record.png"), fullPage: true });

    // staff app: Add agent with "This agent is me"
    await openExact(boss, "/staff/agents/new");
    const form = boss.locator("main form", { has: boss.locator('input[name="name"]') });
    await form.locator('input[name="name"]').fill("TEST Boss Agent");
    ok(await form.locator('input[name="create_login"]').count() === 1 && await form.locator('input[name="create_login"]').isChecked(),
      "Add agent: 'create a login' is offered and already ticked when the form opens (the steps given to Earvin say so; guard, lesson L-035)");
    await form.locator('input[name="own_record"]').check();
    ok(await form.locator('input[name="create_login"]').count() === 0, "Add agent: ticking 'This agent is me' removes 'create a login'");
    ok(await fits360(boss), "Add agent form fits 360 px");
    await boss.screenshot({ path: path.join(OUT, "t27_add_agent_is_me.png"), fullPage: true });
    const loginsBefore = db("select count(*) from auth.users");   // other tests add logins: compare with before (L-047)
    await Promise.all([boss.waitForURL((u) => /^\/staff\/agents\/[0-9a-f-]{36}$/.test(u.pathname), { timeout: 30000 }), form.locator("button.btn-primary").click()]);
    const bossAgent = onPath(boss).split("/").pop();
    ok(db(`select own_agent_id from app.profiles where id = '${OWNER}'`) === bossAgent, "Saved: the new agent record is the boss's own");
    ok(db(`select count(*) from app.agents where id = '${bossAgent}' and profile_id is null and name = 'TEST Boss Agent'`) === "1"
      && db("select count(*) from auth.users") === loginsBefore, "Saved: no separate login was made for it");
    await boss.locator('[data-own-card="mine"]').waitFor({ timeout: 20000 });
    ok(await boss.locator('[data-own-card="mine"] [data-own-open]').getAttribute("href") === "/agent", "Agent page: card 'this is your own agent record' with the link to the agent app");
    ok(await boss.locator('[data-create-login]').count() === 0, "Agent page: no 'create a separate login' button on the boss's own record");
    ok(await fits360(boss), "Agent page with the card fits 360 px");
    await boss.screenshot({ path: path.join(OUT, "t27_agent_page_own_card.png") });
    await openExact(boss, `/staff/agents/${TEST_AGENT}`);
    ok(await boss.locator("[data-own-card]").count() === 0, "An agent who has his own login: no 'use it yourself' card");
    db(`insert into app.agents (id, name, referral_code) values ('a0000000-0000-0000-0000-0000000000b9', 'TEST Free Agent', 'TEST-FREE')`);
    await openExact(boss, "/staff/agents/a0000000-0000-0000-0000-0000000000b9");
    ok(await boss.locator('[data-create-login]').count() === 1 && await boss.locator('[data-own-card="free"]').count() === 1,
      "An agent record with no login: both 'create a login' and 'use it yourself' are offered (proves the check above is real)");

    // agent app: he is that agent
    await openExact(boss, "/agent");
    await boss.locator('[data-checkin-state="out"]').waitFor({ timeout: 20000 });
    ok((await boss.locator("main h1").first().innerText()).includes("TEST Boss Agent"), "Boss in the agent app: the home page of his own agent record");
    await tapCheck(boss, "in");
    const inRow = db(`select in_lat || ',' || in_lng || ',' || in_accuracy_m || ',' || (out_at is null) || ',' || profile_id || ',' || (work_date = app.today()) from app.agent_checkins where agent_id = '${bossAgent}'`);
    ok(inRow === `14.554700,121.024400,15,true,${OWNER},true`, `Check in: saved with the phone's place, exactness, the boss's login and today's date (${inRow})`);
    ok(await fits360(boss), "Agent home with the check-in card fits 360 px");
    await boss.screenshot({ path: path.join(OUT, "t27_agent_home_checked_in.png"), fullPage: true });
    await bossCtx.setGeolocation({ latitude: 14.5601, longitude: 121.0301, accuracy: 22 });
    await tapCheck(boss, "out");
    const outRow = db(`select out_lat || ',' || out_lng || ',' || out_accuracy_m || ',' || (out_at >= in_at) from app.agent_checkins where agent_id = '${bossAgent}'`);
    ok(outRow === "14.560100,121.030100,22,true", `Check out: saved with the new place (${outRow})`);
    ok(await boss.locator("[data-checkin-line]").count() === 1 && db("select count(*) from app.agent_checkins") === "1", "One line for the day, shown on the card");
    await boss.screenshot({ path: path.join(OUT, "t27_agent_home_checked_out.png"), fullPage: true });
    for (const p of ["/agent/customers", "/agent/orders", "/agent/commissions", "/agent/payouts", "/agent/account"]) await openExact(boss, p);
    ok(true, "Boss in the agent app: customers, orders, commissions, payouts and account pages open");
    // his own account inside the agent app (0034; 0033 refused it without a message): the language choice is saved
    const savedLanguage = async (want) => {
      for (let i = 0; i < 50 && db(`select language from app.profiles where id = '${OWNER}'`) !== want; i++) await boss.waitForTimeout(200);   // ends as soon as it is saved
      return db(`select language from app.profiles where id = '${OWNER}'`);
    };
    await boss.locator("header select:visible").first().selectOption("tl");
    ok(await savedLanguage("tl") === "tl", `Boss in the agent app: his language choice is saved to his account (saved: ${await savedLanguage("tl")})`);
    await boss.locator("header select:visible").first().selectOption("en");
    ok(await savedLanguage("en") === "en", "Boss in the agent app: and changed back");
    // in the same browser the staff app is unchanged for him
    await openExact(boss, "/staff/orders");
    await openExact(boss, "/staff/settings/users");
    ok(true, "Boss: the staff app still opens as before (orders, users)");

    // ---------------- B. a real agent ----------------
    const noPlace = await (await newContext(browser)).newPage();   // location not allowed on this phone
    watch(noPlace, "agent without location");
    await login(noPlace, "agent", "/agent");
    await noPlace.locator('[data-checkin-btn="in"]').click();
    await noPlace.locator('p[role="alert"][data-checkin-error="denied"]').waitFor({ timeout: 30000 });
    ok(db(`select count(*) from app.agent_checkins where agent_id = '${TEST_AGENT}'`) === "0", "Agent, location not allowed: clear message, nothing saved");
    ok(await fits360(noPlace), "Message 'location not allowed' fits 360 px");
    await noPlace.screenshot({ path: path.join(OUT, "t27_agent_location_denied.png"), fullPage: true });

    const agent = await (await withPlace(browser, CEBU)).newPage();
    watch(agent, "agent");
    await login(agent, "agent", "/agent");
    await tapCheck(agent, "in");
    ok(db(`select in_lat || ',' || in_lng || ',' || in_accuracy_m from app.agent_checkins where agent_id = '${TEST_AGENT}' and out_at is null`) === "10.315700,123.885400,40", "Agent: check in saved with his own place");
    ok(await agent.locator("[data-checkin-line]").count() === 1, "Agent: sees only his own line (not the boss's)");
    await agent.goto(`${BASE}/staff/hr/agent-checkins`);
    ok(onPath(agent) !== "/staff/hr/agent-checkins", `Agent: cannot open the list of all agents (sent to ${onPath(agent)})`);

    // ---------------- C. who sees the locations ----------------
    const hr = await (await newContext(browser)).newPage();
    watch(hr, "hr");
    await login(hr, "hr", "/staff");
    await openExact(hr, "/staff/hr/agent-checkins");
    await hr.locator('[data-checkin-count="2"]').waitFor({ timeout: 20000 });
    const maps = await hr.locator("a[data-map]").evaluateAll((a) => a.map((x) => `${x.dataset.map}:${x.getAttribute("href")}`).sort());
    ok(JSON.stringify(maps) === JSON.stringify(["in:https://www.google.com/maps?q=10.315700,123.885400", "in:https://www.google.com/maps?q=14.554700,121.024400", "out:https://www.google.com/maps?q=14.560100,121.030100"]),
      `HR: both agents' lines with a map link for each saved place (${maps.length} links)`);
    ok(await hr.locator('[data-out="none"]').count() === 1, "HR: the agent who has not checked out is marked");
    ok(await fits360(hr), "HR list fits 360 px");
    await hr.screenshot({ path: path.join(OUT, "t27_hr_agent_checkins.png"), fullPage: true });
    await Promise.all([hr.waitForURL((u) => u.searchParams.get("agent") === bossAgent, { timeout: 20000 }), hr.locator(`[data-checkin-row="${bossAgent}"] a[data-agent-link]`).click()]);
    await hr.locator(`[data-agent-shown="${bossAgent}"]`).waitFor({ timeout: 20000 });
    ok(await hr.locator("[data-checkin-row]").count() === 1 && await hr.locator('[data-checkin-count="1"]').count() === 1, "HR: tapping a name shows that agent's last 31 days");
    await hr.screenshot({ path: path.join(OUT, "t27_hr_one_agent.png"), fullPage: true });
    await hr.goto(`${BASE}/staff/agents`);
    ok(onPath(hr) !== "/staff/agents", "HR: still cannot open the Agents part");

    await openExact(boss, "/staff/hr/agent-checkins");
    ok(await boss.locator('[data-checkin-count="2"]').count() === 1, "Boss (staff app): sees every check-in");
    for (const role of ["master", "office", "warehouse", "driver"]) {
      const p = await (await newContext(browser)).newPage();
      await login(p, role, "/staff");
      await p.goto(`${BASE}/staff/hr/agent-checkins`);
      ok(onPath(p) !== "/staff/hr/agent-checkins", `${role}: cannot open the agent check-ins (sent to ${onPath(p)})`);
      await p.context().close();
    }

    // ---------------- D. the boss in the ORDER app ----------------
    await boss.goto(`${BASE}/portal/login?password=1`);
    await openExact(boss, "/portal");
    await boss.locator('main[data-boss-no-record="customer"]').waitFor({ timeout: 20000 });
    ok(true, "Boss, no customer record yet: the order app shows the page with the steps");
    await boss.screenshot({ path: path.join(OUT, "t27_boss_no_customer_record.png"), fullPage: true });
    await openExact(boss, `/staff/customers/${TEST_CAFE}`);
    await boss.locator('[data-own-card="free"]').waitFor({ timeout: 20000 });
    await clickSave(boss, boss.locator('[data-own-card="free"] [data-own-record="use"]'));
    await boss.locator('[data-own-card="mine"]').waitFor({ timeout: 20000 });
    ok(db(`select own_customer_id from app.profiles where id = '${OWNER}'`) === TEST_CAFE, "Customer page: 'Use my boss login for this customer' saved");
    ok(await fits360(boss), "Customer page with the card fits 360 px");
    await boss.screenshot({ path: path.join(OUT, "t27_customer_page_own_card.png") });
    await openExact(boss, "/portal");
    ok(await boss.locator("main[data-boss-no-record]").count() === 0, "Boss in the order app: the catalog page opens");
    const cat = await call(boss, "/api/portal/catalog");
    ok(cat.status === 200 && cat.json?.items?.length > 0, `Order app: the catalog answers for the boss as a customer (${cat.json?.items?.length ?? 0} products)`);
    ok(Number(cat.json?.items?.find?.((i) => i.id === PRODUCT)?.price) === 1000, "Order app: the test product shows its price");
    const cart = await call(boss, "/api/portal/cart", { product_id: PRODUCT, qty: 2, mode: "set" });
    ok(cart.status === 200 && db(`select count(*) from app.cart_items where profile_id = '${OWNER}' and customer_id = '${TEST_CAFE}' and deleted_at is null`) === "1", "Order app: adding to the cart saves a line for his own customer record");
    await openExact(boss, "/portal/cart");
    // a real order, placed by the boss as this customer
    const opts = await call(boss, "/api/portal/checkout-options");
    const day = opts.json?.settings?.earliest_date;
    const placed = await call(boss, "/api/portal/orders", { delivery_method: "pickup", delivery_date: day, payment_method: "cash" });
    const orderId = placed.json?.data?.order_id;
    const o1 = orderId ? db(`select customer_id || ',' || placed_by || ',' || coalesce(agent_id::text, 'no agent') || ',' || total || ',' || source from app.orders where id = '${orderId}'`) : JSON.stringify(placed.json);
    ok(o1 === `${TEST_CAFE},${OWNER},no agent,2000.00,portal`, `Order app: the boss places a real order for his own customer record (${o1})`);
    await openExact(boss, "/portal/orders");
    await openExact(boss, `/portal/orders/${orderId}`);
    await openExact(boss, "/portal/account");
    ok(true, "Boss in the order app: cart, orders, the new order and account pages open");
    await openExact(boss, `/staff/orders/${orderId}`);
    ok(true, "Boss in the staff app: the same order opens there");

    // a real order in the AGENT app, for a customer linked to his own agent record
    db(`insert into app.agent_customers (agent_id, customer_id, start_date) values ('${bossAgent}', '${TEST_CAFE}', current_date - 1)`);
    await openExact(boss, "/agent/customers");
    await openExact(boss, `/agent/new-order/${TEST_CAFE}`);
    const cart2 = await call(boss, "/api/portal/cart", { customer_id: TEST_CAFE, product_id: PRODUCT, qty: 3, mode: "set" });
    const placed2 = await call(boss, "/api/portal/orders", { customer_id: TEST_CAFE, delivery_method: "pickup", delivery_date: day, payment_method: "cash" });
    const order2 = placed2.json?.data?.order_id;
    const o2 = order2 ? db(`select customer_id || ',' || placed_by || ',' || coalesce(agent_id::text, 'no agent') || ',' || total || ',' || source from app.orders where id = '${order2}'`) : JSON.stringify([cart2.json, placed2.json]);
    ok(o2 === `${TEST_CAFE},${OWNER},${bossAgent},3000.00,agent`, `Agent app: the boss places a real order as his own agent record (${o2})`);
    await openExact(boss, `/agent/orders/${order2}`);
    const other = await call(boss, "/api/portal/cart", { customer_id: OTHER_CUSTOMER, product_id: PRODUCT, qty: 1, mode: "set" });
    ok(other.status === 400 && db(`select count(*) from app.cart_items where customer_id = '${OTHER_CUSTOMER}'`) === "0", "Agent app: the boss cannot order for a customer that is not linked to his agent record");
    await boss.screenshot({ path: path.join(OUT, "t27_boss_order_app.png") });
    // he is a customer there, nothing more: a staff-only call from the order app is refused
    const asStaff = await call(boss, "/api/hr/attendance?month=2026-12");
    ok(asStaff.status === 401 || asStaff.status === 403, `Order app: a staff-only call sent from an order-app page is refused (${asStaff.status})`);

    // ---------------- E. everyone else is still kept to their own app ----------------
    for (const [role, area] of [["office", "/agent"], ["office", "/portal"], ["customer", "/agent"], ["agent", "/portal"], ["hr", "/agent"]]) {
      const p = await (await newContext(browser)).newPage();
      const left = await login(p, role, area).then(() => true, () => false);
      ok(!left && onPath(p).endsWith("/login"), `${role} at ${area}/login: still refused (wrong app)`);
      await p.context().close();
    }

    // the boss's read-only "View as" preview still works and still saves nothing
    await bossCtx.addCookies([{ name: "sf_view_as", value: "00000000-0000-0000-0000-0000000000a8", url: BASE }]);
    await openExact(boss, "/agent");
    ok((await boss.locator("main h1").first().innerText()).includes("Test Agent"), "View as (preview): the boss sees the other agent's home page");
    const before = db("select count(*) || ':' || count(out_at) from app.agent_checkins");
    await boss.locator('[data-checkin-btn="out"]').click();
    await boss.locator('[data-checkin-btn="out"]:not([disabled])').waitFor({ timeout: 30000 });
    await boss.waitForResponse((r) => r.request().method() === "POST", { timeout: 5000 }).catch(() => {});
    ok(db("select count(*) || ':' || count(out_at) from app.agent_checkins") === before, "View as (preview): tapping Check out saves nothing");
    await bossCtx.clearCookies({ name: "sf_view_as" });

    // ---------------- F. a phone answers with a rough place first (Wi-Fi / network), the exact one (GPS) seconds later ----------------
    // Reported by Earvin 2026-12-15: his check-in saved the first, rough answer (lesson L-036).
    const ROUGH = { latitude: 14.6, longitude: 121.05, accuracy: 800 };
    const EXACT = { latitude: 14.5995, longitude: 120.9842, accuracy: 9 };
    const gpsCtx = await withPlace(browser, ROUGH);
    const gps = await gpsCtx.newPage();
    watch(gps, "agent, rough then exact");
    await login(gps, "agent", "/agent");                       // this agent is still checked in from part B
    await gps.locator('[data-checkin-btn="out"]').click();
    // the button itself says how exact the best answer is so far; the old code never waited
    const kept = await gps.locator('[data-checkin-btn][data-checkin-live="800"]').waitFor({ timeout: 8000 }).then(() => true, () => false);
    ok(kept, "Rough first answer (within 800 m): the app keeps looking, it does not save yet");
    ok(db(`select count(*) from app.agent_checkins where agent_id = '${TEST_AGENT}' and out_at is not null`) === "0", "Nothing is saved while it is still looking");
    await gpsCtx.setGeolocation(EXACT);
    await gps.locator('[data-checkin-state="out"] [data-checkin-btn="in"]').waitFor({ timeout: 30000 });
    ok(db(`select out_lat || ',' || out_lng || ',' || out_accuracy_m from app.agent_checkins where agent_id = '${TEST_AGENT}' and out_at is not null`) === "14.599500,120.984200,9",
      "Rough answer first, exact answer later: the exact place is saved");
    // only a rough place can be found (a computer, or a phone deep indoors): it is still saved, after the full wait
    await gpsCtx.setGeolocation(ROUGH);
    const t0 = Date.now();
    await tapCheck(gps, "in");
    const waited = Date.now() - t0;
    ok(db(`select in_lat || ',' || in_lng || ',' || in_accuracy_m from app.agent_checkins where agent_id = '${TEST_AGENT}' and out_at is null`) === "14.600000,121.050000,800" && waited >= 10000,
      `Only a rough answer: saved with "within 800 m" after looking for ${Math.round(waited / 1000)} s (at least 10)`);

    ok(errors.length === 0, `No page errors (${errors.join(" | ") || "none"})`);
  } catch (e) {
    console.log("STOPPED:", e.message);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
  console.log(failures() === 0 && !process.exitCode ? "\nT27 BOSS APPS + CHECK-IN: ALL PASS" : `\nT27 BOSS APPS + CHECK-IN: ${failures()} FAIL${process.exitCode ? " (stopped early)" : ""}`);
  if (failures()) process.exitCode = 1;
})();
