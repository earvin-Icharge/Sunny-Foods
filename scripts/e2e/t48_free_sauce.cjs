// v0.10.0 (Earvin, 2026-12-17): "During orders of customers there should also be options to give or not packs of
// sauce and counts how many sauce to give. These packs of sauce should be counted from stocks also."
// Answers: free; the 3 sauces (same stock as the sauces that are sold); office staff only; the number is typed each time.
// What is checked: the panel on the staff order page (give / change / remove), the New order and Edit order forms,
// the bill does not change, the packs are held from the sauce stock and leave it at packing, the customer sees the
// packs, the warehouse and the customer cannot give them, the Owner-only category box, and the Chinese texts.
// The test puts prices and languages back at the end; the orders it makes stay (TEST customer, local copy).
// LOCAL TEST COPY ONLY (scripts/e2e/local/start.sh).
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t48_free_sauce.cjs
const fs = require("fs");
const path = require("path");
const { chromium, BASE, OUT, newContext, login, loginInLanguage, openExact, clickSave, fits360, localDb, preview, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t48 makes orders and changes stock: run it on the local test copy only.");
const { sql: db, sqlAs: as, sqlTried: tried } = localDb();   // as(user, sql): run as a TEST login; tried(user, sql): try and undo

const OWNER = "00000000-0000-0000-0000-0000000000a1", OFFICE = "00000000-0000-0000-0000-0000000000a3", WAREHOUSE = "00000000-0000-0000-0000-0000000000a4";
const CUSTOMER_LOGIN = "00000000-0000-0000-0000-0000000000a7", CUSTOMER = "c0000000-0000-0000-0000-0000000000a7";
const product = (sku) => db(`select id from app.products where sku = '${sku}' and deleted_at is null`);
const RIB = product("ST-RIBEYE"), BP = product("SA-BPEP"), MU = product("SA-MUSH"), BBQ = product("SA-BBQ");
if (![RIB, BP, MU, BBQ].every((x) => /^[0-9a-f-]{36}$/.test(x))) throw new Error("A product this test uses is missing on this local copy.");
if (db(`select count(*) from app.products p join app.categories c on c.id = p.category_id where c.is_sauce and p.id in ('${BP}','${MU}','${BBQ}')`) !== "3")
  throw new Error("The 3 sauces are not marked as free sauce packs on this local copy. Start a fresh local copy first.");
if (db(`select status from app.customers where id = '${CUSTOMER}' and deleted_at is null`) !== "approved") throw new Error("The TEST customer is not approved on this local copy.");

const sauceLines = (order) => db(`select coalesce(string_agg(p.sku || ':' || i.qty::int, ',' order by p.sku), '') from app.order_items i join app.products p on p.id = i.product_id
  where i.order_id = '${order}' and i.deleted_at is null and i.price_source = 'sauce'`);
const bill = (order) => db(`select subtotal || '/' || total || '/' || vat_amount || '/' || commission_base from app.orders where id = '${order}'`);
const freeStock = (id) => Number(db(`select app.product_stock('${id}') - app.product_reserved('${id}')`));
const stock = (id) => Number(db(`select app.product_stock('${id}')`));
const language = (role) => db(`select language from app.profiles where email like 'test+${role}@%'`);
const prices = () => db(`select string_agg(sku || '=' || default_price, ',' order by sku) from app.products where id in ('${RIB}','${BP}','${MU}','${BBQ}')`);
const before = { prices: prices(), office: language("office") };
const restore = () => {
  for (const pair of before.prices.split(",")) { const [sku, price] = pair.split("="); db(`update app.products set default_price = ${Number(price)} where sku = '${sku}'`); }
  db(`update app.profiles set language = '${before.office}' where email like 'test+office@%'`);
  db(`update app.categories set is_sauce = true where name = 'Sauces'`);
};
/** Wait until the database shows the result of a save. */
async function until(read, want, what) {
  let got = "";
  for (let i = 0; i < 40; i++) { got = read(); if (got === want) break; await new Promise((r) => setTimeout(r, 250)); }
  ok(got === want, `${what}${got === want ? "" : ` (database shows: ${got}, expected: ${want})`}`);
}
const count = (page, sel) => page.locator(sel).count();
const row = (page, id) => page.locator(`[data-sauce-row="${id}"]:visible`);
const shot = (page, name) => page.screenshot({ path: path.join(OUT, name), fullPage: true });

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    // ---------------- set-up: prices (a sauce has a price, so "free" is really tested), stock, a customer's order ----------------
    db(`update app.products set default_price = 1000 where id = '${RIB}'`);
    db(`update app.products set default_price = 50 where id in ('${BP}','${MU}','${BBQ}')`);
    as(OWNER, `select test_support.stock_packs('${RIB}', 'T48', current_date, current_date + 10, 'freezer_1', 20)`);
    as(OWNER, `select test_support.stock_packs('${BP}', 'T48S', current_date, current_date + 90, 'freezer_1', 10)`);
    as(OWNER, `select test_support.stock_packs('${MU}', 'T48S', current_date, current_date + 90, 'freezer_1', 5)`);
    const placed = JSON.parse(as(CUSTOMER_LOGIN, `select app.place_order(jsonb_build_object('customer_id', '${CUSTOMER}', 'delivery_method', 'pickup',
      'delivery_date', app.earliest_delivery_date()::text, 'payment_method', 'cod', 'items', jsonb_build_array(jsonb_build_object('product_id', '${RIB}', 'qty', 2))))`));
    if (!placed.ok) throw new Error(`The TEST customer's order was not saved: ${JSON.stringify(placed.errors)}`);
    const order = placed.order_id;
    const billBefore = bill(order);
    ok(db(`select status || '/' || source from app.orders where id = '${order}'`) === "new/portal" && Number(billBefore.split("/")[1]) === 2000,
      `Set-up: the customer's own order waits as New, total 2,000 (bill: ${billBefore})`);
    const freeBP = freeStock(BP), freeMU = freeStock(MU);

    // ---------------- A. the office gives sauce packs on the customer's order ----------------
    const office = await (await newContext(browser)).newPage();
    office.on("pageerror", (e) => errors.push(`office: ${e}`));
    await login(office, "office", "/staff");
    await openExact(office, `/staff/orders/${order}`);
    const section = office.locator("[data-sauce-section]:visible");
    await section.waitFor({ timeout: 20000 });
    ok(await count(office, '[data-sauce-picker][data-sauce-on="no"]') === 1 && await count(office, "[data-sauce-row]") === 0,
      "Order page: the sauce panel opens on \"no sauce\" with no number boxes");
    await office.locator('[data-sauce-give="yes"]:visible').click();
    await row(office, BP).waitFor({ timeout: 20000 });
    ok(await count(office, "[data-sauce-row]:visible") === 3, "Order page: choosing to give shows the 3 sauces");
    ok(Number(await row(office, BP).locator("[data-sauce-available]").getAttribute("data-sauce-available")) === freeBP
      && Number(await row(office, MU).locator("[data-sauce-available]").getAttribute("data-sauce-available")) === freeMU,
      `Order page: each sauce shows its free stock (${freeBP} and ${freeMU})`);
    // "give" with no number typed is refused and nothing is saved (the refused case, lesson L-037)
    await office.locator("[data-sauce-save]:visible").click();
    await section.locator(".text-st-problem li").first().waitFor({ timeout: 20000 });
    ok(sauceLines(order) === "" && await count(office, '[data-sauce-picker][data-sauce-on="yes"]') === 1, "Order page: \"give\" with no number is refused with a message, the choice stays");
    await row(office, BP).locator("[data-sauce-qty]").fill("3");
    await row(office, MU).locator("[data-sauce-plus]").click();
    ok(await office.locator("[data-sauce-total]:visible").getAttribute("data-sauce-total") === "4", "Order page: the panel counts the packs to give (3 + 1 = 4)");
    await row(office, BBQ).locator("[data-sauce-qty]").fill("99");
    await row(office, BBQ).locator("[data-sauce-short]").waitFor({ timeout: 20000 });
    ok(await count(office, "[data-sauce-short]:visible") === 1, "Order page: a number above the free stock shows a warning");
    await row(office, BBQ).locator("[data-sauce-qty]").fill("0");
    ok(await fits360(office), "Order page with the sauce panel fits 360 px");
    await section.scrollIntoViewIfNeeded();
    await shot(office, "t48_order_panel.png");
    await clickSave(office, office.locator("[data-sauce-save]:visible"));
    await until(() => sauceLines(order), "SA-BPEP:3,SA-MUSH:1", "Order page: the sauce packs are saved on the order");
    await office.locator('li[data-order-line="sauce"]:visible').nth(1).waitFor({ timeout: 20000 });
    ok(await count(office, 'li[data-order-line="sauce"]:visible') === 2 && await count(office, 'li[data-order-line="regular"]:visible') === 1,
      "Order page: the 2 sauces are listed with the order's items");
    ok(bill(order) === billBefore, `The bill is the same with sauce packs (${bill(order)})`);
    ok(db(`select count(*) from app.order_items where order_id = '${order}' and deleted_at is null and price_source = 'sauce' and (unit_price <> 0 or line_total <> 0 or net_amount <> 0 or not is_free)`) === "0",
      "The sauce lines cost 0 (the sauces have a price of 50 in this test)");
    ok(freeStock(BP) === freeBP - 3 && freeStock(MU) === freeMU - 1, `The packs are held from the sauce stock (free stock now ${freeStock(BP)} and ${freeStock(MU)})`);
    await row(office, BP).waitFor({ timeout: 20000 });
    ok(await row(office, BP).locator("[data-sauce-qty]").inputValue() === "3"
      && Number(await row(office, BP).locator("[data-sauce-available]").getAttribute("data-sauce-available")) === freeBP,
      "Order page: after saving, the panel shows the saved number and still counts this order's own packs as available");
    await shot(office, "t48_order_saved.png");
    // p1..p6: pictures for the preview page Earvin asked for (p1 after the app's "saved" message has gone)
    await preview(office, office.locator('li[data-order-line="regular"]:visible').first(), "t48_p2_order_items.png", 560);
    await office.locator("div.fixed.inset-x-0.bottom-20 > *").first().waitFor({ state: "detached", timeout: 15000 }).catch(() => {});
    await preview(office, section, "t48_p1_order_panel.png", 800);

    // change: fewer of one, one removed (the same line is changed, not a new one)
    const lineBefore = db(`select id from app.order_items where order_id = '${order}' and deleted_at is null and price_source = 'sauce' and product_id = '${BP}'`);
    await row(office, BP).locator("[data-sauce-qty]").fill("2");
    await row(office, MU).locator("[data-sauce-minus]").click();
    await clickSave(office, office.locator("[data-sauce-save]:visible"));
    await until(() => sauceLines(order), "SA-BPEP:2", "Order page: a changed number and a removed sauce are saved");
    ok(db(`select id from app.order_items where order_id = '${order}' and deleted_at is null and price_source = 'sauce' and product_id = '${BP}'`) === lineBefore
      && freeStock(MU) === freeMU && bill(order) === billBefore, "The same line is changed, the removed packs are free stock again, the bill is the same");
    // "no sauce" removes them all
    await office.locator('li[data-order-line="sauce"]:visible').first().waitFor({ timeout: 20000 });
    await office.locator('[data-sauce-give="no"]:visible').click();
    await clickSave(office, office.locator("[data-sauce-save]:visible"));
    await until(() => sauceLines(order), "", "Order page: \"no sauce\" removes the packs");
    ok(db(`select count(*) from app.order_items where order_id = '${order}' and deleted_at is null`) === "1" && freeStock(BP) === freeBP, "The ordered product stays; all sauce stock is free again");
    await office.locator('[data-sauce-picker][data-sauce-on="no"]:visible').waitFor({ timeout: 20000 });
    await office.locator('[data-sauce-give="yes"]:visible').click();
    await row(office, BP).locator("[data-sauce-qty]").fill("2");
    await clickSave(office, office.locator("[data-sauce-save]:visible"));
    await until(() => sauceLines(order), "SA-BPEP:2", "Order page: sauce packs given again (2)");

    // ---------------- B. the warehouse sees the packs but cannot give them ----------------
    const warehouse = await (await newContext(browser)).newPage();
    warehouse.on("pageerror", (e) => errors.push(`warehouse: ${e}`));
    await login(warehouse, "warehouse", "/staff");
    await openExact(warehouse, `/staff/orders/${order}`);
    await warehouse.locator('li[data-order-line="sauce"]:visible').first().waitFor({ timeout: 20000 });
    ok(await count(warehouse, "[data-sauce-section]") === 0, "Warehouse: sees the sauce packs on the order, has no panel to change them");
    ok(tried(WAREHOUSE, `select app.set_order_sauce('${order}', '[]'::jsonb)`).includes("Not allowed."), "Warehouse: the database refuses the change too");

    // ---------------- C. the customer sees the free packs, cannot give them ----------------
    const customer = await (await newContext(browser)).newPage();
    customer.on("pageerror", (e) => errors.push(`customer: ${e}`));
    await login(customer, "customer", "/portal");
    await openExact(customer, `/portal/orders/${order}`);
    await customer.locator('li[data-order-line="free"]:visible').first().waitFor({ timeout: 20000 });
    ok(await count(customer, 'li[data-order-line="free"]:visible') === 1 && await count(customer, 'li[data-order-line="paid"]:visible') === 1 && await count(customer, "[data-sauce-section]") === 0,
      "Customer: the order shows the free sauce packs, with nothing to change");
    ok(await fits360(customer), "Customer order page fits 360 px");
    await shot(customer, "t48_customer_order.png");
    await preview(customer, customer.locator('li[data-order-line="paid"]:visible').first(), "t48_p3_customer.png", 560);
    ok(tried(CUSTOMER_LOGIN, `select app.set_order_sauce('${order}', jsonb_build_array(jsonb_build_object('product_id', '${BP}', 'qty', 9)))`).includes("Not allowed."),
      "Customer: the database refuses a change to the sauce packs");
    const own = JSON.parse(as(CUSTOMER_LOGIN, `select app.place_order(jsonb_build_object('customer_id', '${CUSTOMER}', 'delivery_method', 'pickup',
      'delivery_date', app.earliest_delivery_date()::text, 'payment_method', 'cod', 'items', jsonb_build_array(jsonb_build_object('product_id', '${RIB}', 'qty', 1)),
      'free_sauce', jsonb_build_array(jsonb_build_object('product_id', '${BP}', 'qty', 9))))`));
    ok(own.ok === false && JSON.stringify(own.errors).includes("sauce_not_allowed"), "Customer: an order that asks for free sauce by itself is refused");

    // ---------------- D. New order form: the office gives sauce while placing an order ----------------
    const ordersBefore = db("select count(*) from app.orders");
    await openExact(office, `/staff/orders/new?customer=${CUSTOMER}`);
    await office.locator('[data-product-card="ST-RIBEYE"]:visible').waitFor({ timeout: 20000 });
    await office.locator('[data-product-card="ST-RIBEYE"] [data-qty-plus]').click();
    await office.locator('select:has(option[value="pickup"]):visible').selectOption("pickup");
    await office.locator('input[type="date"]:visible').fill(db("select app.earliest_delivery_date()::text"));
    ok(await count(office, '[data-sauce-section] [data-sauce-picker][data-sauce-on="no"]') === 1, "New order form: the sauce part opens on \"no sauce\"");
    await office.locator('[data-sauce-give="yes"]:visible').click();
    await row(office, MU).waitFor({ timeout: 20000 });
    await office.locator("[data-place-order]:visible").click();
    await office.locator("main .text-st-problem li:visible").first().waitFor({ timeout: 20000 });
    ok(db("select count(*) from app.orders") === ordersBefore, "New order form: \"give\" with no number is refused, no order is made");
    await row(office, MU).locator("[data-sauce-qty]").fill("2");
    await office.locator("[data-summary-sauce]:visible").waitFor({ timeout: 20000 });
    ok(await count(office, "[data-summary-sauce]:visible") === 1, "New order form: the summary lists the free sauce");
    ok(await fits360(office), "New order form fits 360 px");
    await office.locator("[data-sauce-section]:visible").scrollIntoViewIfNeeded();
    await shot(office, "t48_new_order_form.png");
    await preview(office, office.locator("[data-sauce-section]:visible"), "t48_p4_new_order.png", 760);
    await Promise.all([
      office.waitForURL((u) => /^\/staff\/orders\/[0-9a-f-]{36}$/.test(u.pathname), { timeout: 30000 }),
      office.locator("[data-place-order]:visible").click(),
    ]).catch(() => { throw new Error("New order form: the order was not placed"); });
    const made = new URL(office.url()).pathname.split("/").pop();
    ok(sauceLines(made) === "SA-MUSH:2" && Number(bill(made).split("/")[1]) === 1000, `New order form: the order is saved with 2 free packs and a total of 1,000 (bill: ${bill(made)})`);

    // ---------------- E. Edit order: the packs are shown and stay when the order is re-priced ----------------
    await openExact(office, `/staff/orders/${made}/edit`);
    await row(office, MU).waitFor({ timeout: 20000 });
    ok(await count(office, '[data-sauce-picker][data-sauce-on="yes"]') === 1 && await row(office, MU).locator("[data-sauce-qty]").inputValue() === "2",
      "Edit order: the form opens with the packs already given (2)");
    const sauceLine = db(`select id from app.order_items where order_id = '${made}' and deleted_at is null and price_source = 'sauce'`);
    await office.locator('[data-product-card="ST-RIBEYE"] [data-qty-plus]').click();
    await Promise.all([
      office.waitForURL((u) => u.pathname === `/staff/orders/${made}`, { timeout: 30000 }),
      office.locator("[data-place-order]:visible").click(),
    ]).catch(() => { throw new Error("Edit order: the change was not saved"); });
    ok(Number(bill(made).split("/")[1]) === 2000 && sauceLines(made) === "SA-MUSH:2"
      && db(`select id from app.order_items where order_id = '${made}' and deleted_at is null and price_source = 'sauce'`) === sauceLine,
      `Edit order: the product is re-priced (total 2,000), the sauce packs stay as they were (bill: ${bill(made)})`);

    // ---------------- F. only the Owner chooses which category is given free ----------------
    const boss = await (await newContext(browser)).newPage();
    boss.on("pageerror", (e) => errors.push(`boss: ${e}`));
    await login(boss, "owner", "/staff");
    await openExact(boss, "/staff/products/categories");
    const card = boss.locator('details.card:has(input[name="name"][value="Sauces"])');
    await card.locator("summary").click();
    const box = card.locator('input[name="is_sauce"]');
    await box.waitFor({ state: "visible", timeout: 20000 });
    ok(await box.isChecked() && await count(boss, "[data-sauce-category]") === 1 && await count(boss, 'input[name="is_sauce"]:checked') === 1,
      "Categories (boss): the box is already ticked for Sauces only, and Sauces carries the mark");
    await card.scrollIntoViewIfNeeded();
    await shot(boss, "t48_category_boss.png");
    await preview(boss, card.locator('input[name="sort"]'), "t48_p5_category.png", 420);
    await openExact(office, "/staff/products/categories");
    await office.locator("details.card").first().waitFor({ timeout: 20000 });
    ok(await count(office, 'input[name="is_sauce"]') === 0 && await count(office, 'details.card form') > 0 && await count(office, "[data-sauce-category]") === 1,
      "Categories (office): can edit categories, sees the mark, has no box to change it");
    ok(tried(OFFICE, `update app.categories set is_sauce = true where name = 'Steak Series'`).includes("Only the Owner can choose which products are given free."),
      "Categories (office): the database refuses the change too");
    await box.uncheck();
    await clickSave(boss, card.locator("form button.btn-primary"));
    await until(() => db("select is_sauce::text from app.categories where name = 'Sauces'"), "false", "Categories (boss): the mark is removed");
    await openExact(office, `/staff/orders/${made}`);
    await office.locator('li[data-order-line="sauce"]:visible').first().waitFor({ timeout: 20000 });
    ok(await count(office, "[data-sauce-section]") === 0 && sauceLines(made) === "SA-MUSH:2", "With no category marked, the panel is gone; packs already given stay on the order");
    await openExact(boss, "/staff/products/categories");
    await card.locator("summary").click();
    await box.waitFor({ state: "visible", timeout: 20000 });
    await box.check();
    await clickSave(boss, card.locator("form button.btn-primary"));
    await until(() => db("select is_sauce::text from app.categories where name = 'Sauces'"), "true", "Categories (boss): the mark is set again");

    // ---------------- G. packing: the packs are on the packing list, fixed, and leave the sauce stock ----------------
    as(OFFICE, `select app.set_order_status('${order}', 'confirmed')`);
    as(WAREHOUSE, `select app.set_order_status('${order}', 'packing')`);
    ok(Number(db(`select count(*) from app.order_packing_checks c join app.order_items i on i.id = c.order_item_id
      where i.order_id = '${order}' and i.price_source = 'sauce' and c.deleted_at is null`)) >= 1, "Packing: the sauce packs are on the packing list");
    await openExact(office, `/staff/orders/${order}`);
    await office.locator('li[data-order-line="sauce"]:visible').first().waitFor({ timeout: 20000 });
    ok(await count(office, "[data-sauce-section]") === 0, "Packing started: the office has no panel any more");
    ok(tried(OFFICE, `select app.set_order_sauce('${order}', '[]'::jsonb)`).includes("Sauce packs can be changed only while the order is New or Confirmed."),
      "Packing started: the database refuses a change too");
    const stockBP = stock(BP);
    as(WAREHOUSE, `select app.toggle_packing_check(id, true) from app.order_packing_checks where order_id = '${order}' and deleted_at is null`);
    as(WAREHOUSE, `select app.mark_packed('${order}')`);
    ok(stock(BP) === stockBP - 2 && bill(order) === billBefore, `Packed: 2 packs left the sauce stock (${stockBP} -> ${stock(BP)}), the bill is still the same`);

    // ---------------- H. the texts in Chinese ----------------
    const setLang = (role, lang) => db(`update app.profiles set language = '${lang}' where email like 'test+${role}@%'`);
    const zh = await loginInLanguage(browser, "office", "/staff", "zh-Hans", setLang);
    zh.on("pageerror", (e) => errors.push(`office (Chinese): ${e}`));
    await openExact(zh, `/staff/orders/${made}`);
    const zhSection = zh.locator("[data-sauce-section]:visible");
    await zhSection.waitFor({ timeout: 20000 });
    await zh.locator('[data-sauce-give="yes"]:visible').waitFor({ timeout: 20000 });
    const words = JSON.parse(fs.readFileSync(path.join(__dirname, "../../messages/zh-Hans/orders.json"), "utf8"));
    const title = await zhSection.locator("h2").innerText();
    const fixed = [title, await zh.locator('[data-sauce-give="no"]:visible').innerText(), await zh.locator('[data-sauce-give="yes"]:visible').innerText(),
      await zh.locator("[data-sauce-total]:visible").innerText(), await zhSection.locator("[data-sauce-picker] > p").first().innerText()];
    ok(title.includes(words.sauceTitle) && fixed.every((x) => /[\u4e00-\u9fff]/.test(x) && !/[A-Za-z]{3,}/.test(x)), `The sauce panel is in Chinese ("${fixed.join(" | ")}")`);
    await zhSection.scrollIntoViewIfNeeded();
    await zh.screenshot({ path: path.join(OUT, "t48_panel_zh.png"), fullPage: false });
    await zh.locator('[data-sauce-give="yes"]:visible').click();
    await row(zh, MU).waitFor({ timeout: 20000 });
    await preview(zh, zhSection, "t48_p6_panel_zh.png", 700);
  } catch (e) {
    ok(false, `t48 stopped: ${e.message}`);
  } finally {
    restore();
    ok(prices() === before.prices && language("office") === before.office && db("select is_sauce::text from app.categories where name = 'Sauces'") === "true",
      "Prices, language and the Sauces mark are put back as they were");
    ok(errors.length === 0, `No page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
    await browser.close();
    console.log(failures() ? `${failures()} FAILED` : "ALL PASS");
    process.exit(failures() ? 1 : 0);
  }
})();
