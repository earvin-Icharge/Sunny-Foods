// v0.9.6 (Earvin, 2026-12-16): "For sales or agents that create customers. They can add the discussed price for each
// product in the price line first then for approval of boss account."
// The agent types discussed prices when he adds a customer and later for his own customers; they wait; the office
// sees them but cannot decide; the boss approves, changes or rejects each one; the agent sees the result and
// orders at the approved price.
// LOCAL TEST COPY ONLY (scripts/e2e/local/start.sh): it makes a customer and prices.
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t44_discussed_prices.cjs
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium, BASE, OUT, newContext, login, openExact, clickTo, clickSave, fits360, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t44 writes records: run it on the local test copy only.");
const db = (sql) => execFileSync("psql", ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", "sf_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();
const NAME = "TEST Price Bistro";
if (db(`select count(*) from app.customers where name = '${NAME}'`) !== "0") throw new Error("This local copy already has the t44 customer. Start a fresh local copy first.");

const AGENT_LOGIN = "00000000-0000-0000-0000-0000000000a8";
const TEST_CAFE = "c0000000-0000-0000-0000-0000000000a7";   // a customer the test agent is NOT linked to
const product = (sku) => db(`select id from app.products where sku = '${sku}'`);
const RIB = product("ST-RIBEYE"), CHUCK = product("ST-CHUCK"), BBQ = product("SA-BBQ");
db(`update app.products set default_price = 500 where id = '${RIB}'; update app.products set default_price = 300 where id = '${CHUCK}';
    update app.products set default_price = 200 where id = '${BBQ}';`);
const toast = (page) => page.locator("div.fixed.inset-x-0 div.bg-st-problem:visible").first();   // the app's own red message
const CJK = /[一-鿿]/;
/** A picture for the preview page Earvin asked for: the phone screen with `target` just under the app's top bar. */
async function preview(page, target, file, height = 780) {
  await page.setViewportSize({ width: 360, height });
  await target.evaluate((el) => window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 96)));
  await page.screenshot({ path: path.join(OUT, file), fullPage: false });
  await page.setViewportSize({ width: 360, height: 780 });
}
/** Wait until the database shows the result of a save (the save itself is awaited with clickSave). */
async function until(sql, want, what) {
  let got = "";
  for (let i = 0; i < 40; i++) { got = db(sql); if (got === want) break; await new Promise((r) => setTimeout(r, 250)); }
  ok(got === want, `${what}${got === want ? "" : ` (database shows: ${got})`}`);
}
const waiting = (id) => `select coalesce(string_agg(p.sku || '=' || r.price, ',' order by p.sku), '') from app.customer_price_requests r join app.products p on p.id = r.product_id
  where r.customer_id = '${id}' and r.status = 'pending' and r.deleted_at is null`;
