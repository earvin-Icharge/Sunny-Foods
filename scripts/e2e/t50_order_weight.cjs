// v0.10.2 (Earvin, 2026-12-17): "show the weight on orders, packing lists and receipts too".
// What is checked: an order line keeps the pack weight its product had when the order was made, and every screen
// that lists order lines shows it after the name ("Rib Eye Steak · 1 kg"): the staff order page, the picking list,
// the receipt, the packing list, the packing screen, the delivery list, the customer's order page and receipt and
// the agent's order page. A product with no weight shows none. The product's weight is changed AFTER the orders
// are made: the orders keep the weight that was sold, while the cart and the New order summary (not saved yet)
// show the weight of today.
// The test sets three pack weights and puts them back at the end.
// LOCAL TEST COPY ONLY (scripts/e2e/local/start.sh).
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t50_order_weight.cjs
const { chromium, BASE, newContext, login, openExact, openPacking, fits360, localDb, preview, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t50 changes product weights and makes orders: run it on the local test copy only.");
const { sql: db, sqlAs: as } = localDb();

const OWNER = "00000000-0000-0000-0000-0000000000a1", OFFICE = "00000000-0000-0000-0000-0000000000a3";
const CUSTOMER_LOGIN = "00000000-0000-0000-0000-0000000000a7", CUSTOMER = "c0000000-0000-0000-0000-0000000000a7", AGENT_LOGIN = "00000000-0000-0000-0000-0000000000a8";
// sku -> [grams when the order is made, what the order must show, grams set afterwards, what a not-yet-saved order shows]
const WANT = { "ST-RIBEYE": [1000, "1 kg", 2000, "2 kg"], "CP-PATTY": [500, "500 g", 500, "500 g"], "ST-CHUCK": [null, null, null, null] };
const SKUS = Object.keys(WANT);
const id = Object.fromEntries(SKUS.map((s) => [s, db(`select id from app.products where sku = '${s}' and deleted_at is null and active and archived_at is null`)]));
if (!SKUS.every((s) => /^[0-9a-f-]{36}$/.test(id[s]))) throw new Error("A product this test uses is missing on this local copy.");
if (db(`select status from app.customers where id = '${CUSTOMER}' and deleted_at is null`) !== "approved") throw new Error("The TEST customer is not approved on this local copy.");
// a customer of the TEST agent (made and approved by t30): the agent's order page is checked with an order of his
const AGENT_CUSTOMER = db(`select ac.customer_id from app.agent_customers ac join app.agents a on a.id = ac.agent_id join app.customers c on c.id = ac.customer_id
  where a.profile_id = '${AGENT_LOGIN}' and a.status = 'active' and ac.end_date is null and c.status = 'approved' and c.deleted_at is null order by c.created_at limit 1`);
if (!/^[0-9a-f-]{36}$/.test(AGENT_CUSTOMER)) throw new Error("The TEST agent has no approved customer on this local copy (t30 makes one): run the whole set with scripts/e2e/run-all.sh.");

const weights = () => db(`select string_agg(sku || '=' || coalesce(pack_weight_g::text, 'none'), ',' order by sku) from app.products where sku in (${SKUS.map((s) => `'${s}'`).join(",")})`);
const before = weights();
const setWeights = (k) => { for (const s of SKUS) db(`update app.products set pack_weight_g = ${WANT[s][k] === null ? "null" : WANT[s][k]} where sku = '${s}'`); };
const restore = () => { for (const pair of before.split(",")) { const [sku, g] = pair.split("="); db(`update app.products set pack_weight_g = ${g === "none" ? "null" : Number(g)} where sku = '${sku}'`); } };
const lineWeights = (order) => db(`select string_agg(coalesce(i.pack_weight_g::text, 'none'), ',' order by p.sku) from app.order_items i join app.products p on p.id = i.product_id
  where i.order_id = '${order}' and i.deleted_at is null`);
const place = (customer, items) => {
  const r = JSON.parse(as(OFFICE, `select app.place_order(jsonb_build_object('customer_id', '${customer}', 'delivery_method', 'pickup',
    'delivery_date', app.earliest_delivery_date()::text, 'payment_method', 'cod', 'confirm_now', true,
    'items', jsonb_build_array(${items.map(([sku, q]) => `jsonb_build_object('product_id', '${id[sku]}', 'qty', ${q})`).join(", ")})))`));
  if (!r.ok) throw new Error(`The office's test order was not saved: ${JSON.stringify(r.errors)}`);
  return r.order_id;
};
const count = (page, sel) => page.locator(sel).count();
/** The lines a page shows: one mark per line (data-line-weight), "" when the line has no weight. */
async function shows(page, row, what, expectNames = true) {
  await page.locator(`${row}[data-line-weight="1 kg"]:visible`).first().waitFor({ timeout: 20000 });
  const marks = await page.locator(`${row}[data-line-weight]:visible`).evaluateAll((els) => els.map((e) => e.getAttribute("data-line-weight")).sort().join("|"));
  const kilo = (await page.locator(`${row}[data-line-weight="1 kg"]:visible`).first().innerText()).replace(/\s+/g, " ");
  const none = (await page.locator(`${row}[data-line-weight=""]:visible`).first().innerText()).replace(/\s+/g, " ");
  ok(marks === "|1 kg|500 g", `${what}: each line carries its saved weight (1 kg, 500 g, and none for the product without one)${marks === "|1 kg|500 g" ? "" : ` (page shows: ${marks})`}`);
  if (expectNames) ok(/· 1 kg( |$)/.test(kilo) && !/· \d[\d.]* k?g( |$)/.test(none) && !/2 kg/.test(await page.locator("main").innerText()),
    `${what}: the weight follows the name ("${kilo.slice(0, 60)}"), none where there is none, and not the product's weight of today`);
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  let cartLine = "";
  try {
    // ---------------- set-up: weights, stock, two confirmed orders; then the product's weight changes ----------------
    setWeights(0);
    for (const s of SKUS) as(OWNER, `select test_support.stock_packs('${id[s]}', 'T50', current_date, current_date + 10, 'freezer_1', 20)`);
    const order = place(CUSTOMER, [["ST-RIBEYE", 2], ["CP-PATTY", 1], ["ST-CHUCK", 1]]);
    const agentOrder = place(AGENT_CUSTOMER, [["ST-RIBEYE", 1], ["CP-PATTY", 1], ["ST-CHUCK", 1]]);
    ok(lineWeights(order) === "500.00,none,1000.00" && lineWeights(agentOrder) === "500.00,none,1000.00",
      `Set-up: each new order line keeps its product's weight (database: ${lineWeights(order)})`);
    setWeights(2);
    ok(lineWeights(order) === "500.00,none,1000.00" && db(`select pack_weight_g::int from app.products where sku = 'ST-RIBEYE'`) === "2000",
      "The product's weight is changed afterwards: the order lines keep the weight that was sold");

    // ---------------- A. office: order page, picking list, receipt, delivery list ----------------
    const office = await (await newContext(browser)).newPage();
    office.on("pageerror", (e) => errors.push(`office: ${e}`));
    await login(office, "office", "/staff");
    await openExact(office, `/staff/orders/${order}`);
    await shows(office, "li[data-order-line]", "Order page");
    ok(await fits360(office), "Order page fits 360 px");
    await preview(office, office.locator('li[data-order-line][data-line-weight="1 kg"]:visible').first(), "t50_order.png", 520);
    await openExact(office, `/staff/orders/${order}/picking`);
    await shows(office, "tr", "Picking list");
    await openExact(office, `/staff/orders/${order}/receipt`);
    await shows(office, "tr", "Receipt");
    await preview(office, office.locator('tr[data-line-weight="1 kg"]:visible').first(), "t50_receipt.png", 520);
    await openExact(office, `/staff/deliveries?order=${order}`);
    const card = office.locator("main li:visible").filter({ hasText: /· 1\skg ×/ }).first();   // \s: the number and its unit are joined by a no-break space
    await card.waitFor({ timeout: 20000 });
    ok(await office.locator("main li:visible").filter({ hasText: /· 1\skg ×/ }).count() >= 1 && await office.locator("main li:visible").filter({ hasText: /· 500\sg ×/ }).count() >= 1,
      `Delivery list: the weight follows the name ("${(await card.innerText()).replace(/\s+/g, " ").trim()}")`);

    // ---------------- B. office: New order form, the summary of an order not saved yet shows today's weight ----------------
    await openExact(office, `/staff/orders/new?customer=${CUSTOMER}`);
    await office.locator('[data-product-card="ST-RIBEYE"]:visible').waitFor({ timeout: 20000 });
    await office.locator('[data-product-card="ST-RIBEYE"] [data-qty-plus]').click();
    const sum = office.locator('[data-summary-line="2 kg"]:visible').first();
    await sum.waitFor({ timeout: 20000 });
    ok((await sum.innerText()).replace(/\s+/g, " ").includes("· 2 kg"), `New order form: the summary shows the weight (${(await sum.innerText()).replace(/\s+/g, " ").trim()})`);

    // ---------------- C. warehouse: packing list and packing screen ----------------
    const warehouse = await (await newContext(browser)).newPage();
    warehouse.on("pageerror", (e) => errors.push(`warehouse: ${e}`));
    await login(warehouse, "warehouse", "/staff");
    await openExact(warehouse, "/staff/packing");
    await warehouse.locator('main li[data-line-weight="1 kg"]:visible').first().waitFor({ timeout: 20000 });
    ok(await count(warehouse, 'main li[data-line-weight="1 kg"]:visible') >= 2 && await count(warehouse, 'main li[data-line-weight="500 g"]:visible') >= 2
      && (await warehouse.locator('main li[data-line-weight="1 kg"]:visible').first().innerText()).replace(/\s+/g, " ").includes("· 1 kg ×"),
      `Packing list: both test orders list the weight ("${(await warehouse.locator('main li[data-line-weight="1 kg"]:visible').first().innerText()).replace(/\s+/g, " ").trim()}")`);
    ok(await fits360(warehouse), "Packing list fits 360 px");
    await openPacking(warehouse, order);   // a Confirmed order shows only a start button first (lesson L-042, repeat 5)
    await shows(warehouse, "h2", "Packing screen");
    ok(await fits360(warehouse), "Packing screen fits 360 px");
    await preview(warehouse, warehouse.locator("main section.card:visible").filter({ has: warehouse.locator('h2[data-line-weight="1 kg"]') }).first(), "t50_packing.png", 640);
    ok((await warehouse.locator('h2[data-line-weight="1 kg"]:visible').first().innerText()).includes("1\u00a0kg"), "A narrow phone cannot split the number from its unit (no-break space)");

    // ---------------- D. customer: order page, receipt, cart ----------------
    const customer = await (await newContext(browser)).newPage();
    customer.on("pageerror", (e) => errors.push(`customer: ${e}`));
    await login(customer, "customer", "/portal");
    await openExact(customer, `/portal/orders/${order}`);
    await shows(customer, "li[data-order-line]", "Customer's order page");
    ok(await fits360(customer), "Customer's order page fits 360 px");
    await openExact(customer, `/portal/orders/${order}/receipt`);
    await shows(customer, "tr", "Customer's receipt");
    // the cart is not an order yet: it shows the product's weight of today
    if (db(`select count(*) from app.cart_items where profile_id = '${CUSTOMER_LOGIN}' and customer_id = '${CUSTOMER}' and product_id = '${id["ST-RIBEYE"]}' and deleted_at is null`) === "0") {
      as(CUSTOMER_LOGIN, `insert into app.cart_items (profile_id, customer_id, product_id, qty) values ('${CUSTOMER_LOGIN}', '${CUSTOMER}', '${id["ST-RIBEYE"]}', 1)`);
      cartLine = db(`select id from app.cart_items where profile_id = '${CUSTOMER_LOGIN}' and customer_id = '${CUSTOMER}' and product_id = '${id["ST-RIBEYE"]}' and deleted_at is null`);
    }
    await openExact(customer, "/portal/cart");
    const inCart = customer.locator('li[data-cart-line="2 kg"]:visible').first();
    await inCart.waitFor({ timeout: 20000 });
    ok((await inCart.innerText()).replace(/\s+/g, " ").includes("· 2 kg"), "Customer's cart: the weight follows the name");
    ok(await fits360(customer), "Customer's cart fits 360 px");

    // ---------------- E. agent: the order of his customer ----------------
    const agent = await (await newContext(browser)).newPage();
    agent.on("pageerror", (e) => errors.push(`agent: ${e}`));
    await login(agent, "agent", "/agent");
    await openExact(agent, `/agent/orders/${agentOrder}`);
    await shows(agent, "li", "Agent's order page");
    ok(await fits360(agent), "Agent's order page fits 360 px");
  } catch (e) {
    ok(false, `t50 stopped: ${e.message}`);
  } finally {
    if (cartLine) as(CUSTOMER_LOGIN, `update app.cart_items set deleted_at = now() where id = '${cartLine}'`);
    restore();
    ok(weights() === before, "The pack weights are put back as they were");
    ok(errors.length === 0, errors.length ? `Page errors: ${errors.join(" | ")}` : "No page errors");
    await browser.close();
  }
  console.log(failures() ? `${failures()} FAILED` : "ALL PASS");
  process.exit(failures() ? 1 : 0);
})();
