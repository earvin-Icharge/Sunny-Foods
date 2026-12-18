// v0.11.1 (Earvin, 2026-12-17): "many buttons switch off while saving, but nothing checks every form against a
// double tap. Not verified. - verify this"
// Since this release clickSave() in lib.cjs is a REAL double tap, so every save the other tests click (t25–t52) is
// double-tapped too. This test double-taps the kinds of save those tests do not reach, and counts the same rows
// before and after (exactly one new row each):
//   customer (order app): add to cart, try a voucher code, place the order, add an address
//   office (staff app):   place an order, press Enter twice in a form
//   boss (staff app):     Undo in the "saved" message
//   visitor:              "send reset link" on the login page
// It also proves the check is real: one link that is meant to stay on ("mark all as read", a second tap changes
// nothing there) must be counted as sent more than once.
// Each double tap holds the first save on its way to the server, so the second tap always comes while it is saving.
// LOCAL TEST COPY ONLY (scripts/e2e/local/start.sh). Run by scripts/e2e/run-all.sh after t52.
const { chromium, BASE, newContext, login, openExact, clickSave, doubleTap, localDb, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t53 makes test rows: run it on the local test copy only.");
const { sql: db, sqlAs: as } = localDb();

const OWNER = "00000000-0000-0000-0000-0000000000a1";
const CUSTOMER_LOGIN = "00000000-0000-0000-0000-0000000000a7", CUSTOMER = "c0000000-0000-0000-0000-0000000000a7";
const RIB = db(`select id from app.products where sku = 'ST-RIBEYE' and deleted_at is null and active and archived_at is null`);
const PATTY = db(`select id from app.products where sku = 'CP-PATTY' and deleted_at is null and active and archived_at is null`);
if (![RIB, PATTY].every((x) => /^[0-9a-f-]{36}$/.test(x))) throw new Error("A product this test uses is missing on this local copy.");
if (db(`select status from app.customers where id = '${CUSTOMER}' and deleted_at is null`) !== "approved") throw new Error("The TEST customer is not approved on this local copy.");
if (db(`select count(*) from app.categories where name = 'TEST T53 Category'`) !== "0") throw new Error("This local copy already has t53 rows. Start a fresh local copy first.");
const n = (q) => Number(db(q));
const one = (r, what) => ok(r.saves === 1, `${what}: the double tap sent the save once (button switched off while saving: ${r.off ? "yes" : "NO"}; sent ${r.saves}×)`);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    as(OWNER, `select test_support.stock_packs('${RIB}', 'T53', current_date, current_date + 10, 'freezer_1', 20)`);
    const day = db("select app.earliest_delivery_date()::text");

    // ---------------- A. customer, order app ----------------
    const customer = await (await newContext(browser)).newPage();
    customer.on("pageerror", (e) => errors.push(`customer: ${e}`));
    await login(customer, "customer", "/portal");
    // start from an empty cart, so the order below holds only what this test adds
    as(CUSTOMER_LOGIN, `update app.cart_items set deleted_at = now() where profile_id = '${CUSTOMER_LOGIN}' and customer_id = '${CUSTOMER}' and deleted_at is null`);
    await openExact(customer, "/portal");
    const cartQty = () => n(`select coalesce(sum(qty), 0) from app.cart_items where profile_id = '${CUSTOMER_LOGIN}' and customer_id = '${CUSTOMER}' and product_id = '${RIB}' and deleted_at is null`);
    let before = cartQty();
    await customer.locator('[data-product-tile="ST-RIBEYE"]:visible').click();
    one(await doubleTap(customer, customer.locator("[data-add-to-cart]:visible"), { path: "/api/portal/cart" }), "Order app, add to cart");
    ok(cartQty() === before + 1, `Order app, add to cart: the cart holds 1 more, not 2 (before ${before}, now ${cartQty()})`);

    await openExact(customer, "/portal/cart");
    const place = customer.locator("[data-place-order]:visible");
    await customer.locator("[data-place-order]:visible:not(:disabled)").waitFor({ timeout: 20000 });   // the price is worked out
    // a voucher code: each try is counted by the app (10 wrong tries lock the code box)
    const tries = () => n(`select count(*) from app.voucher_attempts where profile_id = '${CUSTOMER_LOGIN}'`);
    before = tries();
    await customer.locator("input.font-mono:visible").fill("T53-NO-SUCH-CODE");
    one(await doubleTap(customer, customer.locator("[data-apply-voucher]:visible"), { path: "/api/portal/quote" }), "Order app, try a voucher code");
    ok(tries() === before + 1, `Order app, voucher code: 1 try is counted, not 2 (before ${before}, now ${tries()})`);

    // place the order: pick-up, the earliest day, the first way to pay
    await customer.locator('label:has(input[name="method"]):visible').nth(2).click();
    await customer.locator('input[type="date"]:visible').fill(day);
    const orders = () => n(`select count(*) from app.orders where customer_id = '${CUSTOMER}'`);
    before = orders();
    const placed = await doubleTap(customer, place, { path: "/api/portal/orders" });
    one(placed, "Order app, place the order");
    await customer.waitForURL((u) => /^\/portal\/orders\/[0-9a-f-]{36}$/.test(u.pathname), { timeout: 30000 }).catch(() => { throw new Error("Order app: the order was not placed"); });
    ok(orders() === before + 1, `Order app, place the order: 1 new order, not 2 (before ${before}, now ${orders()})`);
    ok(placed.off, "Order app, place the order: the button stayed off until the order's page opened");

    await openExact(customer, "/portal/account");
    const box = customer.locator("[data-new-address]:visible");
    await box.locator("input.input").nth(0).fill("T53");
    await box.locator("input.input").nth(1).fill("53 Double Tap Street");
    const addresses = () => n(`select count(*) from app.customer_addresses where customer_id = '${CUSTOMER}' and label = 'T53' and deleted_at is null`);
    before = addresses();
    one(await doubleTap(customer, box.locator("button.btn-primary"), { path: "/api/portal/addresses" }), "Order app, add an address");
    ok(addresses() === before + 1, `Order app, add an address: 1 new address, not 2 (before ${before}, now ${addresses()})`);

    // the check is real: this link is meant to stay on (a second tap changes nothing), so its taps must be counted more than once
    await customer.locator("[data-toast]").first().waitFor({ state: "detached", timeout: 20000 }).catch(() => {});
    await customer.locator("[data-bell]:visible").first().click();
    const loose = await doubleTap(customer, customer.locator("[data-mark-all-read]:visible"));
    ok(!loose.off && loose.saves >= 2, `The check is real: a link that stays on while it saves is seen as sent ${loose.saves} times`);

    // ---------------- B. office, staff app ----------------
    const office = await (await newContext(browser)).newPage();
    office.on("pageerror", (e) => errors.push(`office: ${e}`));
    await login(office, "office", "/staff");
    await openExact(office, `/staff/orders/new?customer=${CUSTOMER}`);
    await office.locator('[data-product-card="ST-RIBEYE"]:visible').waitFor({ timeout: 20000 });
    await office.locator('[data-product-card="ST-RIBEYE"] [data-qty-plus]').click();
    await office.locator('select:has(option[value="pickup"]):visible').selectOption("pickup");
    await office.locator('input[type="date"]:visible').fill(day);
    await office.locator("[data-place-order]:visible:not(:disabled)").waitFor({ timeout: 20000 });
    before = orders();
    one(await doubleTap(office, office.locator("[data-place-order]:visible")), "Staff app, place an order");
    await office.waitForURL((u) => /^\/staff\/orders\/[0-9a-f-]{36}$/.test(u.pathname), { timeout: 30000 }).catch(() => { throw new Error("Staff app: the order was not placed"); });
    ok(orders() === before + 1, `Staff app, place an order: 1 new order, not 2 (before ${before}, now ${orders()})`);

    // the Enter key twice in a form (a form is also sent by Enter, not only by its button)
    const boss = await (await newContext(browser)).newPage();
    boss.on("pageerror", (e) => errors.push(`boss: ${e}`));
    await login(boss, "owner", "/staff");
    await openExact(boss, "/staff/products/categories");
    const fold = boss.locator("main details.mb-4").first();
    if (await fold.count()) await fold.locator("summary").click();
    await boss.locator('main form [name="name"]:visible').first().waitFor({ timeout: 20000 });
    const i = await boss.locator("main form").evaluateAll((fs) => fs.findIndex((x) => x.querySelector('[name="name"]') && !x.querySelector('[name="name"]').value));
    if (i < 0) throw new Error("Categories: no empty form on the page");
    const form = boss.locator("main form").nth(i);
    await form.locator('[name="name"]').fill("TEST T53 Category");
    const cats = () => n(`select count(*) from app.categories where name = 'TEST T53 Category'`);
    one(await doubleTap(boss, form.locator("button.btn-primary").last(), { enter: form.locator('[name="name"]') }), "Staff app, Enter twice in the category form");
    ok(cats() === 1, `Staff app, Enter twice: 1 new category, not 2 (now ${cats()})`);

    // ---------------- C. boss: Undo in the "saved" message ----------------
    await openExact(boss, `/staff/products/${PATTY}`);
    const history = () => n(`select count(*) from app.audit_log where table_name = 'products' and record_id = '${PATTY}'`);
    before = history();
    await clickSave(boss, boss.locator('[data-archive="on"]:visible'));
    const undo = boss.locator("[data-toast] [data-undo]:visible");
    await undo.waitFor({ timeout: 20000 });
    ok(db(`select (archived_at is not null)::text from app.products where id = '${PATTY}'`) === "true", "Staff app: the product is archived (set-up for Undo)");
    one(await doubleTap(boss, undo), "Staff app, Undo");
    await boss.locator('[data-archive="on"]:visible').waitFor({ timeout: 20000 });
    ok(db(`select (archived_at is null)::text from app.products where id = '${PATTY}'`) === "true" && history() === before + 2,
      `Staff app, Undo: the product is back and its history has 2 new lines (archive, undo), not 3 (new lines: ${history() - before})`);

    // ---------------- D. visitor: "send reset link" ----------------
    const visitor = await (await newContext(browser)).newPage();
    visitor.on("pageerror", (e) => errors.push(`visitor: ${e}`));
    await visitor.goto(`${BASE}/staff/login`);
    await visitor.locator("main button.mt-3:visible").click();
    await visitor.locator("[data-send-reset]:visible").waitFor({ timeout: 20000 });
    await visitor.locator('main input[type="email"]:visible').fill("test+t53-nobody@sunnyfoods.com.ph");
    one(await doubleTap(visitor, visitor.locator("[data-send-reset]:visible"), { match: (r) => r.method() === "POST" && r.url().includes("/auth/v1/recover") }), "Login page, send reset link");
  } catch (e) {
    ok(false, `t53 stopped: ${e.message}`);
  } finally {
    db(`update app.products set archived_at = null where id = '${PATTY}' and archived_at is not null`);
    db(`update app.customer_addresses set deleted_at = now() where customer_id = '${CUSTOMER}' and label = 'T53' and deleted_at is null`);
    db(`update app.categories set deleted_at = now() where name = 'TEST T53 Category' and deleted_at is null`);
    ok(errors.length === 0, errors.length ? `Page errors: ${errors.join(" | ")}` : "No page errors");
    await browser.close();
  }
  console.log(failures() ? `T53 DOUBLE TAP: ${failures()} FAILED` : "T53 DOUBLE TAP: ALL PASS");
  process.exit(failures() ? 1 : 0);
})();
