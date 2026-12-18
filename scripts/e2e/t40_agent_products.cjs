// v0.9.2 (Earvin, 2026-12-16): "Agent needs to see product and stocks (this is important to notify their customer
// of the availability of the product)". Every agent gets a Products page in the menu: each product with the live
// available stock and the regular price, for looking only (no cart; ordering goes through New order).
// LOCAL TEST COPY ONLY (scripts/e2e/local/start.sh): it adds stock and changes one price.
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t40_agent_products.cjs
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium, BASE, OUT, newContext, login, openExact, clickTo, fits360, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t40 writes records: run it on the local test copy only.");
const db = (sql) => execFileSync("psql", ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", "sf_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();

const OWNER = "00000000-0000-0000-0000-0000000000a1";
const SKU = "ST-STRIP";
const PRICE = 777;   // a price no other test uses, so the tile is found by it
const PRODUCT = db(`select id from app.products where sku = '${SKU}' and deleted_at is null`);
if (!/^[0-9a-f-]{36}$/.test(PRODUCT)) throw new Error(`Product ${SKU} not found on this local copy.`);
const stockIn = (batch, n) => db(`set role authenticated; select set_config('request.jwt.claims', '{"sub":"${OWNER}"}', false);
  select test_support.stock_packs('${PRODUCT}', '${batch}', current_date, current_date + 10, 'freezer_1', ${n});`);
db(`update app.products set default_price = ${PRICE} where id = '${PRODUCT}'`);
stockIn(`T40-A-${Date.now()}`, 12);
const available = () => Number(db(`select app.product_stock('${PRODUCT}') - app.product_reserved('${PRODUCT}')`));

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const cartCalls = [];
  try {
    const agent = await (await newContext(browser)).newPage();
    agent.on("pageerror", (e) => errors.push(`agent: ${e}`));
    agent.on("request", (r) => { if (r.url().includes("/api/portal/cart")) cartCalls.push(r.url()); });
    await login(agent, "agent", "/agent");

    // ---------------- A. the menu has Products (a bottom tab on the phone) ----------------
    await openExact(agent, "/agent");
    const tab = agent.locator('a[href="/agent/products"]:visible').first();
    await tab.waitFor({ timeout: 20000 });
    ok(true, "Agent menu: Products is on the phone's bottom bar");
    await clickTo(agent, tab, "/agent/products");

    // ---------------- B. live available stock and regular price ----------------
    const tile = agent.locator("main button.card:visible").filter({ has: agent.locator(`[data-regular-price="${PRICE}"]`) }).first();
    await tile.waitFor({ timeout: 20000 });
    const shownQty = async () => Number(await tile.locator("[data-stock-qty]").getAttribute("data-stock-qty"));
    const start = available();
    ok(start >= 12 && await shownQty() === start, `Products: the available stock is shown (${await shownQty()} of ${start})`);
    ok(await agent.locator("main button.card:visible").count() >= 2, "Products: the product list is shown");
    ok(await agent.locator("[data-browse-only]").count() === 1, "Products: looking only (no cart)");
    ok(await fits360(agent), "Products page fits 360 px");
    await agent.screenshot({ path: path.join(OUT, "t40_agent_products.png"), fullPage: false });

    // real time: new stock arrives while the page is open
    stockIn(`T40-B-${Date.now()}`, 3);
    const want = String(start + 3);
    await agent.waitForFunction((w) => [...document.querySelectorAll("[data-stock-qty]")].some((e) => e.getAttribute("data-stock-qty") === w), want, { timeout: 45000 })
      .catch(() => {});
    ok(await shownQty() === start + 3, `Products: the stock follows the warehouse within 30 seconds (shows ${await shownQty()}, expected ${want})`);

    // ---------------- C. product sheet: the facts, no add to cart, a way to New order ----------------
    await tile.click();
    const sheet = agent.locator("div.fixed.inset-0 div.bg-white:visible");
    await sheet.locator("[data-stock-qty]").waitFor({ timeout: 20000 });
    ok(await sheet.locator("[data-regular-price]").count() === 1, "Product sheet: available stock and regular price");
    ok(await sheet.locator("input[inputmode=decimal]").count() === 0, "Product sheet: no quantity box, no add to cart");
    await agent.screenshot({ path: path.join(OUT, "t40_agent_product_sheet.png"), fullPage: false });
    const go = sheet.locator('[data-order-hint] a[href="/agent/new-order"]');
    ok(await go.count() === 1, "Product sheet: a New order button for an agent who may order");
    await clickTo(agent, go, "/agent/new-order");
    ok(cartCalls.length === 0, `Products: no cart is read or changed (${cartCalls.length} cart calls)`);

    // ---------------- D. the agent sees what the database allows him (same reading as the API) ----------------
    const apiQty = await agent.evaluate(async (pid) => {
      const r = await fetch("/api/portal/catalog"); const j = await r.json();
      return (j.data?.items ?? j.items ?? []).find((i) => i.id === pid)?.stock_qty ?? null;
    }, PRODUCT);
    ok(Number(apiQty) === available(), `The catalog answer for the agent has the exact stock (${apiQty} of ${available()})`);

    // ---------------- E. a customer cannot open the agent's Products page ----------------
    const cust = await (await newContext(browser)).newPage();
    cust.on("pageerror", (e) => errors.push(`customer: ${e}`));
    await login(cust, "customer", "/portal");
    await cust.goto(`${BASE}/agent/products`);
    ok(new URL(cust.url()).pathname !== "/agent/products" || await cust.locator("[data-browse-only]").count() === 0,
      `Customer: no agent Products page (landed on ${new URL(cust.url()).pathname})`);
  } catch (e) {
    ok(false, `t40 stopped: ${e.message}`);
  } finally {
    ok(errors.length === 0, `No page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
    await browser.close();
    console.log(failures() ? `${failures()} FAILED` : "ALL PASS");
    process.exit(failures() ? 1 : 0);
  }
})();
