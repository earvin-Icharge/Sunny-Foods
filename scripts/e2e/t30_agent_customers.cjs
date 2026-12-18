// v0.8.0 (Earvin, 2026-12-15): the agent adds a customer (waits for approval), changes its contact details, sees the live
// available stock and the regular price on his ordering page, and orders once the boss approved; "Ranking this month" is gone.
// LOCAL TEST COPY ONLY (scripts/e2e/local/start.sh): it makes a customer, stock and an order.
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t30_agent_customers.cjs
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium, BASE, OUT, newContext, login, openExact, clickTo, clickSave, fits360, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t30 writes records: run it on the local test copy only.");
const db = (sql) => execFileSync("psql", ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", "sf_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();
const NAME = "TEST Agent New Resto";
if (db(`select count(*) from app.customers where name = '${NAME}'`) !== "0") throw new Error("This local copy already has the t30 customer. Start a fresh local copy first.");

const OWNER = "00000000-0000-0000-0000-0000000000a1";
const TEST_AGENT = "a0000000-0000-0000-0000-0000000000a8";
const TEST_CAFE = "c0000000-0000-0000-0000-0000000000a7";   // a customer the test agent is NOT linked to
const SKU = "ST-STRIP";
const PRODUCT = db(`select id from app.products where sku = '${SKU}'`);
const stockIn = (batch, n) => db(`set role authenticated; select set_config('request.jwt.claims', '{"sub":"${OWNER}"}', false);
  select test_support.stock_packs('${PRODUCT}', '${batch}', current_date, current_date + 10, 'freezer_1', ${n});`);
db(`update app.products set default_price = 455 where id = '${PRODUCT}'; update app.app_settings set value = '0' where key = 'min_order_amount';`);
stockIn("T30-A", 40);
const available = () => Number(db(`select app.product_stock('${PRODUCT}') - app.product_reserved('${PRODUCT}')`));
const toast = (page) => page.locator("div.fixed.inset-x-0 div.bg-st-problem:visible").first();   // the app's own red message

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    const agent = await (await newContext(browser)).newPage();
    agent.on("pageerror", (e) => errors.push(`agent: ${e}`));
    await login(agent, "agent", "/agent");

    // ---------------- A. home: no ranking card ----------------
    await openExact(agent, "/agent");
    await agent.locator("[data-checkin-btn]").first().waitFor({ timeout: 20000 });
    ok(await agent.locator("main section ol").count() === 0, "Agent home: 'Ranking this month' is gone");

    // ---------------- B. add a customer; a refused save keeps what was typed ----------------
    await openExact(agent, "/agent/customers");
    await clickTo(agent, agent.locator("a[data-add-customer]"), "/agent/customers/new");
    const form = agent.locator("form[data-agent-customer-form]");
    ok(await form.locator('textarea[name="address"]').count() === 1 && await form.locator('select[name="business_type"]').count() === 1, "Add customer: name, type, contact, phone, email and address boxes");
    ok(await fits360(agent), "Add customer form fits 360 px");
    await form.locator('input[name="name"]').fill(NAME);
    await form.locator('input[name="contact_person"]').fill("Ana Cruz");
    await form.locator('input[name="phone"]').fill("0917 000 3030");
    await form.locator('input[name="email"]').fill("ana@nodot");   // the browser lets it through; the database says it is not complete
    await form.locator('textarea[name="address"]').fill("30 Test Street, Pasig");
    await clickSave(agent, form.locator("button.btn-primary"));
    await toast(agent).waitFor({ timeout: 20000 });
    ok(db(`select count(*) from app.customers where name = '${NAME}'`) === "0", "Incomplete email: a message is shown and nothing is saved");
    ok(await form.locator('input[name="name"]').inputValue() === NAME && await form.locator('textarea[name="address"]').inputValue() === "30 Test Street, Pasig",
      "After the refused save everything typed is still in the form (G12)");
    await agent.screenshot({ path: path.join(OUT, "t30_add_customer_refused.png"), fullPage: true });
    await form.locator('input[name="email"]').fill("ana@example.com");
    await clickSave(agent, form.locator("button.btn-primary"));
    await agent.waitForURL((u) => u.pathname === "/agent/customers", { timeout: 20000 });
    const id = db(`select id from app.customers where name = '${NAME}'`);
    ok(db(`select status || '|' || payment_terms || '|' || agent_id || '|' || email from app.customers where id = '${id}'`) === `pending|cod|${TEST_AGENT}|ana@example.com`,
      "Saved as pending, cash on delivery, linked to the agent");
    const card = agent.locator(`[data-customer-card="${id}"]`);
    await card.waitFor({ timeout: 20000 });
    ok(await card.locator("p.bg-gold\\/20").count() === 1 && await card.locator('a[href^="/agent/new-order/"]').count() === 0,
      "My customers: the new customer shows 'waiting for approval' and no New order button");
    ok(await fits360(agent), "My customers fits 360 px");
    await agent.screenshot({ path: path.join(OUT, "t30_my_customers_pending.png"), fullPage: true });
    await openExact(agent, "/agent/new-order");
    ok(await agent.locator(`a[href="/agent/new-order/${id}"]`).count() === 0, "New order: a customer waiting for approval cannot be picked");

    // ---------------- C. change contact details (agent level: contact person and phone, no address) ----------------
    await openExact(agent, "/agent/customers");
    await clickTo(agent, card.locator("a[data-edit-customer]"), `/agent/customers/${id}/edit`);
    const edit = agent.locator("form[data-agent-customer-form]");
    ok(await edit.locator('input[name="phone"]').inputValue() === "0917 000 3030" && await edit.locator('textarea[name="address"]').count() === 0,
      "Edit details: shows the contact details, no address box (Master Control: contact person & phone)");
    ok(await fits360(agent), "Edit details fits 360 px");
    await agent.screenshot({ path: path.join(OUT, "t30_edit_details.png"), fullPage: true });
    await edit.locator('input[name="email"]').fill("ana@nodot");
    await edit.locator('input[name="phone"]').fill("0917 000 3131");
    await clickSave(agent, edit.locator("button.btn-primary"));
    await toast(agent).waitFor({ timeout: 20000 });
    ok(await edit.locator('input[name="phone"]').inputValue() === "0917 000 3131" && db(`select phone from app.customers where id = '${id}'`) === "0917 000 3030",
      "Edit refused: the new phone is still typed in the form and nothing is saved");
    await edit.locator('input[name="email"]').fill("ana@example.com");
    await clickSave(agent, edit.locator("button.btn-primary"));
    await agent.waitForURL((u) => u.pathname === "/agent/customers", { timeout: 20000 });
    ok(db(`select phone || '|' || address || '|' || status from app.customers where id = '${id}'`) === "0917 000 3131|30 Test Street, Pasig|pending",
      "Edit saved: new phone; address and status untouched");
    await agent.goto(`${BASE}/agent/customers/${TEST_CAFE}/edit`);
    ok(await agent.locator("main [data-agent-customer-form]").count() === 0 && db(`select phone is null from app.customers where id = '${TEST_CAFE}'`) === "t",
      "Another business's customer cannot be opened for editing");

    // ---------------- D. the boss approves in the staff app ----------------
    const boss = await (await newContext(browser)).newPage();
    boss.on("pageerror", (e) => errors.push(`boss: ${e}`));
    await login(boss, "owner", "/staff");
    await openExact(boss, `/staff/customers/${id}`);
    await clickSave(boss, boss.locator("button[data-approve]"));
    await boss.locator("button[data-approve]").waitFor({ state: "detached", timeout: 20000 });
    ok(db(`select status from app.customers where id = '${id}'`) === "approved", "Boss: approves the agent's customer in the staff app");
    ok(db(`select count(*) from app.notifications where user_id = '00000000-0000-0000-0000-0000000000a8' and kind = 'referral_approved'`) === "1", "The agent is told about the approval");

    // ---------------- E. ordering page: live available stock and regular price ----------------
    await openExact(agent, "/agent/customers");
    await clickTo(agent, agent.locator(`[data-customer-card="${id}"] a[href="/agent/new-order/${id}"]`), `/agent/new-order/${id}`);
    const tile = agent.locator("main button.card").filter({ has: agent.locator(`[data-stock-qty]`) }).filter({ hasText: "455" }).first();
    await tile.waitFor({ timeout: 20000 });
    const shownQty = async () => Number(await tile.locator("[data-stock-qty]").getAttribute("data-stock-qty"));
    ok(await shownQty() === available() && available() === 40, `Ordering page: the available stock is shown (${await shownQty()} of ${available()})`);
    ok(Number(await tile.locator("[data-regular-price]").getAttribute("data-regular-price")) === 455, "Ordering page: the regular price is shown");
    ok(await fits360(agent), "Ordering page fits 360 px");
    await agent.screenshot({ path: path.join(OUT, "t30_order_page_stock.png"), fullPage: false });
    // real time: new stock arrives in the warehouse while the page is open
    stockIn("T30-B", 7);
    await agent.waitForFunction(() => [...document.querySelectorAll("[data-stock-qty]")].some((e) => e.getAttribute("data-stock-qty") === "47"), null, { timeout: 45000 })
      .catch(() => {});
    ok(await shownQty() === 47, `Ordering page: the stock shown follows the warehouse within 30 seconds (shows ${await shownQty()})`);
    // product sheet: the same facts, larger; add 5 to the cart
    await tile.click();
    const sheet = agent.locator("div.fixed.inset-0 div.bg-white");
    await sheet.locator("[data-stock-qty]").waitFor({ timeout: 20000 });
    ok(await sheet.locator("[data-regular-price]").count() === 1, "Product sheet: available stock and regular price");
    await agent.screenshot({ path: path.join(OUT, "t30_product_sheet.png"), fullPage: false });
    await sheet.locator("input[inputmode=decimal]").fill("5");
    await sheet.locator("button.btn-primary").click();
    await sheet.waitFor({ state: "detached", timeout: 20000 });

    // ---------------- F. the agent orders for his customer ----------------
    await openExact(agent, `/agent/new-order/${id}/checkout`);
    const date = agent.locator('main input[type="date"]');
    await date.waitFor({ timeout: 20000 });
    if (!(await date.inputValue())) await date.fill(db("select app.earliest_delivery_date()::text"));
    await agent.locator("main button.btn-primary.w-full").click();
    await agent.waitForURL((u) => /^\/agent\/orders\/[0-9a-f-]{36}$/.test(u.pathname), { timeout: 30000 }).catch(async () => {
      throw new Error(`Order not placed: ${await agent.locator("main").innerText()}`);
    });
    ok(db(`select source || '|' || agent_id || '|' || (select qty from app.order_items i where i.order_id = o.id and i.product_id = '${PRODUCT}') from app.orders o where customer_id = '${id}'`)
      === `agent|${TEST_AGENT}|5.000`, "The order is saved for his customer, as an agent order, with 5 packs");
    ok(available() === 42, `Stock held by the order: available is now ${available()}`);
    await openExact(agent, `/agent/new-order/${id}`);
    await tile.waitFor({ timeout: 20000 });
    ok(await shownQty() === 42, `Ordering page: shows the stock minus open orders (${await shownQty()})`);

    // ---------------- G. a customer still sees only the badge ----------------
    const cust = await (await newContext(browser)).newPage();
    cust.on("pageerror", (e) => errors.push(`customer: ${e}`));
    await login(cust, "customer", "/portal");
    await openExact(cust, "/portal");
    await cust.locator("main button.card").first().waitFor({ timeout: 20000 });
    ok(await cust.locator("[data-stock-qty]").count() === 0 && await cust.locator("[data-regular-price]").count() === 0, "Order app (customer): no stock quantity, no agent facts");
  } catch (e) {
    ok(false, `t30 stopped: ${e.message}`);
  } finally {
    ok(errors.length === 0, `No page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
    await browser.close();
    console.log(failures() ? `${failures()} FAILED` : "ALL PASS");
    process.exit(failures() ? 1 : 0);
  }
})();
