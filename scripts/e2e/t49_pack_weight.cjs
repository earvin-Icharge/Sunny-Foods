// v0.10.1 (Earvin, 2026-12-17): "There are items that are same product just different in weight. Maybe we can show
// the weight of the product in the product page to correlate the price and the weight of the product."
// What is checked: a product's pack weight shows beside its price on the staff Products page, on the New order form,
// in the stock list and the Stock in picker, in the agent's discussed-price boxes and in the customer's shop;
// 1,000 grams or more reads in kilos; a product with no weight saved shows none.
// The test sets three pack weights and puts them back at the end.
// LOCAL TEST COPY ONLY (scripts/e2e/local/start.sh).
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t49_pack_weight.cjs
const { chromium, BASE, newContext, login, openExact, fits360, localDb, preview, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t49 changes product weights: run it on the local test copy only.");
const { sql: db } = localDb();

const CUSTOMER = "c0000000-0000-0000-0000-0000000000a7";
// sku -> [grams to save, what the screens must show]
const WANT = { "CP-WAGYU": [500, "500 g"], "ST-RIBEYE": [1000, "1 kg"], "CP-PATTY": [1500, "1.5 kg"], "ST-CHUCK": [null, null] };
const SKUS = Object.keys(WANT);
const id = Object.fromEntries(SKUS.map((s) => [s, db(`select id from app.products where sku = '${s}' and deleted_at is null and active and archived_at is null`)]));
if (!SKUS.every((s) => /^[0-9a-f-]{36}$/.test(id[s]))) throw new Error("A product this test uses is missing on this local copy.");
const weights = () => db(`select string_agg(sku || '=' || coalesce(pack_weight_g::text, 'none'), ',' order by sku) from app.products where sku in (${SKUS.map((s) => `'${s}'`).join(",")})`);
const before = weights();
const restore = () => { for (const pair of before.split(",")) { const [sku, g] = pair.split("="); db(`update app.products set pack_weight_g = ${g === "none" ? "null" : Number(g)} where sku = '${sku}'`); } };
const count = (page, sel) => page.locator(sel).count();

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    for (const s of SKUS) db(`update app.products set pack_weight_g = ${WANT[s][0] === null ? "null" : WANT[s][0]} where sku = '${s}'`);

    // ---------------- A. staff Products page: the weight beside the price ----------------
    const boss = await (await newContext(browser)).newPage();
    boss.on("pageerror", (e) => errors.push(`boss: ${e}`));
    await login(boss, "owner", "/staff");
    await openExact(boss, "/staff/products");
    await boss.locator('[data-product-row="ST-RIBEYE"]:visible').waitFor({ timeout: 20000 });
    for (const s of SKUS.filter((x) => WANT[x][1])) {
      const mark = boss.locator(`[data-product-row="${s}"] [data-pack-weight]:visible`);
      ok(await mark.count() === 1 && await mark.getAttribute("data-pack-weight") === WANT[s][1] && (await mark.innerText()).trim() === WANT[s][1],
        `Products page: ${s} shows its pack weight (${WANT[s][1]})`);
    }
    ok(await count(boss, '[data-product-row="ST-CHUCK"]:visible') === 1 && await count(boss, '[data-product-row="ST-CHUCK"] [data-pack-weight]') === 0,
      "Products page: a product with no weight saved shows none");
    ok(await fits360(boss), "Products page fits 360 px");
    await preview(boss, boss.locator('[data-product-row="CP-WAGYU"]:visible'), "t49_products.png", 640);

    // ---------------- B. staff New order form ----------------
    await openExact(boss, `/staff/orders/new?customer=${CUSTOMER}`);
    await boss.locator('[data-product-card="ST-RIBEYE"]:visible').waitFor({ timeout: 20000 });
    ok(await boss.locator('[data-product-card="ST-RIBEYE"] [data-pack-weight]:visible').getAttribute("data-pack-weight") === "1 kg"
      && await boss.locator('[data-product-card="CP-PATTY"] [data-pack-weight]:visible').getAttribute("data-pack-weight") === "1.5 kg"
      && await count(boss, '[data-product-card="ST-CHUCK"] [data-pack-weight]') === 0, "New order form: each product card shows its pack weight");
    ok(await fits360(boss), "New order form fits 360 px");

    // ---------------- C. stock list and the Stock in picker ----------------
    await openExact(boss, "/staff/inventory");
    const stockLink = boss.locator(`a[href="/staff/inventory/batches?product=${id["CP-PATTY"]}"]:visible`);
    await stockLink.waitFor({ timeout: 20000 });
    const stockText = (await stockLink.innerText()).replace(/\s+/g, " ").trim();   // the number and its unit are joined by a no-break space
    ok(stockText.endsWith("· 1.5 kg"), `Stock list: the weight follows the name ("${stockText}")`);
    await openExact(boss, "/staff/inventory/adjust");   // since 0.13.0 Stock in takes no packs (they are made in Pack meat)
    const option = boss.locator(`option[value="${id["ST-RIBEYE"]}"]`).first();
    await option.waitFor({ state: "attached", timeout: 20000 });
    const optionText = (await option.textContent()).replace(/\s+/g, " ").trim();
    ok(optionText.includes("· 1 kg (ST-RIBEYE)"), `Adjust: the picker shows the weight ("${optionText}")`);

    // ---------------- D. agent app: discussed-price boxes ----------------
    const agent = await (await newContext(browser)).newPage();
    agent.on("pageerror", (e) => errors.push(`agent: ${e}`));
    await login(agent, "agent", "/agent");
    await openExact(agent, "/agent/customers/new");
    const box = agent.locator(`[data-price-row="${id["CP-WAGYU"]}"] b`).first();
    await box.waitFor({ state: "attached", timeout: 20000 });
    ok((await box.textContent()).replace(/\s+/g, " ").trim().endsWith("· 500 g")
      && !/ (g|kg)$/.test((await agent.locator(`[data-price-row="${id["ST-CHUCK"]}"] b`).first().textContent()).trim()),
      "Agent app: the discussed-price boxes show the weight after the name, and none when no weight is saved");

    // ---------------- E. customer's shop: kilos from 1,000 grams ----------------
    const customer = await (await newContext(browser)).newPage();
    customer.on("pageerror", (e) => errors.push(`customer: ${e}`));
    await login(customer, "customer", "/portal");
    await openExact(customer, "/portal");
    await customer.locator("main button.card:visible").first().waitFor({ timeout: 20000 });
    const tiles = await customer.locator("main button.card:visible").allInnerTexts();
    // [ \u00a0]: since 0.10.3 the shop joins the number and its unit with a no-break space, like every other list
    ok(tiles.some((x) => /· 1[ \u00a0]kg(\n|$)/.test(x)) && tiles.some((x) => /· 1\.5[ \u00a0]kg(\n|$)/.test(x)) && tiles.some((x) => /· 500[ \u00a0]g(\n|$)/.test(x)) && !tiles.some((x) => /1000[ \u00a0]g|1500[ \u00a0]g/.test(x)),
      "Customer's shop: weights read 500 g, 1 kg and 1.5 kg (not 1000 g)");
    ok(await fits360(customer), "Customer's shop fits 360 px");
  } catch (e) {
    ok(false, `t49 stopped: ${e.message}`);
  } finally {
    restore();
    ok(weights() === before, "The pack weights are put back as they were");
    ok(errors.length === 0, errors.length ? `Page errors: ${errors.join(" | ")}` : "No page errors");
    await browser.close();
  }
  console.log(failures() ? `${failures()} FAILED` : "ALL PASS");
  process.exit(failures() ? 1 : 0);
})();