const special = (id) => `select coalesce(string_agg(p.sku || '=' || cp.price, ',' order by p.sku), '') from app.customer_prices cp join app.products p on p.id = cp.product_id
  where cp.customer_id = '${id}' and cp.deleted_at is null`;

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const setLang = (role, lang) => db(`update app.profiles set language = '${lang}' where email like 'test+${role}@%'`);
  try {
    const agent = await (await newContext(browser, { deviceScaleFactor: 2 })).newPage();
    agent.on("pageerror", (e) => errors.push(`agent: ${e}`));
    await login(agent, "agent", "/agent");

    // ---------------- A. add a customer with discussed prices; a refused save keeps the typed prices ----------------
    await openExact(agent, "/agent/customers/new");
    const form = agent.locator("form[data-agent-customer-form]");
    const box = (scope, productId) => scope.locator(`[data-price-row="${productId}"] input:visible`);
    await form.locator("[data-discussed-prices]:visible").waitFor({ timeout: 20000 });
    const boxes = await form.locator("[data-price-row]").count();
    ok(boxes === Number(db("select count(*) from app.products where active and archived_at is null and deleted_at is null")),
      `Add customer: one discussed-price box per product on sale (${boxes})`);
    ok((await form.locator(`[data-price-row="${RIB}"]`).innerText()).includes("500.00"), "Each box shows the product's regular price");
    await form.locator('input[name="name"]').fill(NAME);
    await form.locator('input[name="contact_person"]').fill("Bea Santos");
    await form.locator('input[name="phone"]').fill("0917 000 4444");
    await form.locator('input[name="email"]').fill("bea@nodot");   // the browser lets it through; the database says it is not complete
    await form.locator('textarea[name="address"]').fill("44 Test Street, Pasig");
    await box(form, RIB).fill("450");
    await box(form, CHUCK).fill("250");
    await box(form, BBQ).fill("180");
    ok(await fits360(agent), "Add customer with discussed prices fits 360 px");
    await agent.screenshot({ path: path.join(OUT, "t44_add_customer_prices.png"), fullPage: true });
    await preview(agent, form.locator("[data-discussed-prices]"), "t44_p1_add_customer.png", 640);
    await clickSave(agent, form.locator("button.btn-primary"));
    await toast(agent).waitFor({ timeout: 20000 });
    ok(db(`select count(*) from app.customers where name = '${NAME}'`) === "0" && db("select count(*) from app.customer_price_requests") === "0",
      "Refused save (incomplete email): no customer and no price is saved");
    ok(await box(form, RIB).inputValue() === "450" && await box(form, BBQ).inputValue() === "180", "After the refused save the typed prices are still in the form (G12)");
    await form.locator('input[name="email"]').fill("bea@example.com");
    await clickSave(agent, form.locator("button.btn-primary"));
    await agent.waitForURL((u) => u.pathname === "/agent/customers", { timeout: 20000 });
    const id = db(`select id from app.customers where name = '${NAME}'`);
    ok(db(`select status from app.customers where id = '${id}'`) === "pending", "The customer is saved and waits for approval");
    ok(db(waiting(id)) === "SA-BBQ=180.00,ST-CHUCK=250.00,ST-RIBEYE=450.00", `Three discussed prices wait (${db(waiting(id))})`);
    ok(db(special(id)) === "", "Nothing is the customer's price yet");
    const card = agent.locator(`[data-customer-card="${id}"]`);
    await card.waitFor({ timeout: 20000 });
    ok(await card.locator("[data-prices-waiting]").getAttribute("data-prices-waiting") === "3", "My customers: the card says 3 prices wait for approval");
    ok(await fits360(agent), "My customers fits 360 px");
    await agent.screenshot({ path: path.join(OUT, "t44_my_customers.png"), fullPage: true });

    // ---------------- B. the agent changes one waiting price and takes one back ----------------
    await clickTo(agent, card.locator("a[data-customer-prices]"), `/agent/customers/${id}/prices`);
    const pform = agent.locator("form[data-agent-prices-form]");
    await pform.locator(`[data-price-row="${RIB}"] [data-price-state="pending"]:visible`).waitFor({ timeout: 20000 });
    ok(await box(pform, RIB).inputValue() === "450" && await box(pform, product("ST-STRIP")).inputValue() === "", "Discussed prices: the waiting prices are in their boxes, the others are empty");
    await box(pform, RIB).fill("455");
    await box(pform, BBQ).fill("");
    await clickSave(agent, pform.locator("button.btn-primary"));
    await until(waiting(id), "ST-CHUCK=250.00,ST-RIBEYE=455.00", "A changed price replaces the waiting one; an emptied box takes its price back");
    await agent.locator(`form[data-agent-prices-form] [data-price-row="${BBQ}"]:not(:has([data-price-state]))`).waitFor({ timeout: 20000 });
    ok(await box(agent.locator("form[data-agent-prices-form]"), RIB).inputValue() === "455", "The page shows the new waiting price after the save");
    ok(await fits360(agent), "Discussed prices page fits 360 px");
    await agent.screenshot({ path: path.join(OUT, "t44_agent_prices_waiting.png"), fullPage: true });
    await preview(agent, agent.locator("main h1:visible").first(), "t44_p2_agent_waiting.png", 760);
    await agent.goto(`${BASE}/agent/customers/${TEST_CAFE}/prices`);
    ok(await agent.locator("main form[data-agent-prices-form]").count() === 0, "Another business's customer cannot be opened for discussed prices");

    // ---------------- C. the office sees them, but only the boss decides ----------------
    const office = await (await newContext(browser, { deviceScaleFactor: 2 })).newPage();
    office.on("pageerror", (e) => errors.push(`office: ${e}`));
    await login(office, "office", "/staff");
    await openExact(office, `/staff/customers/${id}`);
    const opanel = office.locator("[data-price-requests]:visible");
    await opanel.waitFor({ timeout: 20000 });
    ok(await opanel.locator("[data-price-request]").count() === 2 && await opanel.locator("[data-boss-only]:visible").count() === 1
      && await opanel.locator("button").count() === 0 && await opanel.locator("input").count() === 0,
      "Office staff: see the 2 waiting prices and 'only the boss', with no box and no button");
    ok(await office.locator("button[data-approve]").count() === 0 && await office.locator("[data-prices-first]:visible").count() === 1,
      "Office staff: cannot approve this new customer (it waits for the boss)");
    ok(await fits360(office), "Customer page (office) fits 360 px");
    await office.screenshot({ path: path.join(OUT, "t44_office_waits_for_boss.png"), fullPage: false });
    await preview(office, opanel, "t44_p3_office.png", 640);

    // ---------------- D. the boss: changes one price, rejects one, then approves the customer ----------------
    const boss = await (await newContext(browser, { deviceScaleFactor: 2 })).newPage();
    boss.on("pageerror", (e) => errors.push(`boss: ${e}`));
    await login(boss, "owner", "/staff");
    await openExact(boss, "/staff");
    await boss.locator('main a[href="/staff/customers?prices=1"]:visible').first().waitFor({ timeout: 20000 });
    ok(true, "Boss home: 'Discussed prices to approve' is in the to-do list");
    await openExact(boss, "/staff/customers?prices=1");
    ok(await boss.locator(`main a[href="/staff/customers/${id}"] [data-prices-waiting]`).count() === 1
      && await boss.locator('main a[href^="/staff/customers/"]:has([data-prices-waiting])').count() === 1,
      "Customers list (prices waiting): only this customer, with its badge");
    await clickTo(boss, boss.locator(`main a[href="/staff/customers/${id}"]`), `/staff/customers/${id}`);
    const panel = boss.locator("[data-price-requests]:visible");
    await panel.waitFor({ timeout: 20000 });
    ok(await panel.locator("[data-price-request]").count() === 2 && (await panel.innerText()).includes("Test Agent"), "Boss: sees 2 waiting prices and the agent's name");
    ok(await boss.locator("button[data-approve]").isDisabled() && await boss.locator("[data-prices-first]:visible").count() === 1,
      "Boss: 'Approve customer' waits until each price is decided");
    ok(await fits360(boss), "Customer page (boss) fits 360 px");
    await boss.screenshot({ path: path.join(OUT, "t44_boss_prices.png"), fullPage: false });
    await preview(boss, panel, "t44_p4_boss.png", 900);
    const reqId = (productId) => db(`select id from app.customer_price_requests where customer_id = '${id}' and product_id = '${productId}' and status = 'pending'`);
    const ribRow = panel.locator(`[data-price-request="${reqId(RIB)}"]`);
    const chuckRow = panel.locator(`[data-price-request="${reqId(CHUCK)}"]`);
    ok(await ribRow.locator("input").inputValue() === "455", "The box starts with the agent's price");
    await ribRow.locator("input").fill("460");
    await clickSave(boss, ribRow.locator("button[data-approve-price]"));
    await ribRow.waitFor({ state: "detached", timeout: 20000 });
    ok(db(special(id)) === "ST-RIBEYE=460.00", `Approved at the price the boss typed (${db(special(id))})`);
    ok(db(`select status || '|' || price || '|' || approved_price from app.customer_price_requests where customer_id = '${id}' and product_id = '${RIB}'`) === "approved|455.00|460.00",
      "The line keeps the agent's price and the approved price");
    await clickSave(boss, chuckRow.locator("button[data-reject-price]"));
    await boss.locator("[data-price-requests]").waitFor({ state: "detached", timeout: 20000 });
    ok(db(special(id)) === "ST-RIBEYE=460.00" && db(waiting(id)) === "", "Rejected: no price saved for that product, nothing waits any more");
    await boss.locator("button[data-approve]:enabled").waitFor({ timeout: 20000 });
    await clickSave(boss, boss.locator("button[data-approve]"));
    await boss.locator("button[data-approve]").waitFor({ state: "detached", timeout: 20000 });
    ok(db(`select status from app.customers where id = '${id}'`) === "approved", "Boss: approves the customer once every price is decided");
    ok(db(`select count(*) from app.notifications where user_id = '${AGENT_LOGIN}' and kind = 'price_request_decided' and data ->> 'customer_id' = '${id}'`) === "2",
      "The agent is told about each decision");

    // ---------------- E. the agent sees each result and orders at the approved price ----------------
    await openExact(agent, `/agent/customers/${id}/prices`);
    const pf = agent.locator("form[data-agent-prices-form]");
    await pf.locator(`[data-price-row="${RIB}"] [data-price-state="approved"]:visible`).waitFor({ timeout: 20000 });
    ok((await pf.locator(`[data-price-row="${RIB}"]`).innerText()).includes("460.00") && await pf.locator(`[data-price-row="${CHUCK}"] [data-price-state="rejected"]:visible`).count() === 1,
      "Agent: sees 'approved 460' and 'not approved' on the two products");
    await agent.screenshot({ path: path.join(OUT, "t44_agent_prices_decided.png"), fullPage: true });
    await preview(agent, agent.locator("main h1:visible").first(), "t44_p5_agent_decided.png", 760);
    await openExact(agent, `/agent/new-order/${id}`);
    await agent.locator("main button.card:visible").filter({ hasText: "460.00" }).first().waitFor({ timeout: 20000 });
    ok(true, "Ordering page: the approved price is the customer's price");

    // ---------------- F. an approved customer: new prices wait, the old price stays, the boss approves all ----------------
    await openExact(agent, `/agent/customers/${id}/prices`);
    await box(pf, RIB).fill("440");
    await box(pf, CHUCK).fill("280");
    await clickSave(agent, pf.locator("button.btn-primary"));
    await until(waiting(id), "ST-CHUCK=280.00,ST-RIBEYE=440.00", "Approved customer: two new discussed prices wait");
    ok(db(special(id)) === "ST-RIBEYE=460.00", "The old price stays until the boss approves");

    // ---------------- G. the same screens in Chinese ----------------
    setLang("owner", "zh-Hans"); setLang("agent", "zh-Hans");
    const bossZh = await (await newContext(browser)).newPage();
    bossZh.on("pageerror", (e) => errors.push(`boss (Chinese): ${e}`));
    await login(bossZh, "owner", "/staff");
    await openExact(bossZh, `/staff/customers/${id}`);
    const zpanel = bossZh.locator("[data-price-requests]:visible");
    await zpanel.waitFor({ timeout: 20000 });
    const texts = [await zpanel.locator("h2").innerText(), await zpanel.locator("button[data-approve-price]").first().innerText(),
      await zpanel.locator("button[data-reject-price]").first().innerText(), await zpanel.locator("button[data-approve-all-prices]").innerText(),
      (await zpanel.locator("[data-agent-price]").first().innerText()).split(":")[0].split("：")[0]];
    ok(texts.every((x) => CJK.test(x) && !/[A-Za-z]/.test(x)), `Boss panel in Chinese: title, buttons and labels (${texts.join(" | ")})`);
    ok(await fits360(bossZh), "Customer page (boss, Chinese) fits 360 px");
    await bossZh.screenshot({ path: path.join(OUT, "t44_boss_prices_zh.png"), fullPage: false });
    const agentZh = await (await newContext(browser)).newPage();
    agentZh.on("pageerror", (e) => errors.push(`agent (Chinese): ${e}`));
    await login(agentZh, "agent", "/agent");
    await openExact(agentZh, `/agent/customers/${id}/prices`);
    const zf = agentZh.locator("form[data-agent-prices-form]");
    await zf.locator(`[data-price-row="${RIB}"] [data-price-state="pending"]:visible`).waitFor({ timeout: 20000 });
    const ztexts = [await agentZh.locator("main h1:visible").first().innerText(), await zf.locator("button.btn-primary").innerText(),
      (await zf.locator(`[data-price-row="${RIB}"] [data-price-state]`).innerText()).replace(/[₱\d.,\s]/g, "")];
    ok(ztexts.every((x) => CJK.test(x) && !/[A-Za-z]/.test(x)) && !/[A-Za-z]/.test((await agentZh.title()).replace(/Sunny Foods/g, "")),
      `Agent page in Chinese: title, button, state and tab title (${ztexts.join(" | ")})`);
    ok(await fits360(agentZh), "Discussed prices page (Chinese) fits 360 px");
    await agentZh.screenshot({ path: path.join(OUT, "t44_agent_prices_zh.png"), fullPage: true });

    // the boss approves all at once
    await clickSave(bossZh, zpanel.locator("button[data-approve-all-prices]"));
    await bossZh.locator("[data-price-requests]").waitFor({ state: "detached", timeout: 20000 });
    ok(db(special(id)) === "ST-CHUCK=280.00,ST-RIBEYE=440.00" && db(waiting(id)) === "", `Approve all: both prices are now the customer's prices (${db(special(id))})`);
    await openExact(bossZh, "/staff/customers");
    ok(await bossZh.locator("[data-prices-banner]").count() === 0 && await bossZh.locator("[data-prices-waiting]").count() === 0, "Customers list: nothing waits any more");
  } catch (e) {
    ok(false, `t44 stopped: ${e.message}`);
  } finally {
    setLang("owner", "en"); setLang("agent", "en");
    ok(errors.length === 0, `No page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
    await browser.close();
    console.log(failures() ? `${failures()} FAILED` : "ALL PASS");
    process.exit(failures() ? 1 : 0);
  }
})();
