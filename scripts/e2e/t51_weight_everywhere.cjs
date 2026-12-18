// v0.10.3 (Earvin, 2026-12-17): "Show the weight wherever it should be seen, check the app properly and don't miss it any more."
// 0.10.1 put the pack weight on the product lists, 0.10.2 on the order lines. A full list of every place that names a
// product found these still without it; this test opens each one and reads the name with its weight ("Rib Eye Steak · 1 kg"):
//   boss:      home page (low stock, batch about to expire), Stock (change waiting for approval), Batches, Movements,
//              a count sheet, the product page title, three reports and their Excel file, Trash, delete requests,
//              commission rules (general and one agent's), an employee's limits, and three notifications
//   office:    New order: the free sauce packs and the summary line, the "cannot be ordered" message; the order page's sauce box
//   customer:  the "added to cart" message
// It also reads the packed-quantity notification: its two quantities must be shown as numbers (they were shown as dates).
// The test sets three pack weights and one alert level, and puts them back at the end.
// LOCAL TEST COPY ONLY (scripts/e2e/local/start.sh).
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t51_weight_everywhere.cjs
const ExcelJS = require("exceljs");
const { chromium, BASE, newContext, login, openExact, fits360, localDb, preview, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t51 changes product weights and makes test rows: run it on the local test copy only.");
const { sql: db, sqlAs: as } = localDb();

const OWNER = "00000000-0000-0000-0000-0000000000a1", OFFICE = "00000000-0000-0000-0000-0000000000a3";
const CUSTOMER_LOGIN = "00000000-0000-0000-0000-0000000000a7", CUSTOMER = "c0000000-0000-0000-0000-0000000000a7", AGENT = "a0000000-0000-0000-0000-0000000000a8";
const GRAMS = { "ST-RIBEYE": 1000, "CP-PATTY": 500, "SA-BPEP": 20 };
const SKUS = Object.keys(GRAMS);
const one = (s) => s.replace(/\s+/g, " ").trim();   // the number and its unit are joined by a no-break space
const id = Object.fromEntries(SKUS.map((s) => [s, db(`select id from app.products where sku = '${s}' and deleted_at is null and active and archived_at is null`)]));
if (!SKUS.every((s) => /^[0-9a-f-]{36}$/.test(id[s]))) throw new Error("A product this test uses is missing on this local copy.");
const nameOf = Object.fromEntries(SKUS.map((s) => [s, db(`select name from app.products where sku = '${s}'`)]));
const RIB = `${nameOf["ST-RIBEYE"]} · 1 kg`, PATTY = `${nameOf["CP-PATTY"]} · 500 g`, SAUCE = `${nameOf["SA-BPEP"]} · 20 g`;
if (db(`select status from app.customers where id = '${CUSTOMER}' and deleted_at is null`) !== "approved") throw new Error("The TEST customer is not approved on this local copy.");
if (db(`select count(*) from app.agents where id = '${AGENT}' and deleted_at is null`) !== "1") throw new Error("The TEST agent is missing on this local copy.");

const state = () => db(`select string_agg(sku || '=' || coalesce(pack_weight_g::text, 'none') || '=' || low_stock_level::text || '=' || active::text, ',' order by sku) from app.products where sku in (${SKUS.map((s) => `'${s}'`).join(",")})`);
const before = state();
const restore = () => { for (const part of before.split(",")) { const [sku, g, level, active] = part.split("="); db(`update app.products set pack_weight_g = ${g === "none" ? "null" : Number(g)}, low_stock_level = ${Number(level)}, active = ${active} where sku = '${sku}'`); } };
const languages = db(`select string_agg(id::text || '=' || coalesce(language, 'en'), ',') from app.profiles where id in ('${OWNER}', '${OFFICE}', '${CUSTOMER_LOGIN}')`);
const wasEmployee = db(`select is_employee_account::text from app.customers where id = '${CUSTOMER}'`);
const TAG = `T51-${Date.now()}`;
/** Waits until a visible `sel` shows `text` (the wait is for the text itself), then says what was found. */
async function shows(page, sel, text, what) {
  const words = new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/ /g, "\\s"));   // \s: a no-break space joins "1" and "kg"
  const hit = page.locator(`${sel}:visible`).filter({ hasText: words }).first();
  const got = await hit.waitFor({ timeout: 15000 }).then(() => true, () => false);
  const seen = got ? "" : (await page.locator(`${sel}:visible`).allInnerTexts()).map(one).slice(0, 3).join(" | ").slice(0, 160);
  ok(got, `${what}: "${text}"${got ? "" : ` is not shown (page shows: ${seen || "nothing"})`}`);
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const made = { rules: [], limit: "", pending: "", cart: "" };
  try {
    // ---------------- set-up ----------------
    db(`update app.profiles set language = 'en' where id in ('${OWNER}', '${OFFICE}', '${CUSTOMER_LOGIN}')`);
    for (const s of SKUS) db(`update app.products set pack_weight_g = ${GRAMS[s]} where sku = '${s}'`);
    db(`update app.products set low_stock_level = 999999 where sku = 'ST-RIBEYE'`);                 // always "low stock"
    as(OWNER, `select test_support.stock_packs('${id["ST-RIBEYE"]}', '${TAG}', current_date, current_date + 2, 'freezer_1', 20)`);   // expires in 2 days
    as(OWNER, `select test_support.stock_packs('${id["CP-PATTY"]}', '${TAG}', current_date, current_date + 60, 'freezer_1', 20)`);
    as(OWNER, `select test_support.stock_packs('${id["SA-BPEP"]}', '${TAG}', current_date, current_date + 90, 'freezer_1', 20)`);
    const batch = db(`select id from app.batches where batch_no = '${TAG}' and product_id = '${id["ST-RIBEYE"]}'`);
    as(OWNER, `select app.adjust_stock('product', '${id["ST-RIBEYE"]}', '${batch}', -1, 'spoilage', '${TAG} spoilage')`);
    ok(db(`select status from app.stock_movements where reason = '${TAG} spoilage'`) === "posted", "Set-up: one spoiled pack is recorded");
    made.pending = db(`insert into app.stock_movements (item_type, product_id, qty, kind, reason, status) values ('product', '${id["CP-PATTY"]}', -1, 'adjustment', '${TAG} waiting', 'pending_approval') returning id`);
    const order = JSON.parse(as(OFFICE, `select app.place_order(jsonb_build_object('customer_id', '${CUSTOMER}', 'delivery_method', 'pickup',
      'delivery_date', app.earliest_delivery_date()::text, 'payment_method', 'cod', 'confirm_now', true,
      'items', jsonb_build_array(jsonb_build_object('product_id', '${id["ST-RIBEYE"]}', 'qty', 2))))`));
    if (!order.ok) throw new Error(`The office's test order was not saved: ${JSON.stringify(order.errors)}`);
    const count = as(OWNER, `select app.create_stock_count('${TAG}')`);
    made.rules.push(db(`insert into app.commission_rules (scope, product_id, rate_kind, rate) values ('product', '${id["CP-PATTY"]}', 'percent', 3) returning id`));
    made.rules.push(db(`insert into app.commission_rules (agent_id, scope, product_id, rate_kind, rate) values ('${AGENT}', 'product', '${id["ST-RIBEYE"]}', 'percent', 4) returning id`));
    const trashId = db(`insert into app.products (sku, name, unit, default_price, pack_weight_g, category_id)
      select '${TAG}', 'T51 Trash Steak', unit, 10, 750, category_id from app.products where sku = 'ST-RIBEYE' returning id`);
    db(`insert into app.delete_requests (table_name, record_id, record_label, reason, requested_by) values ('products', '${trashId}', 'T51 Trash Steak', '${TAG}', '${OFFICE}')`);
    // notifications: the stock job makes two; the packed-quantity one is saved the way mark_packed saves it (smoke.sql checks that)
    db(`delete from app.notifications where user_id = '${OWNER}' and kind in ('low_stock', 'batch_expiring', 'packed_qty_changed')`);
    db(`delete from app.notifications where data ->> 'key' in ('p:${id["ST-RIBEYE"]}', 'b:${batch}')`);
    db("select app.job_stock_alerts()");
    db(`select app.notify(p_user => '${OWNER}', p_kind => 'packed_qty_changed', p_title => 'Packed quantity changed', p_link => '/orders',
          p_data => jsonb_build_object('tk', 'packed_qty_changed', 'v', jsonb_build_object('no', '${TAG}'), 'b', jsonb_build_array(
            jsonb_build_object('k', 'packed_line', 'v', jsonb_build_object('name', '${nameOf["ST-RIBEYE"]}', 'pack_weight_g', 1000, 'from', 4, 'to', 3)))))`);

    // ---------------- A. boss: home page, stock pages, product page ----------------
    const boss = await (await newContext(browser)).newPage();
    boss.on("pageerror", (e) => errors.push(`boss: ${e}`));
    await login(boss, "owner", "/staff");
    await openExact(boss, "/staff");
    await shows(boss, "[data-low-stock-name]", RIB, "Home page, low stock");
    await shows(boss, "[data-expiring-name]", RIB, "Home page, batch about to expire");
    ok(await fits360(boss), "Home page fits 360 px");
    await preview(boss, boss.locator("[data-low-stock-name]:visible").first(), "t51_home.png", 640);
    await openExact(boss, "/staff/inventory");
    await shows(boss, "[data-pending-item]", PATTY, "Stock, change waiting for approval");
    await openExact(boss, "/staff/inventory/batches");
    await shows(boss, "main tr", RIB, "Batches");
    await openExact(boss, "/staff/inventory/movements");
    await shows(boss, "main tr", RIB, "Stock movements");
    await openExact(boss, `/staff/inventory/counts/${count}`);
    await shows(boss, "main b", RIB, "Count sheet");
    ok(await fits360(boss), "Count sheet fits 360 px");
    await openExact(boss, `/staff/products/${id["ST-RIBEYE"]}`);
    await shows(boss, "h1", RIB, "Product page title");
    ok((await boss.locator("h1:visible").first().innerText()).includes("1\u00a0kg"), "A narrow phone cannot split the number from its unit (no-break space)");

    // ---------------- B. boss: reports and the Excel file ----------------
    for (const [kind, text] of [["sales_by_product", RIB], ["stock", RIB], ["spoilage", RIB]]) {
      await openExact(boss, `/staff/reports?kind=${kind}`);
      await shows(boss, "main td", text, `Report ${kind}`);
      const heads = (await boss.locator("main th:visible").allInnerTexts()).map(one).join("|");
      ok(!/pack.?weight/i.test(heads), `Report ${kind}: the weight is beside the name, not a column of its own (columns: ${heads})`);
    }
    await preview(boss, boss.locator("main table:visible").first(), "t51_report.png", 520);
    const file = await boss.request.get(`${BASE}/api/reports/stock`);
    const book = new ExcelJS.Workbook();
    await book.xlsx.load(await file.body());
    const cells = [];
    book.worksheets[0].eachRow((row) => row.eachCell((c) => cells.push(one(String(c.value ?? "")))));
    ok(file.ok() && cells.includes(RIB) && !cells.some((c) => /pack.?weight/i.test(c)), `Excel file of the stock report: the product is named with its weight (${cells.length} cells read)`);

    // ---------------- C. boss: delete requests, Trash, commission rules, employee limits ----------------
    await openExact(boss, "/staff/delete-requests");
    await shows(boss, "[data-request-label]", "T51 Trash Steak · 750 g", "Delete requests");
    ok(as(OWNER, `select app.request_delete('products', '${trashId}', '${TAG}')`) === "deleted", "Set-up: the boss deletes the throwaway product");
    await openExact(boss, "/staff/trash");
    await shows(boss, "[data-trash-label]", "T51 Trash Steak · 750 g", "Trash");
    await openExact(boss, "/staff/agents/rules");
    await shows(boss, "main li", PATTY, "Commission rules");
    await openExact(boss, `/staff/agents/${AGENT}?tab=rules`);
    await shows(boss, "main li", RIB, "One agent's commission rules");
    db(`update app.customers set is_employee_account = true where id = '${CUSTOMER}'`);
    made.limit = db(`insert into app.employee_limits (customer_id, product_id, monthly_packs) values ('${CUSTOMER}', '${id["CP-PATTY"]}', 4) returning id`);
    await openExact(boss, `/staff/customers/${CUSTOMER}`);
    await shows(boss, "[data-limit-row]", PATTY, "Employee limits of a customer");
    db(`update app.employee_limits set deleted_at = now() where id = '${made.limit}'`); made.limit = "";
    db(`update app.customers set is_employee_account = ${wasEmployee} where id = '${CUSTOMER}'`);

    // ---------------- D. boss: notifications ----------------
    const list = (await (await boss.request.get(`${BASE}/api/notifications`)).json()).items || [];
    const title = (kind) => one(String(list.find((i) => i.kind === kind && one(String(i.title) + " " + String(i.body ?? "")).includes(nameOf["ST-RIBEYE"]))?.title ?? "nothing"));
    ok(title("low_stock").includes(RIB), `Low stock notification names the product with its weight (got: ${title("low_stock")})`);
    ok(title("batch_expiring").includes(`(${RIB})`), `Expiring batch notification names the product with its weight (got: ${title("batch_expiring")})`);
    const packed = one(String(list.find((i) => i.kind === "packed_qty_changed")?.body ?? "nothing"));
    ok(packed.includes(`${RIB}: 4 → 3;`), `Packed-quantity notification: the product with its weight, and the two quantities as numbers (got: ${packed})`);
    await boss.locator("header [data-bell]:visible").click();
    await shows(boss, '[data-notification="low_stock"]', RIB, "Bell list");
    ok(await fits360(boss), "Bell list fits 360 px");

    // ---------------- E. office: New order (sauce packs, summary, "cannot be ordered"), the order page's sauce box ----------------
    const office = await (await newContext(browser)).newPage();
    office.on("pageerror", (e) => errors.push(`office: ${e}`));
    await login(office, "office", "/staff");
    await openExact(office, `/staff/orders/new?customer=${CUSTOMER}`);
    await office.locator('[data-product-card="CP-PATTY"]:visible').waitFor({ timeout: 20000 });
    await office.locator('[data-sauce-section] [data-sauce-give="yes"]:visible').click();
    await shows(office, `[data-sauce-row="${id["SA-BPEP"]}"]`, SAUCE, "New order, free sauce packs");
    await office.locator(`[data-sauce-row="${id["SA-BPEP"]}"] [data-sauce-plus]`).click();
    await office.locator('[data-product-card="CP-PATTY"] [data-qty-plus]').click();
    await shows(office, "[data-summary-sauce]", SAUCE, "New order, summary line of the sauce pack");
    ok(await fits360(office), "New order form fits 360 px");
    await preview(office, office.locator("[data-sauce-section]:visible").first(), "t51_sauce.png", 640);
    const ordersBefore = db(`select count(*) from app.orders where customer_id = '${CUSTOMER}'`);
    db(`update app.products set active = false where sku = 'CP-PATTY'`);          // it stops being sold while the form is open
    await office.locator("[data-place-order]:visible").click();
    await shows(office, "[data-order-errors] li", PATTY, 'New order, "cannot be ordered right now"');
    db(`update app.products set active = true where sku = 'CP-PATTY'`);
    ok(db(`select count(*) from app.orders where customer_id = '${CUSTOMER}'`) === ordersBefore, "The refused order was not saved");
    await openExact(office, `/staff/orders/${order.order_id}`);
    await office.locator('[data-sauce-section] [data-sauce-give="yes"]:visible').click();
    await shows(office, `[data-sauce-row="${id["SA-BPEP"]}"]`, SAUCE, "Order page, free sauce packs");

    // ---------------- F. customer: the "added to cart" message ----------------
    const customer = await (await newContext(browser)).newPage();
    customer.on("pageerror", (e) => errors.push(`customer: ${e}`));
    await login(customer, "customer", "/portal");
    await openExact(customer, "/portal");
    const had = db(`select count(*) from app.cart_items where profile_id = '${CUSTOMER_LOGIN}' and customer_id = '${CUSTOMER}' and product_id = '${id["ST-RIBEYE"]}' and deleted_at is null`);
    await customer.locator('[data-product-tile="ST-RIBEYE"]:visible').click();
    await customer.locator("[data-add-to-cart]:visible").click();
    await shows(customer, "[data-toast]", RIB, 'Shop, "added to cart" message');
    if (had === "0") made.cart = db(`select id from app.cart_items where profile_id = '${CUSTOMER_LOGIN}' and customer_id = '${CUSTOMER}' and product_id = '${id["ST-RIBEYE"]}' and deleted_at is null`);
  } catch (e) {
    ok(false, `t51 stopped: ${e.message}`);
  } finally {
    if (made.cart) as(CUSTOMER_LOGIN, `update app.cart_items set deleted_at = now() where id = '${made.cart}'`);
    if (made.limit) db(`update app.employee_limits set deleted_at = now() where id = '${made.limit}'`);
    if (made.pending) db(`update app.stock_movements set deleted_at = now() where id = '${made.pending}'`);
    for (const r of made.rules) db(`update app.commission_rules set deleted_at = now() where id = '${r}'`);
    db(`update app.customers set is_employee_account = ${wasEmployee} where id = '${CUSTOMER}'`);
    for (const part of languages.split(",")) { const [who, lang] = part.split("="); db(`update app.profiles set language = '${lang}' where id = '${who}'`); }
    restore();
    ok(state() === before, "The pack weights and the alert level are put back as they were");
    ok(errors.length === 0, errors.length ? `Page errors: ${errors.join(" | ")}` : "No page errors");
    await browser.close();
  }
  console.log(failures() ? `${failures()} FAILED` : "ALL PASS");
  process.exit(failures() ? 1 : 0);
})();
