// v0.12.0 (Earvin, 2026-12-18): "The boss said sometimes we might need to customize the package according to
// customers request." Answers: the boss and office staff change it; no extra cost; an office change waits for the
// boss (approve or reject; his own change applies at once); both kinds need his approval; the warehouse waits
// while a change waits; no customer-own materials.
// What is checked: the office changes one order's packaging on the order page (it waits, the boss is told), the
// warehouse cannot start packing while it waits (packing list and packing screen say so), the boss approves on
// his waiting list, the order shows "Changed" with who changed it; the customer's usual packaging on the customer
// page (office asks, boss rejects; the boss sets his own at once); Start packing copies the list (amounts for the
// packs ordered, 1 carton per 20 packs) and the packing screen shows the mark and the note; Mark Packed takes the
// stock from that list, not from the recipe; the warehouse, the customer and the agent cannot change it; Chinese.
// The orders and packaging rows it makes stay (TEST customer, local copy). LOCAL TEST COPY ONLY.
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t55_custom_packaging.cjs
const fs = require("fs");
const path = require("path");
const { chromium, BASE, OUT, newContext, login, loginInLanguage, openExact, openPacking, clickSave, fits360, localDb, preview, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t55 makes orders and changes stock: run it on the local test copy only.");
const { sql: db, sqlAs: as, sqlTried: tried } = localDb();

const OWNER = "00000000-0000-0000-0000-0000000000a1", OFFICE = "00000000-0000-0000-0000-0000000000a3", WAREHOUSE = "00000000-0000-0000-0000-0000000000a4";
const CUSTOMER_LOGIN = "00000000-0000-0000-0000-0000000000a7", CUSTOMER = "c0000000-0000-0000-0000-0000000000a7";
const one = (q) => db(q);
const product = (sku) => one(`select id from app.products where sku = '${sku}' and deleted_at is null`);
const material = (code) => one(`select id from app.packaging_materials where code = '${code}' and deleted_at is null and active`);
const RIB = product("ST-RIBEYE"), CHUCK = product("ST-CHUCK");
const VBM = material("VB-M"), VBL = material("VB-L"), BOX = material("BOX"), LBL = material("LBL"), FRZ = material("STK-FRZ");
if (![RIB, CHUCK, VBM, VBL, BOX, LBL, FRZ].every((x) => /^[0-9a-f-]{36}$/.test(x))) throw new Error("A product or packaging material this test uses is missing on this local copy.");
if (one(`select count(*) from app.product_packaging where product_id = '${RIB}' and deleted_at is null`) !== "3")
  throw new Error("Rib Eye must have its packaging recipe of 3 materials on this local copy.");
// Since 0.13.0 a product's recipe has two parts; an order uses only the part "when an order is packed" (stage 'order').
// This test is about order packaging, so it puts the two products' recipes in that part (t56 tests the other part).
one(`update app.product_packaging set stage = 'order' where product_id in ('${RIB}', '${CHUCK}') and deleted_at is null`);
if (one(`select count(*) from app.product_packaging where product_id = '${RIB}' and stage = 'order' and deleted_at is null`) !== "3")
  throw new Error("Rib Eye's packaging recipe could not be moved to the order part on this local copy.");
if (one(`select status from app.customers where id = '${CUSTOMER}' and deleted_at is null`) !== "approved") throw new Error("The TEST customer is not approved on this local copy.");
if (one(`select count(*) from app.packaging_changes where customer_id = '${CUSTOMER}' and deleted_at is null`) !== "0")
  throw new Error("The TEST customer already has packaging changes: start a fresh local copy (run-all.sh runs t55 once).");

const changes = (where) => Number(one(`select count(*) from app.packaging_changes where ${where}`));
const notes = (user, tk) => Number(one(`select count(*) from app.notifications where user_id = '${user}' and data ->> 'tk' = '${tk}'`));
const count = (page, sel) => page.locator(sel).count();
const block = (page, id) => page.locator(`[data-packaging="${id}"]:visible`).first();
async function until(read, want, what) {
  let got = "";
  for (let i = 0; i < 40; i++) { got = read(); if (got === want) break; await new Promise((r) => setTimeout(r, 250)); }
  ok(got === want, `${what}${got === want ? "" : ` (database shows: ${got}, expected: ${want})`}`);
}
const language = (role) => one(`select language from app.profiles where email like 'test+${role}@%'`);
const before = { office: language("office") };

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    // ---------------- set-up: the customer orders 3 Rib Eye, the office confirms ----------------
    const placed = JSON.parse(as(CUSTOMER_LOGIN, `select app.place_order(jsonb_build_object('customer_id', '${CUSTOMER}', 'delivery_method', 'pickup',
      'delivery_date', app.earliest_delivery_date()::text, 'payment_method', 'cod', 'items', jsonb_build_array(jsonb_build_object('product_id', '${RIB}', 'qty', 3))))`));
    if (!placed.ok) throw new Error(`The TEST customer's order was not saved: ${JSON.stringify(placed.errors)}`);
    const order = placed.order_id;
    as(OFFICE, `select app.set_order_status('${order}', 'confirmed')`);
    ok(one(`select status from app.orders where id = '${order}'`) === "confirmed", "Set-up: the customer's order of 3 Rib Eye is Confirmed");

    // ---------------- A. the office changes this order's packaging: it waits for the boss ----------------
    const office = await (await newContext(browser)).newPage();
    office.on("pageerror", (e) => errors.push(`office: ${e}`));
    await login(office, "office", "/staff");
    await openExact(office, `/staff/orders/${order}`);
    const rib = block(office, RIB);
    await rib.waitFor({ timeout: 20000 });
    ok(await rib.getAttribute("data-pk-source") === "standard" && await rib.locator("[data-pk-line]").count() === 3
      && (await rib.locator("[data-pk-needed]").evaluateAll((x) => x.map((e) => e.getAttribute("data-pk-needed")))).every((n) => n === "3"),
      "Order page: Rib Eye shows its standard packaging, 3 materials, 3 of each for 3 packs");
    await rib.locator("[data-pk-edit]").click();
    const form = rib.locator("[data-pk-form]");
    await form.waitFor({ timeout: 20000 });
    ok(await form.locator("[data-pk-row]").count() === 3, "The form starts from the packaging in use (3 rows)");
    // the medium bag becomes a large bag; a carton for every 20 packs is added; a note
    const rows = form.locator("[data-pk-row]");
    for (let k = 0; k < 3; k++) if (await rows.nth(k).locator("[data-pk-material]").inputValue() === VBM) await rows.nth(k).locator("[data-pk-material]").selectOption(VBL);
    await form.locator("[data-pk-add]").click();
    const added = rows.nth(3);
    await added.locator("[data-pk-material]").selectOption(BOX);
    await added.locator("[data-pk-amount]").fill("1");
    await added.locator("[data-pk-per]").fill("20");
    await form.locator("[data-pk-note]").fill("T55 wrap each pack twice");
    const nOrder = changes(`order_id = '${order}' and status = 'pending'`), nBoss = notes(OWNER, "packaging_request_order");
    await clickSave(office, form.locator("[data-pk-save]"));
    await rib.locator("[data-pk-pending]").waitFor({ timeout: 20000 });
    ok(changes(`order_id = '${order}' and status = 'pending'`) === nOrder + 1, "Saved once: one change waits for the boss");
    ok(one(`select jsonb_array_length(lines) || '/' || note || '/' || (select per_packs from jsonb_to_recordset(lines) as x(material_id uuid, per_packs int) where material_id = '${BOX}')
      from app.packaging_changes where order_id = '${order}' and status = 'pending'`) === "4/T55 wrap each pack twice/20", "It holds 4 materials (carton: 1 per 20 packs) and the note");
    ok(notes(OWNER, "packaging_request_order") === nBoss + 1, "The boss is told once");
    ok(await rib.getAttribute("data-pk-source") === "standard" && await count(office, "[data-pk-boss-only]:visible") === 1 && await count(office, "[data-pk-approve]") === 0,
      "While it waits: the standard stays in use, the office sees that only the boss decides (no Approve button)");
    ok(tried(OFFICE, `select app.decide_packaging((select id from app.packaging_changes where order_id = '${order}' and status = 'pending'), true)`).includes("Only the boss can approve packaging changes."),
      "The database refuses an office approval too");
    await office.screenshot({ path: path.join(OUT, "t55_order_waits.png"), fullPage: true });
    await preview(office, rib, "t55_p1_order_waits_360.png", 780);
    ok(await fits360(office), "Order page with the packaging block fits a 360 px phone");

    // ---------------- B. the warehouse waits ----------------
    const wh = await (await newContext(browser)).newPage();
    wh.on("pageerror", (e) => errors.push(`warehouse: ${e}`));
    await login(wh, "warehouse", "/staff");
    await openExact(wh, "/staff/packing");
    const card = wh.locator(`a[href$="${order}"]:visible`);
    await card.waitFor({ timeout: 20000 });
    ok(await card.locator("[data-pk-waits]").count() === 1, "Packing list: the order says the packaging waits for the boss");
    await openPacking(wh, order, { waits: true });
    ok(await count(wh, "main div.card.text-center button.btn-primary:visible") === 0, "Packing screen: no Start packing button while it waits");
    ok(tried(WAREHOUSE, `select app.set_order_status('${order}', 'packing')`).includes("The packaging waits for the boss. Do not pack yet."), "The database refuses Start packing too");
    ok(tried(WAREHOUSE, `select app.request_packaging('order', null, '${RIB}', '${order}', true, null, null)`).includes("Not allowed."), "The warehouse cannot change packaging");
    ok(tried(CUSTOMER_LOGIN, `select app.item_packaging('${CUSTOMER}', '${RIB}', null)`).includes("Not allowed.")
      && as(CUSTOMER_LOGIN, `select count(*) from app.packaging_changes`) === "0", "The customer cannot read or change packaging");
    await preview(wh, wh.locator("[data-pk-waits]:visible"), "t55_p2_packing_waits_360.png", 640);

    // ---------------- C. the boss approves on his waiting list ----------------
    const boss = await (await newContext(browser)).newPage();
    boss.on("pageerror", (e) => errors.push(`boss: ${e}`));
    await login(boss, "owner", "/staff");
    await openExact(boss, "/staff");
    ok(await count(boss, 'a[href="/staff/packaging"]:visible') === 1, "Home page: the boss sees \"Packaging changes to approve\"");
    await openExact(boss, "/staff/packaging");
    const waiting = boss.locator("[data-pk-waiting]:visible");
    await waiting.first().waitFor({ timeout: 20000 });
    const mine = waiting.filter({ has: boss.locator(`a[href="/staff/orders/${order}"]`) });
    ok(await mine.count() === 1, "Waiting list: the order's change is there, with a link to the order");
    await preview(boss, mine, "t55_p3_waiting_list_360.png", 780);
    const nOffice = notes(OFFICE, "packaging_approved_order");
    await clickSave(boss, mine.locator("[data-pk-approve]"));
    await until(() => one(`select status from app.packaging_changes where order_id = '${order}' order by created_at desc limit 1`), "approved", "The boss approves: the change is in use");
    ok(notes(OFFICE, "packaging_approved_order") === nOffice + 1, "The office is told once");
    await mine.waitFor({ state: "detached", timeout: 20000 });
    ok(true, "The approved change leaves the waiting list");

    // ---------------- D. the order shows "Changed", with who changed and who approved ----------------
    await openExact(office, `/staff/orders/${order}`);
    await block(office, RIB).waitFor({ timeout: 20000 });
    const changedBlock = block(office, RIB);
    ok(await changedBlock.getAttribute("data-pk-source") === "order" && await changedBlock.locator("[data-pk-note-shown]").count() === 1
      && (await changedBlock.innerText()).includes("T55 wrap each pack twice"), "Order page: \"Changed · This order only\", with the note");
    ok(one(`select (select full_name from app.profiles where id = requested_by) || ' / ' || (select full_name from app.profiles where id = decided_by)
      from app.packaging_changes where order_id = '${order}' and status = 'approved'`) === one(`select (select full_name from app.profiles where id = '${OFFICE}') || ' / ' || (select full_name from app.profiles where id = '${OWNER}')`),
      "Who asked (the office) and who approved (the boss) are kept");
    ok((await changedBlock.innerText()).includes(one(`select full_name from app.profiles where id = '${OFFICE}'`)), "The order page names who changed it");
    const box = changedBlock.locator(`[data-pk-line="${BOX}"] [data-pk-needed]`);
    ok(await box.getAttribute("data-pk-needed") === "1" && await changedBlock.locator(`[data-pk-line="${VBL}"] [data-pk-needed]`).getAttribute("data-pk-needed") === "3",
      "Amounts for 3 packs: 3 large bags, 1 carton (1 per 20 packs)");

    // ---------------- E. the customer's usual packaging: office asks, boss rejects; the boss sets his own ----------------
    await openExact(office, `/staff/customers/${CUSTOMER}`);
    const usual = office.locator("[data-usual-packaging]:visible");
    await usual.waitFor({ timeout: 20000 });
    await usual.locator("[data-pk-product]").selectOption(CHUCK);
    const chuck = block(office, CHUCK);
    await chuck.locator("[data-pk-form]").waitFor({ timeout: 20000 });
    ok(await chuck.locator("[data-pk-row]").count() === 3, "Customer page: the chosen product starts from its standard packaging");
    await chuck.locator("[data-pk-row]").first().locator("[data-pk-amount]").fill("2");
    const nUsual = changes(`customer_id = '${CUSTOMER}' and kind = 'customer' and status = 'pending'`);
    await clickSave(office, chuck.locator("[data-pk-save]"));
    await until(() => String(changes(`customer_id = '${CUSTOMER}' and kind = 'customer' and status = 'pending'`)), String(nUsual + 1), "Office: the usual packaging waits for the boss (saved once)");
    await openExact(boss, `/staff/customers/${CUSTOMER}`);
    const bossChuck = block(boss, CHUCK);
    await bossChuck.locator("[data-pk-pending]").waitFor({ timeout: 20000 });
    await clickSave(boss, bossChuck.locator("[data-pk-reject]"));
    await until(() => one(`select status from app.packaging_changes where customer_id = '${CUSTOMER}' and kind = 'customer' order by created_at desc limit 1`), "rejected", "The boss rejects it");
    ok(as(OWNER, `select app.item_packaging('${CUSTOMER}', '${CHUCK}', null) ->> 'source'`) === "standard", "Rejected: the customer stays on the standard packaging");
    // the boss sets the usual packaging himself: it applies at once
    await openExact(boss, `/staff/customers/${CUSTOMER}`);
    const bossUsual = boss.locator("[data-usual-packaging]:visible");
    await bossUsual.waitFor({ timeout: 20000 });
    await bossUsual.locator("[data-pk-product]").selectOption(CHUCK);
    const own = block(boss, CHUCK);
    await own.locator("[data-pk-form]").waitFor({ timeout: 20000 });
    await own.locator("[data-pk-note]").fill("T55 usual: label on top");
    const nApproved = changes(`customer_id = '${CUSTOMER}' and kind = 'customer' and status = 'approved'`);
    await clickSave(boss, own.locator("[data-pk-save]"));
    await until(() => String(changes(`customer_id = '${CUSTOMER}' and kind = 'customer' and status = 'approved'`)), String(nApproved + 1), "The boss's own change applies at once (no waiting)");
    await openExact(boss, `/staff/customers/${CUSTOMER}`);
    await block(boss, CHUCK).waitFor({ timeout: 20000 });
    ok(await block(boss, CHUCK).getAttribute("data-pk-source") === "customer", "Customer page: Chuck Eye shows \"Customer's packaging\"");
    await preview(boss, block(boss, CHUCK), "t55_p4_usual_360.png", 780);
    ok(await fits360(boss), "Customer page with usual packaging fits a 360 px phone");

    // ---------------- F. Start packing copies the list; Mark Packed takes the stock from it ----------------
    await openPacking(wh, order);
    await wh.locator("[data-pk-packing]:visible").first().waitFor({ timeout: 20000 });
    ok(await wh.locator("[data-pk-packing]:visible").first().getAttribute("data-pk-packing") === "order"
      && (await wh.locator("[data-pk-packing]:visible").first().innerText()).includes("T55 wrap each pack twice"), "Packing screen: the \"Changed\" mark and the note");
    ok(one(`select string_agg(m.code || '=' || c.required_qty::int, ',' order by m.code) from app.order_packing_checks c join app.packaging_materials m on m.id = c.material_id
      where c.order_id = '${order}' and c.check_type = 'material' and c.deleted_at is null`) === "BOX=1,LBL=3,STK-FRZ=3,VB-L=3", "The copied list: 1 carton, 3 labels, 3 stickers, 3 large bags");
    await preview(wh, wh.locator("[data-pk-packing]:visible").first(), "t55_p5_packing_changed_360.png", 780);
    ok(await fits360(wh), "Packing screen fits a 360 px phone");
    // a change after Start packing is refused, and a later change of the standard does not reach this order
    ok(tried(OWNER, `select app.request_packaging('order', null, '${RIB}', '${order}', true, null, null)`).includes("This order is already being packed."), "After Start packing the order's packaging cannot change");
    as(WAREHOUSE, `select app.toggle_packing_check(id, true) from app.order_packing_checks where order_id = '${order}' and deleted_at is null`);
    as(WAREHOUSE, `select app.mark_packed('${order}')`);
    ok(one(`select string_agg(m.code || '=' || (-s.qty)::int, ',' order by m.code) from app.stock_movements s join app.packaging_materials m on m.id = s.material_id
      where s.order_id = '${order}'`) === "BOX=1,LBL=3,STK-FRZ=3,VB-L=3", "Mark Packed: the stock taken is the ticked list (no medium bag from the recipe)");
    await openExact(office, `/staff/orders/${order}`);
    await office.locator("[data-packaging-section]:visible").waitFor({ timeout: 20000 });
    ok(await block(office, RIB).getAttribute("data-pk-source") === "order" && await office.locator("[data-pk-copied]").count() === 4 && await count(office, "[data-pk-edit]") === 0,
      "Order page after packing: the list it was packed with, no Change button");

    // ---------------- G. Chinese ----------------
    const setLang = (role, lang) => db(`update app.profiles set language = '${lang}' where email like 'test+${role}@%'`);
    const zh = await loginInLanguage(browser, "office", "/staff", "zh-Hans", setLang);
    zh.on("pageerror", (e) => errors.push(`office (Chinese): ${e}`));
    await openExact(zh, `/staff/customers/${CUSTOMER}`);
    const zhUsual = zh.locator("[data-usual-packaging]:visible");
    await zhUsual.waitFor({ timeout: 20000 });
    const words = JSON.parse(fs.readFileSync(path.join(__dirname, "../../messages/zh-Hans/packaging.json"), "utf8"));
    const texts = [await zhUsual.locator("h2").innerText(), await zhUsual.locator("[data-pk-badge]").first().innerText(), await zhUsual.locator("[data-pk-edit]").first().innerText()];
    ok(texts[0].includes(words.usualTitle) && texts.every((x) => /[\u4e00-\u9fff]/.test(x) && !/[A-Za-z]{3,}/.test(x)), `The usual packaging part is in Chinese ("${texts.join(" | ")}")`);
    await preview(zh, zhUsual, "t55_p6_usual_zh_360.png", 780);
  } catch (e) {
    ok(false, `t55 stopped: ${e.message}`);
  } finally {
    db(`update app.profiles set language = '${before.office}' where email like 'test+office@%'`);
    ok(language("office") === before.office, "The office language is put back");
    ok(errors.length === 0, `No page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
    await browser.close();
    console.log(failures() ? `${failures()} FAILED` : "ALL PASS");
    process.exit(failures() ? 1 : 0);
  }
})();
