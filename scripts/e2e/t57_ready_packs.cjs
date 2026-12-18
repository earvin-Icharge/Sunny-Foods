// v0.13.1 (Earvin, 2026-12-18): "In stock, there should also be choices to add directly packed meat because before
// these system was made, there were already manually packed meats. Not everything is from raw meats to packaging."
// Answers: boss, office and warehouse; for good (also packs bought ready-packed); the packaging was already used, so
// packaging stock does not change; no approval.
// What is checked: Stock in has a "Ready packs" choice with its note; the warehouse stocks in whole packs of a product
// (a double tap saves once): exactly that many packs and one batch come in, one stock-in movement, no packing run, and
// no packaging material changes (every material counted before and after); the Batches page lists the batch; the office
// does the same; the driver cannot open Stock in; phone width; Chinese.
// LOCAL TEST COPY ONLY. Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t57_ready_packs.cjs
const fs = require("fs");
const path = require("path");
const { chromium, BASE, newContext, login, loginInLanguage, openExact, pageOpens, clickSave, fits360, localDb, preview, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t57 changes stock: run it on the local test copy only.");
const { sql: db } = localDb();

const one = (q) => db(q);
const num = (q) => Number(one(q));
const RIB = one(`select id from app.products where sku = 'ST-RIBEYE' and deleted_at is null`);
if (!/^[0-9a-f-]{36}$/.test(RIB)) throw new Error("ST-RIBEYE is missing on this local copy.");
const RUNID = Date.now().toString(36).toUpperCase();   // batch numbers of this run only (counted before and after)
const expiry = one(`select ((now() at time zone 'Asia/Manila')::date + 60)::text`);
const packs = () => num(`select coalesce(sum(qty), 0) from app.v_batch_stock where product_id = '${RIB}'`);
const mats = () => one(`select coalesce(jsonb_object_agg(code, app.material_stock(id) order by code)::text, '{}') from app.packaging_materials`);
const runs = () => num(`select count(*) from app.pack_runs`);
const seen = (s) => s.replace(/\s+/g, " ").trim();

async function stockReady(page, who, batchNo, n) {
  await openExact(page, "/staff/inventory/stock-in");
  const f = page.locator("main form").filter({ has: page.locator('[name="qty"]') });
  await f.locator('[data-stock-kind="product"]:visible').click();
  await f.locator("[data-ready-packs-help]:visible").waitFor({ timeout: 20000 });
  await f.locator(`[name="item_id"] option[value="${RIB}"]`).waitFor({ state: "attached", timeout: 20000 });
  await f.locator('[name="item_id"]').selectOption(RIB);
  await f.locator('[name="batch_no"]').fill(batchNo);
  await f.locator('[name="expiry_date"]').fill(expiry);
  await f.locator('[name="qty"]').fill(String(n));
  ok(await f.locator('[name="qty"]').getAttribute("step") === "1", `${who}: the packs box takes whole packs`);
  const b0 = { packs: packs(), mats: mats(), runs: runs(), batches: num(`select count(*) from app.batches where batch_no = '${batchNo}'`) };
  await clickSave(page, f.locator("button.btn-primary").last());
  ok(packs() === b0.packs + n, `${who}: exactly ${n} packs came into stock`);
  ok(num(`select count(*) from app.batches where batch_no = '${batchNo}' and item_type = 'product' and product_id = '${RIB}' and received_qty = ${n} and expiry_date = '${expiry}'`) === b0.batches + 1,
    `${who}: one batch of ${n} packs with its batch no. and expiry (a double tap saves once)`);
  ok(num(`select count(*) from app.stock_movements m join app.batches b on b.id = m.batch_id where b.batch_no = '${batchNo}' and m.kind = 'stock_in' and m.status = 'posted' and m.qty = ${n}`) === 1,
    `${who}: one stock-in movement, no approval needed`);
  ok(runs() === b0.runs, `${who}: no packing run`);
  ok(mats() === b0.mats, `${who}: no packaging material changed`);
  return f;
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    // ---------------- A. the warehouse stocks in ready packs ----------------
    const wh = await (await newContext(browser)).newPage();
    wh.on("pageerror", (e) => errors.push(`warehouse: ${e}`));
    await login(wh, "warehouse", "/staff");
    await stockReady(wh, "Warehouse", `T57-OLD-${RUNID}`, 4);
    ok(await fits360(wh), "Stock in with Ready packs fits a 360 px phone");
    await openExact(wh, "/staff/inventory/stock-in");
    await wh.locator('[data-stock-kind="product"]:visible').click();
    await wh.locator("[data-ready-packs-help]:visible").waitFor({ timeout: 20000 });
    // the choice buttons fade to their new colour: take the picture once no fading is running (L-054 note 6)
    await wh.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"), null, { timeout: 10000 });
    await preview(wh, wh.locator("main form").filter({ has: wh.locator('[name="qty"]') }), "t57_p1_ready_packs_360.png", 780);
    await openExact(wh, "/staff/inventory/batches");
    await wh.locator("main table").first().waitFor({ timeout: 20000 });
    ok(seen(await wh.locator("main").innerText()).includes(`T57-OLD-${RUNID}`), "Batches lists the ready packs' batch");

    // ---------------- B. the office does the same; the driver cannot ----------------
    const office = await (await newContext(browser)).newPage();
    office.on("pageerror", (e) => errors.push(`office: ${e}`));
    await login(office, "office", "/staff");
    await stockReady(office, "Office", `T57-BOUGHT-${RUNID}`, 2);
    const driver = await (await newContext(browser)).newPage();
    driver.on("pageerror", (e) => errors.push(`driver: ${e}`));
    await login(driver, "driver", "/staff");
    ok(!(await pageOpens(driver, "/staff/inventory/stock-in")), "The driver cannot open Stock in");

    // ---------------- C. Chinese ----------------
    const setLang = (role, lang) => db(`update app.profiles set language = '${lang}' where email like 'test+${role}@%'`);
    const lang0 = one(`select language from app.profiles where email like 'test+warehouse@%'`);
    try {
      const zh = await loginInLanguage(browser, "warehouse", "/staff", "zh-Hans", setLang);
      zh.on("pageerror", (e) => errors.push(`warehouse (Chinese): ${e}`));
      await openExact(zh, "/staff/inventory/stock-in");
      const words = JSON.parse(fs.readFileSync(path.join(__dirname, "../../messages/zh-Hans/inventory.json"), "utf8"));
      const form = zh.locator("main form").filter({ has: zh.locator('[name="qty"]') });
      await form.locator('[data-stock-kind="product"]:visible').click();
      await form.locator("[data-ready-packs-help]:visible").waitFor({ timeout: 20000 });
      await zh.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"), null, { timeout: 10000 });
      const text = seen(await form.innerText());
      ok(text.includes(words.readyPacks) && text.includes(seen(words.readyPacksHelp)) && text.includes(words.packsReceived) && !/\b(Ready|Packs|Save)\b/.test(text),
        "Ready packs is in Chinese");
      await preview(zh, form, "t57_p2_zh_360.png", 780);
    } finally {
      setLang("warehouse", lang0);
    }
  } catch (e) {
    ok(false, `t57 stopped: ${e.message}`);
  } finally {
    ok(errors.length === 0, `No page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
    await browser.close();
    console.log(failures() ? `${failures()} FAILED` : "ALL PASS");
    process.exit(failures() ? 1 : 0);
  }
})();
