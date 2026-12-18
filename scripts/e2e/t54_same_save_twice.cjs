// v0.11.2 (Earvin, 2026-12-18): "Build unique key" (gap G15; the second half of rule #67/#85).
// t53 proves that a double tap cannot SEND a save twice. This test proves what the server does when the same save
// ARRIVES more than once anyway (a weak connection, a network box in between, or a person who taps again after
// the answer was lost): it is saved once, and every later arrival gets the first one's answer.
//   sendTwice()  – the request of one tap is sent to the server twice at the same instant, and a third time after
//   loseAnswer() – the server saves, the answer is thrown away, the person taps again
// Staff app (boss): stock in, stock adjustment, place an order, record a payment (also with a lost answer).
// Order app (customer): place the order, payment proof, new address (also with a lost answer).
// The check is real: the same stock adjustment saved twice ON PURPOSE (two separate saves) makes 2 rows.
// Every count is of the same rows before and after. A run uses its own tag, so it can be run again on a used copy.
// LOCAL TEST COPY ONLY (scripts/e2e/local/start.sh). Run by scripts/e2e/run-all.sh after t53.
const path = require("path");
const { chromium, BASE, OUT, newContext, login, openExact, sendTwice, loseAnswer, isSave, localDb, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t54 makes test rows: run it on the local test copy only.");
const { sql: db, sqlAs: as } = localDb();

const TAG = Math.random().toString(36).slice(2, 7).toUpperCase();
const OWNER = "00000000-0000-0000-0000-0000000000a1";
const CUSTOMER_LOGIN = "00000000-0000-0000-0000-0000000000a7", CUSTOMER = "c0000000-0000-0000-0000-0000000000a7";
const RIB = db(`select id from app.products where sku = 'ST-RIBEYE' and deleted_at is null and active and archived_at is null`);
const STRIP = db(`select id from app.products where sku = 'ST-STRIP' and deleted_at is null and active and archived_at is null`);
if (![RIB, STRIP].every((x) => /^[0-9a-f-]{36}$/.test(x))) throw new Error("A product this test uses is missing on this local copy.");
if (db(`select status from app.customers where id = '${CUSTOMER}' and deleted_at is null`) !== "approved") throw new Error("The TEST customer is not approved on this local copy.");
const n = (q) => Number(db(q));
const once = (before, now, what) => ok(now === before + 1, `${what}: 1 new row, not more (before ${before}, now ${now})`);
const allOk = (r, what) => ok(r.answers.every((s) => s === 200), `${what}: the server answered all three arrivals without an error (${r.answers.join(", ")})`);
const saveBtn = (form) => form.locator("button.btn-primary").last();
/** A plain tap on a save, and the server's answer to it. */
const tapSave = (page, button, path) => Promise.all([
  page.waitForResponse((r) => isSave(r.request()) && (!path || new URL(r.url()).pathname === path), { timeout: 30000 }).then((r) => r.finished()),
  button.click(),
]);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    as(OWNER, `select test_support.stock_packs('${RIB}', 'T54${TAG}', current_date, current_date + 10, 'freezer_1', 30)`);
    as(OWNER, `select test_support.stock_packs('${STRIP}', 'T54${TAG}S', current_date, current_date + 10, 'freezer_1', 30)`);
    const day = db("select app.earliest_delivery_date()::text");
    const orders = () => n(`select count(*) from app.orders where customer_id = '${CUSTOMER}'`);

    // ---------------- A. boss, staff app ----------------
    const boss = await (await newContext(browser)).newPage();
    boss.on("pageerror", (e) => errors.push(`boss: ${e}`));
    await login(boss, "owner", "/staff");

    // A1. stock in (a packaging material: packs are made in Pack meat since 0.13.0)
    await openExact(boss, "/staff/inventory/stock-in");
    let f = boss.locator("main form").filter({ has: boss.locator('[name="qty"]') });
    await f.locator('[data-stock-kind="material"]:visible').click();
    const LABEL = db("select id from app.packaging_materials where code = 'LBL' and deleted_at is null");
    await f.locator(`[name="item_id"] option[value="${LABEL}"]`).waitFor({ state: "attached", timeout: 20000 });
    await f.locator('[name="item_id"]').selectOption(LABEL);
    await f.locator('[name="batch_no"]').fill(`T54-${TAG}-IN`);
    await f.locator('[name="qty"]').fill("2");
    const stockIn = () => n(`select count(*) from app.stock_movements m join app.batches b on b.id = m.batch_id where b.batch_no = 'T54-${TAG}-IN'`);
    let before = stockIn();
    allOk(await sendTwice(boss, saveBtn(f)), "Staff app, stock in");
    once(before, stockIn(), "Staff app, stock in sent three times");
    ok(n(`select coalesce(sum(m.qty), 0) from app.stock_movements m join app.batches b on b.id = m.batch_id where b.batch_no = 'T54-${TAG}-IN'`) === 2, "Staff app, stock in: 2 labels came in, not 4 or 6");

    // A2. stock adjustment
    const adjust = async (reason) => {
      await openExact(boss, "/staff/inventory/adjust");
      const form = boss.locator("main form").filter({ has: boss.locator('[name="reason"]') });
      await form.locator('[name="item_id"]').selectOption(STRIP);
      await form.locator('[name="qty"]').fill("1");
      await form.locator('[name="reason"]').fill(reason);
      return form;
    };
    const moved = (reason) => n(`select count(*) from app.stock_movements where reason = '${reason}'`);
    f = await adjust(`T54 ${TAG} adjust`);
    before = moved(`T54 ${TAG} adjust`);
    allOk(await sendTwice(boss, saveBtn(f)), "Staff app, stock adjustment");
    once(before, moved(`T54 ${TAG} adjust`), "Staff app, stock adjustment sent three times");

    // A3. the check is real: the same adjustment saved twice ON PURPOSE (two separate saves) is two rows
    before = moved(`T54 ${TAG} on purpose`);
    for (let i = 0; i < 2; i++) {
      f = await adjust(`T54 ${TAG} on purpose`);
      await tapSave(boss, saveBtn(f));
      await boss.waitForURL((u) => u.pathname === "/staff/inventory", { timeout: 30000 });
    }
    ok(moved(`T54 ${TAG} on purpose`) === before + 2, `The check is real: the same adjustment saved twice on purpose is 2 rows (before ${before}, now ${moved(`T54 ${TAG} on purpose`)})`);

    // A4. place an order
    await openExact(boss, `/staff/orders/new?customer=${CUSTOMER}`);
    await boss.locator('[data-product-card="ST-RIBEYE"]:visible').waitFor({ timeout: 20000 });
    await boss.locator('[data-product-card="ST-RIBEYE"] [data-qty-plus]').click();
    await boss.locator('select:has(option[value="pickup"]):visible').selectOption("pickup");
    await boss.locator('input[type="date"]:visible').fill(day);
    await boss.locator("[data-place-order]:visible:not(:disabled)").waitFor({ timeout: 20000 });
    before = orders();
    allOk(await sendTwice(boss, boss.locator("[data-place-order]:visible")), "Staff app, place an order");
    await boss.waitForURL((u) => /^\/staff\/orders\/[0-9a-f-]{36}$/.test(u.pathname), { timeout: 30000 }).catch(() => { throw new Error("Staff app: the order was not placed"); });
    once(before, orders(), "Staff app, place an order sent three times");
    const ORDER = new URL(boss.url()).pathname.split("/").pop();

    // A5. record a payment
    const payForm = async (ref) => {
      await openExact(boss, `/staff/orders/${ORDER}`);
      await boss.locator("main [data-open-payment]:visible").click();
      const form = boss.locator("main form").filter({ has: boss.locator('[name="amount"]') });
      await form.locator('[name="amount"]').fill("1");
      await form.locator('[name="reference"]').fill(ref);
      return form;
    };
    const paid = (ref) => n(`select count(*) from app.payments where order_id = '${ORDER}' and reference = '${ref}'`);
    f = await payForm(`T54-${TAG}-PAY`);
    before = paid(`T54-${TAG}-PAY`);
    allOk(await sendTwice(boss, saveBtn(f).first()), "Staff app, record a payment");
    once(before, paid(`T54-${TAG}-PAY`), "Staff app, record a payment sent three times");

    // A6. the answer is lost, the person taps again
    f = await payForm(`T54-${TAG}-LOST`);
    before = paid(`T54-${TAG}-LOST`);
    const lost = await loseAnswer(boss, f.locator("button.btn-primary").first());
    ok(lost.status === 200 && paid(`T54-${TAG}-LOST`) === before + 1, "Staff app, lost answer (set-up): the server saved the payment, the page did not hear of it");
    const again = boss.locator("main form").filter({ has: boss.locator('[name="amount"]') });
    // the person must still have the form, with what was typed, and a message; then the second tap must not save again
    const back = await again.locator("button.btn-primary:not(:disabled)").first().waitFor({ timeout: 8000 }).then(() => true, () => false);
    await boss.screenshot({ path: path.join(OUT, "t54_lost_answer_staff.png") });
    ok(back, "Staff app, lost answer: the form is still on the screen, ready for a second tap" + (back ? "" : ` (the page shows: ${JSON.stringify((await boss.locator("body").innerText()).slice(0, 80))})`));
    if (back) {
      ok(await again.locator('[name="reference"]').inputValue() === `T54-${TAG}-LOST`, "Staff app, lost answer: what was typed is still in the form");
      ok(await boss.locator('[data-toast="error"]:visible').count() > 0, "Staff app, lost answer: a message says the save did not get through");
      await tapSave(boss, again.locator("button.btn-primary").first());
      await boss.locator("main [data-open-payment]:visible").waitFor({ timeout: 20000 }).catch(() => { throw new Error("Staff app, lost answer: the second tap was not answered with \"saved\""); });
      once(before, paid(`T54-${TAG}-LOST`), "Staff app, answer lost and tapped again");
    }

    // ---------------- B. customer, order app ----------------
    const customer = await (await newContext(browser)).newPage();
    customer.on("pageerror", (e) => errors.push(`customer: ${e}`));
    await login(customer, "customer", "/portal");
    as(CUSTOMER_LOGIN, `update app.cart_items set deleted_at = now() where profile_id = '${CUSTOMER_LOGIN}' and customer_id = '${CUSTOMER}' and deleted_at is null`);
    await openExact(customer, "/portal");
    await customer.locator('[data-product-tile="ST-RIBEYE"]:visible').click();
    await tapSave(customer, customer.locator("[data-add-to-cart]:visible"), "/api/portal/cart");

    // B1. place the order
    await openExact(customer, "/portal/cart");
    await customer.locator("[data-place-order]:visible:not(:disabled)").waitFor({ timeout: 20000 });
    await customer.locator('label:has(input[name="method"]):visible').nth(2).click();
    await customer.locator('input[type="date"]:visible').fill(day);
    await customer.locator("[data-place-order]:visible:not(:disabled)").waitFor({ timeout: 20000 });
    before = orders();
    allOk(await sendTwice(customer, customer.locator("[data-place-order]:visible"), { path: "/api/portal/orders" }), "Order app, place the order");
    await customer.waitForURL((u) => /^\/portal\/orders\/[0-9a-f-]{36}$/.test(u.pathname), { timeout: 30000 }).catch(() => { throw new Error("Order app: the order was not placed"); });
    once(before, orders(), "Order app, place the order sent three times");

    // B2. payment proof (a photo)
    await openExact(customer, "/portal/account");
    const pay = customer.locator("#pay form");
    await pay.locator('[name="amount"]').fill("1");
    await pay.locator('[name="reference"]').fill(`T54-${TAG}-PROOF`);
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64");
    await pay.locator('input[type="file"]').setInputFiles({ name: "t54.png", mimeType: "image/png", buffer: png });
    const proofs = () => n(`select count(*) from app.payment_proofs where customer_id = '${CUSTOMER}' and reference = 'T54-${TAG}-PROOF'`);
    before = proofs();
    allOk(await sendTwice(customer, pay.locator("button.btn-primary"), { path: "/api/portal/proofs" }), "Order app, payment proof");
    once(before, proofs(), "Order app, payment proof sent three times");

    // B3. a new address
    const box = customer.locator("[data-new-address]:visible");
    const addresses = (label) => n(`select count(*) from app.customer_addresses where customer_id = '${CUSTOMER}' and label = '${label}'`);
    await box.locator("input.input").nth(0).fill(`T54${TAG}`);
    await box.locator("input.input").nth(1).fill("54 Same Save Street");
    before = addresses(`T54${TAG}`);
    allOk(await sendTwice(customer, box.locator("button.btn-primary"), { path: "/api/portal/addresses" }), "Order app, add an address");
    once(before, addresses(`T54${TAG}`), "Order app, add an address sent three times");

    // B4. the answer is lost, the person taps again
    await box.locator("input.input").nth(1).waitFor({ timeout: 20000 });
    await customer.locator("[data-new-address]:visible button.btn-primary:disabled").waitFor({ timeout: 20000 }).catch(() => {});   // the box was emptied after the save
    await box.locator("input.input").nth(0).fill(`L54${TAG}`);
    await box.locator("input.input").nth(1).fill("54 Lost Answer Street");
    before = addresses(`L54${TAG}`);
    const lostAddr = await loseAnswer(customer, box.locator("button.btn-primary"), { path: "/api/portal/addresses" });
    ok(lostAddr.status === 200 && addresses(`L54${TAG}`) === before + 1, "Order app, lost answer (set-up): the server saved the address, the page did not hear of it");
    await box.locator("button.btn-primary:not(:disabled)").waitFor({ timeout: 20000 }).catch(() => { throw new Error("Order app, lost answer: the address box did not come back for a second tap"); });
    ok(await box.locator("input.input").nth(0).inputValue() === `L54${TAG}`, "Order app, lost answer: what was typed is still in the box");
    await tapSave(customer, box.locator("button.btn-primary"), "/api/portal/addresses");
    once(before, addresses(`L54${TAG}`), "Order app, answer lost and tapped again");

    // B5. what a key stands for: the same key with the same content is one save and gets the first answer again;
    //     the same key with other content is another save (a key can never hide a different save).
    const post = (key, label) => customer.evaluate(async ([k, l]) => {
      const r = await fetch("/api/portal/addresses", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": k }, body: JSON.stringify({ label: l, address: "54 Key Street" }) });
      return { status: r.status, body: await r.json().catch(() => null) };
    }, [key, label]);
    const KEY = require("crypto").randomUUID();
    before = addresses(`K54${TAG}`);
    const first = await post(KEY, `K54${TAG}`);
    const second = await post(KEY, `K54${TAG}`);
    ok(first.status === 200 && second.status === 200 && Boolean(first.body?.data?.id) && first.body.data.id === second.body?.data?.id,
      `Order app, the same key and content again: the first answer is given again (address ${String(first.body?.data?.id).slice(0, 8)} / ${String(second.body?.data?.id).slice(0, 8)})`);
    once(before, addresses(`K54${TAG}`), "Order app, the same key and content sent twice");
    const beforeOther = addresses(`O54${TAG}`);
    const other = await post(KEY, `O54${TAG}`);
    ok(other.status === 200 && Boolean(other.body?.data?.id) && other.body.data.id !== first.body?.data?.id, "Order app, the same key with other content: answered as a save of its own, not with the first answer");
    once(beforeOther, addresses(`O54${TAG}`), "Order app, the same key with other content");
  } catch (e) {
    ok(false, `t54 stopped: ${e.message}`);
  } finally {
    db(`update app.customer_addresses set deleted_at = now() where customer_id = '${CUSTOMER}' and label in ('T54${TAG}', 'L54${TAG}', 'K54${TAG}', 'O54${TAG}') and deleted_at is null`);
    ok(errors.length === 0, errors.length ? `Page errors: ${errors.join(" | ")}` : "No page errors");
    await browser.close();
  }
  console.log(failures() ? `T54 SAME SAVE TWICE: ${failures()} FAILED` : "T54 SAME SAVE TWICE: ALL PASS");
  process.exit(failures() ? 1 : 0);
})();
