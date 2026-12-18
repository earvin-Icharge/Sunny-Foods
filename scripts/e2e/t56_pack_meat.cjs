// v0.13.0 (Earvin, 2026-12-18): "We want to capture how many meats are packed using certain packaging. We want to
// monitor the use of packaging also." Flow: stock in raw meat by weight -> what to make -> pack weight -> packaging
// (must be in stock) -> how many packs and which packaging were used -> date and batch no. -> the stock of the packs.
// Answers: raw meat in kg; bags, labels and stickers are used when the meat is packed; the left-over goes back to raw
// stock; sauces the same; the warehouse, the office and the boss pack; the warehouse types the expiry of the packs;
// only the boss types and sees the price of raw meat.
// What is checked: the boss adds a raw item, links a product to it ("Cut from") and adds a material to the part
// "When the meat is packed" (the other part's materials are not offered there); he stocks in raw meat in kg with his
// price, which the office does not see; the warehouse packs: the screen works out the packs that fit and what goes
// back to raw stock, and keeps Save off while a packaging material is short; after a stock in of that material the
// save takes the meat, the waste and the packaging out and makes one batch of packs (counted before and after);
// the stock page, the packing list and the movements show it; the boss changes his price on the Batches page, the
// warehouse sees no price; the office may pack, the driver may not; phone width; Chinese.
// LOCAL TEST COPY ONLY. Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t56_pack_meat.cjs
const fs = require("fs");
const path = require("path");
const { chromium, BASE, newContext, login, loginInLanguage, openExact, pageOpens, clickSave, fits360, localDb, preview, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t56 changes stock: run it on the local test copy only.");
const { sql: db } = localDb();

const one = (q) => db(q);
const num = (q) => Number(one(q));
const RAW = "T56-RIB", BAG = "T56-BAG";
const RIB = one(`select id from app.products where sku = 'ST-RIBEYE' and deleted_at is null`);
const VBM = one(`select id from app.packaging_materials where code = 'VB-M' and deleted_at is null`);
if (![RIB, VBM].every((x) => /^[0-9a-f-]{36}$/.test(x))) throw new Error("ST-RIBEYE or VB-M is missing on this local copy.");
if (one(`select count(*) from app.raw_items where code = '${RAW}'`) !== "0") throw new Error("T56 already ran on this local copy: start a fresh one (run-all.sh).");
// set-up: a packaging material with no stock yet (it is stocked in through the screen below), and a pack weight for Rib Eye
one(`insert into app.packaging_materials (code, name, name_zh_hans, name_zh_hant, name_tl, unit) values ('${BAG}', 'T56 vacuum bag', 'T56 真空袋', 'T56 真空袋', 'T56 vacuum bag', 'pcs')`);
const BAGID = one(`select id from app.packaging_materials where code = '${BAG}'`);
if (!(Number(one(`select coalesce(pack_weight_g, 0) from app.products where id = '${RIB}'`)) > 0)) one(`update app.products set pack_weight_g = 1000 where id = '${RIB}'`);
const W = Number(one(`select pack_weight_g from app.products where id = '${RIB}'`)) / 1000;   // kg per pack
// VB-M must be in the other part ("When an order is packed", t55 put it there) for the check that it is not offered
if (one(`select stage from app.product_packaging where product_id = '${RIB}' and material_id = '${VBM}' and deleted_at is null`) !== "order")
  throw new Error("VB-M is not in Rib Eye's order part on this local copy (t55 puts it there; run the whole set with run-all.sh).");

const TAKEN = 5, WASTE = 0.2;
const PACKS = Math.floor((TAKEN - WASTE) / W + 1e-9);
const r3 = (x) => Math.round(x * 1000) / 1000;
const BACK = r3(TAKEN - PACKS * W - WASTE);
const today = one(`select (now() at time zone 'Asia/Manila')::date::text`);
const expiry = one(`select ((now() at time zone 'Asia/Manila')::date + 90)::text`);
const saveBtn = (form) => form.locator("button.btn-primary").last();
const seen = (s) => s.replace(/\s+/g, " ").trim();

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    // ---------------- A. the boss adds a raw item ----------------
    const boss = await (await newContext(browser)).newPage();
    boss.on("pageerror", (e) => errors.push(`boss: ${e}`));
    await login(boss, "owner", "/staff");
    await openExact(boss, "/staff/products/raw");
    await boss.locator("[data-open-raw-form] summary:visible").click();
    let f = boss.locator("[data-open-raw-form] form");
    await f.locator('[name="code"]').fill(RAW);
    await f.locator('[name="name"]').fill("T56 Rib Eye (raw)");
    await f.locator('[name="name_zh_hans"]').fill("T56 肉眼原料");
    await f.locator('[name="low_stock_level"]').fill("1");
    let before = num(`select count(*) from app.raw_items where code = '${RAW}'`);
    await clickSave(boss, saveBtn(f));
    ok(num(`select count(*) from app.raw_items where code = '${RAW}' and kind = 'meat' and storage = 'frozen'`) === before + 1, "Raw item added (1 row, meat, frozen)");
    const RAWID = one(`select id from app.raw_items where code = '${RAW}'`);
    await boss.locator(`[data-raw-item="${RAW}"]:visible`).waitFor({ timeout: 20000 });
    ok(true, "The raw item is in the list");

    // ---------------- B. "Cut from" and the part "When the meat is packed" ----------------
    await openExact(boss, `/staff/products/${RIB}`);
    const cut = boss.locator("[data-cut-from]");
    await cut.locator(`option[value="${RAWID}"]`).waitFor({ state: "attached", timeout: 20000 });
    await cut.selectOption(RAWID);
    f = boss.locator("main form").filter({ has: cut });
    await clickSave(boss, saveBtn(f));
    ok(one(`select raw_item_id from app.products where id = '${RIB}'`) === RAWID, "Rib Eye is cut from the new raw item");
    const packPart = boss.locator('[data-recipe-stage="pack"]');
    await openExact(boss, `/staff/products/${RIB}`);
    await packPart.locator("select").waitFor({ timeout: 20000 });
    ok(await packPart.locator(`option[value="${VBM}"]`).count() === 0 && await boss.locator(`[data-recipe-stage="order"] option[value="${VBM}"]`).count() === 1,
      "A material of the order part (VB-M) is not offered in the packing part, and is in its own part");
    await packPart.locator("select").selectOption(BAGID);
    await packPart.locator('input[type="number"]').fill("1");
    before = num(`select count(*) from app.product_packaging where product_id = '${RIB}' and material_id = '${BAGID}' and stage = 'pack' and deleted_at is null`);
    await clickSave(boss, packPart.locator("button.btn-primary"));
    ok(num(`select count(*) from app.product_packaging where product_id = '${RIB}' and material_id = '${BAGID}' and stage = 'pack' and qty_per_unit = 1 and deleted_at is null`) === before + 1,
      "The bag is in the part \"When the meat is packed\" (1 per pack)");

    // ---------------- C. the boss stocks in raw meat in kg, with his price ----------------
    await openExact(boss, "/staff/inventory/stock-in");
    f = boss.locator("main form").filter({ has: boss.locator('[name="qty"]') });
    // ready packs (packed before the app, or bought packed) are stocked in here too since 0.13.1: t57
    ok(await f.locator('[data-stock-kind="raw"].bg-sunny:visible').count() === 1 && await f.locator("[data-ready-packs-help]:visible").count() === 0,
      "Stock in opens on raw meat");
    await f.locator(`[name="item_id"] option[value="${RAWID}"]`).waitFor({ state: "attached", timeout: 20000 });
    await f.locator('[name="item_id"]').selectOption(RAWID);
    await f.locator('[name="batch_no"]').fill("T56-RAW");
    await f.locator('[name="qty"]').fill("6.5");
    await f.locator("[data-raw-cost]").fill("400");
    before = num(`select count(*) from app.batches where batch_no = 'T56-RAW'`);
    await clickSave(boss, saveBtn(f));
    ok(num(`select count(*) from app.batches where batch_no = 'T56-RAW' and item_type = 'raw' and raw_item_id = '${RAWID}' and received_qty = 6.5`) === before + 1, "Raw stock in: 6.5 kg in one raw batch");
    const RAWBATCH = one(`select id from app.batches where batch_no = 'T56-RAW'`);
    ok(one(`select cost_per_kg from app.raw_batch_costs where batch_id = '${RAWBATCH}'`) === "400.00", "The boss's price per kg is saved (400)");

    const office = await (await newContext(browser)).newPage();
    office.on("pageerror", (e) => errors.push(`office: ${e}`));
    await login(office, "office", "/staff");
    await openExact(office, "/staff/inventory/stock-in");
    await office.locator("main form [name=\"qty\"]").waitFor({ timeout: 20000 });
    ok(await office.locator("[data-raw-cost]").count() === 0, "The office opens Stock in, without the price box");

    // ---------------- D. the warehouse packs ----------------
    const wh = await (await newContext(browser)).newPage();
    wh.on("pageerror", (e) => errors.push(`warehouse: ${e}`));
    await login(wh, "warehouse", "/staff");
    const fill = async () => {
      await openExact(wh, "/staff/inventory/pack");
      const form = wh.locator("[data-pack-form]:visible");
      await form.locator(`[name="raw_batch_id"] option[value="${RAWBATCH}"]`).waitFor({ state: "attached", timeout: 20000 });
      await form.locator('[name="raw_batch_id"]').selectOption(RAWBATCH);
      await form.locator('[name="weight_kg"]').fill(String(TAKEN));
      await form.locator('[name="product_id"]').selectOption(RIB);
      await form.locator('[name="waste_kg"]').fill(String(WASTE));
      await form.locator('[name="packs"]').fill(String(PACKS));
      await form.locator('[name="batch_no"]').fill("T56-PACKS");
      await form.locator('[name="expiry_date"]').fill(expiry);
      return form;
    };
    let pf = await fill();
    ok(seen(await pf.locator("[data-pack-weight]").innerText()) === `${W * 1000} g`, `The pack weight comes from the product (${W * 1000} g)`);
    ok(seen(await pf.locator("[data-pack-summary] b").first().innerText()) === String(PACKS) && seen(await pf.locator("[data-pack-back]").innerText()) === `${BACK} kg`,
      `The screen works out what goes back to raw stock (${BACK} kg for ${PACKS} packs)`);
    ok(await pf.locator(`[data-pack-material="${BAG}"] .text-st-problem`).count() === 1 && await pf.locator("[data-pack-save]").isDisabled(),
      "The bag is short (none in stock): the bag line says so and Save packing stays off");
    await preview(wh, pf.locator("[data-pack-packaging]"), "t56_p1_short_360.png", 780);
    ok(await fits360(wh), "Pack meat fits a 360 px phone");

    // the warehouse stocks in the bags, then packs
    await openExact(wh, "/staff/inventory/stock-in");
    f = wh.locator("main form").filter({ has: wh.locator('[name="qty"]') });
    await f.locator('[data-stock-kind="material"]:visible').click();
    await f.locator(`[name="item_id"] option[value="${BAGID}"]`).waitFor({ state: "attached", timeout: 20000 });
    await f.locator('[name="item_id"]').selectOption(BAGID);
    await f.locator('[name="qty"]').fill(String(PACKS + 5));
    await clickSave(wh, saveBtn(f));
    ok(num(`select app.material_stock('${BAGID}')`) === PACKS + 5, `${PACKS + 5} bags stocked in`);

    pf = await fill();
    ok(!(await pf.locator("[data-pack-save]").isDisabled()) && await pf.locator(`[data-pack-material="${BAG}"] .text-st-problem`).count() === 0, "With the bags in stock, Save packing is on");
    const runs = () => num(`select count(*) from app.pack_runs where raw_batch_id = '${RAWBATCH}'`);
    const packs = () => num(`select coalesce(sum(qty), 0) from app.v_batch_stock where product_id = '${RIB}'`);
    const b0 = { runs: runs(), packs: packs(), bags: num(`select app.material_stock('${BAGID}')`), raw: num(`select app.raw_stock('${RAWID}')`) };
    await preview(wh, pf.locator("[data-pack-summary]"), "t56_p2_ready_360.png", 780);
    await clickSave(wh, pf.locator("[data-pack-save]"));
    ok(runs() === b0.runs + 1, "One packing run saved (a double tap saves once)");
    ok(packs() === b0.packs + PACKS, `${PACKS} packs came into stock`);
    ok(num(`select app.material_stock('${BAGID}')`) === b0.bags - PACKS, `${PACKS} bags taken from stock`);
    ok(r3(num(`select app.raw_stock('${RAWID}')`)) === r3(b0.raw - PACKS * W - WASTE), `Raw stock: ${r3(PACKS * W)} kg packed and ${WASTE} kg waste taken out, ${BACK} kg back`);
    const run = one(`select run_no || '|' || b.batch_no || '|' || k.expiry_date::text || '|' || k.production_date::text from app.pack_runs k join app.batches b on b.id = k.batch_id where k.raw_batch_id = '${RAWBATCH}'`);
    const [RUN, batchNo, exp, made] = run.split("|");
    ok(batchNo === "T56-PACKS" && exp === expiry && made === today, `The packs' batch has its batch no., packing date and expiry (${run})`);
    await wh.locator(`[data-pack-run="${RUN}"]:visible`).waitFor({ timeout: 20000 });
    const used = seen(await wh.locator(`[data-pack-run="${RUN}"] [data-pack-run-packaging]`).innerText());
    ok(used === `T56 vacuum bag × ${PACKS} pcs`, `Recent packing lists the run with its packaging by name ("${used}")`);

    // ---------------- E. stock page, movements, batches ----------------
    await openExact(wh, "/staff/inventory");
    const rawRow = wh.locator(`[data-raw-stock="${RAW}"]:visible`);
    await rawRow.waitFor({ timeout: 20000 });
    ok(seen(await rawRow.innerText()).includes(`${r3(6.5 - PACKS * W - WASTE)} kg`), "Stock page: the raw meat in kg");
    ok(seen(await wh.locator(`[data-used-today="${BAG}"]`).innerText()) === String(PACKS), `Stock page: "Used today" shows the ${PACKS} bags`);
    await preview(wh, wh.locator("[data-stock-raw]"), "t56_p3_stock_360.png", 780);
    await openExact(wh, `/staff/inventory/movements?q=${RUN}`);
    await wh.locator("main table tbody tr").first().waitFor({ timeout: 20000 });
    ok(await wh.locator("main table tbody tr").count() === 4, "Movements: the run shows 4 lines (raw taken, waste, packs, bags)");
    await openExact(wh, "/staff/inventory/batches");
    await wh.locator("main table").first().waitFor({ timeout: 20000 });
    const words = JSON.parse(fs.readFileSync(path.join(__dirname, "../../messages/en/inventory.json"), "utf8"));
    ok(await wh.locator("[data-raw-cost-form]").count() === 0 && !(await wh.locator("main thead").first().innerText()).includes(words.pricePerKgShort), "Batches: the warehouse sees no price column");

    await openExact(boss, "/staff/inventory/batches");
    const cost = boss.locator("[data-raw-cost-form]:visible").first();
    await cost.waitFor({ timeout: 20000 });
    await cost.locator("input").fill("410");
    await clickSave(boss, cost.locator("button"));
    ok(one(`select cost_per_kg from app.raw_batch_costs where batch_id = '${RAWBATCH}'`) === "410.00", "The boss changes his price on the Batches page (410)");

    // ---------------- F. who may pack ----------------
    ok(await pageOpens(office, "/staff/inventory/pack") && await office.locator("[data-pack-form]:visible").count() === 1, "The office may pack");
    const driver = await (await newContext(browser)).newPage();
    driver.on("pageerror", (e) => errors.push(`driver: ${e}`));
    await login(driver, "driver", "/staff");
    ok(!(await pageOpens(driver, "/staff/inventory/pack")), "The driver cannot open Pack meat");

    // ---------------- G. Chinese ----------------
    const setLang = (role, lang) => db(`update app.profiles set language = '${lang}' where email like 'test+${role}@%'`);
    const lang0 = one(`select language from app.profiles where email like 'test+warehouse@%'`);
    try {
      const zh = await loginInLanguage(browser, "warehouse", "/staff", "zh-Hans", setLang);
      zh.on("pageerror", (e) => errors.push(`warehouse (Chinese): ${e}`));
      await openExact(zh, "/staff/inventory/pack");
      const words = JSON.parse(fs.readFileSync(path.join(__dirname, "../../messages/zh-Hans/inventory.json"), "utf8"));
      const form = zh.locator("[data-pack-form]:visible");
      await form.waitFor({ timeout: 20000 });
      const text = seen(await form.innerText());
      ok(text.includes(words.rawBatch) && text.includes(words.savePacking) && !/\b(Raw|Packs|Waste|Save)\b/.test(text), "Pack meat is in Chinese");
      await preview(zh, form, "t56_p4_zh_360.png", 780);
    } finally {
      setLang("warehouse", lang0);
    }
  } catch (e) {
    ok(false, `t56 stopped: ${e.message}`);
  } finally {
    ok(errors.length === 0, `No page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
    await browser.close();
    console.log(failures() ? `${failures()} FAILED` : "ALL PASS");
    process.exit(failures() ? 1 : 0);
  }
})();
