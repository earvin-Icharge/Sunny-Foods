// v0.8.0 click-through of the staff forms that moved to onSubmit={submit(...)} (gap G12; lessons X-007, L-037):
// each form saves once (row read back from the database) and, where a refusal is easy to make, is refused once and
// must keep what was typed. LOCAL TEST COPY ONLY (scripts/e2e/local/start.sh); run after t30 (it pays t30's order).
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t31_staff_forms.cjs
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium, BASE, OUT, newContext, login, openExact, clickSave, fits360, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t31 writes records: run it on the local test copy only.");
const db = (sql) => execFileSync("psql", ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", "sf_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();
if (db("select count(*) from app.customers where name like 'TEST T31 %'") !== "0") throw new Error("This local copy already has t31 rows. Start a fresh local copy first.");
const ORDER = db("select o.id from app.orders o join app.customers c on c.id = o.customer_id where c.name = 'TEST Agent New Resto' limit 1");
if (!ORDER) throw new Error("Run t30 first on this copy (t31 records a payment for its order).");

const redMsg = (p) => p.locator("div.fixed.inset-x-0 div.bg-st-problem:visible").first();
/** The form on the page whose box `field` is empty (the "add new" form, not an edit form of an existing row). */
async function emptyForm(page, field) {
  // several pages keep the "add new" form folded under "+ Add …" (the first fold): open it like a person would
  const fold = page.locator("main details.mb-4").first();
  if (await fold.count()) { await fold.locator("summary").click(); await fold.locator(`form [name="${field}"]`).waitFor({ timeout: 20000 }); }
  await page.locator(`main form [name="${field}"]`).first().waitFor({ state: "attached", timeout: 20000 });
  const i = await page.locator("main form").evaluateAll((fs, f) => fs.findIndex((x) => x.querySelector(`[name="${f}"]`) && !x.querySelector(`[name="${f}"]`).value), field);
  if (i < 0) throw new Error(`No empty form with "${field}" on ${new URL(page.url()).pathname}`);
  return page.locator("main form").nth(i);
}
const saveBtn = (form) => form.locator("button.btn-primary").last();
/** What the screen says right now (red or green message), for the log when a check fails. */
const screenSays = (p) => p.locator("div.fixed.inset-x-0 div:visible").allInnerTexts().then((t) => t.join(" | ").slice(0, 200)).catch(() => "");
let step = "";

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    const p = await (await newContext(browser)).newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    await login(p, "owner", "/staff");

    // 1. Add customer: refused (customer code already used), typed text kept; then saved
    await openExact(p, "/staff/customers/new");
    let f = await emptyForm(p, "name");
    const usedCode = "T31-CODE";
    db(`insert into app.customers (name, code, status) values ('TEST T31 Holder', '${usedCode}', 'approved')`);
    await f.locator('[name="name"]').fill("TEST T31 Customer");
    await f.locator('[name="code"]').fill(usedCode);
    await f.locator('[name="contact_person"]').fill("Carla");
    await clickSave(p, saveBtn(f));
    await redMsg(p).waitFor({ timeout: 20000 });
    ok(await f.locator('[name="name"]').inputValue() === "TEST T31 Customer" && await f.locator('[name="contact_person"]').inputValue() === "Carla",
      "Add customer refused (code used): name and contact person still typed");
    await f.locator('[name="code"]').fill("T31-NEW");
    await Promise.all([p.waitForURL((u) => /^\/staff\/customers\/[0-9a-f-]{36}$/.test(u.pathname), { timeout: 20000 }), saveBtn(f).click()]);
    ok(db("select status || '|' || contact_person from app.customers where code = 'T31-NEW'") === "approved|Carla", "Add customer saved (approved, contact person)");

    // 2. Category
    await openExact(p, "/staff/products/categories");
    f = await emptyForm(p, "name");
    await f.locator('[name="name"]').fill("TEST T31 Category");
    await clickSave(p, saveBtn(f));
    ok(db("select count(*) from app.categories where name = 'TEST T31 Category'") === "1", "Category saved");

    // 3. Material: refused (code already used), typed text kept; then saved
    await openExact(p, "/staff/products/materials");
    f = await emptyForm(p, "code");
    db("insert into app.packaging_materials (code, name, unit) values ('T31-MAT', 'TEST T31 Holder material', 'pc')");
    await f.locator('[name="code"]').fill("T31-MAT");
    await f.locator('[name="name"]').fill("TEST T31 Box");
    await clickSave(p, saveBtn(f));
    await redMsg(p).waitFor({ timeout: 20000 });
    ok(await f.locator('[name="name"]').inputValue() === "TEST T31 Box", "Material refused (code used): name still typed");
    await f.locator('[name="code"]').fill("T31-MAT2");
    await clickSave(p, saveBtn(f));
    ok(db("select count(*) from app.packaging_materials where code = 'T31-MAT2' and name = 'TEST T31 Box'") === "1", "Material saved");

    // 4. Price tier
    await openExact(p, "/staff/pricing");
    f = await emptyForm(p, "name");
    await f.locator('[name="name"]').fill("TEST T31 Tier");
    const pct = f.locator('[name="percent_off"]');
    if (await pct.count()) await pct.fill("5");
    await clickSave(p, saveBtn(f));
    ok(db("select count(*) from app.price_tiers where name = 'TEST T31 Tier'") === "1", "Price tier saved");

    // 5. Voucher
    await openExact(p, "/staff/vouchers/new");
    f = await emptyForm(p, "name");
    await f.locator('[name="name"]').fill("TEST T31 Voucher");
    const code = f.locator('[name="code"]');
    if (await code.isEnabled()) await code.fill("T31VOUCH");
    await f.locator('[name="value"]').first().fill("10");
    await Promise.all([p.waitForURL((u) => u.pathname !== "/staff/vouchers/new", { timeout: 20000 }), saveBtn(f).click()]).catch(() => {});
    ok(db("select count(*) from app.vouchers where name = 'TEST T31 Voucher'") === "1", "Voucher saved");

    // 6. Settings > General: change the pickup fee, save, read back, put back
    await openExact(p, "/staff/settings/general");
    f = p.locator("main form").filter({ has: p.locator('[name="fee_pickup"]') });
    const oldFee = await f.locator('[name="fee_pickup"]').inputValue();
    await f.locator('[name="fee_pickup"]').fill("31");
    await clickSave(p, saveBtn(f));
    const fee = db("select value ->> 'pickup' from app.app_settings where key = 'delivery_fees'");
    ok(Number(fee) === 31, `General settings saved (pickup fee 31)${Number(fee) === 31 ? "" : `: database has ${fee}; screen says "${await screenSays(p)}"`}`);
    await f.locator('[name="fee_pickup"]').fill(oldFee || "0");
    await clickSave(p, saveBtn(f));

    // 7. Stock in (packaging: packs of meat and sauce are made in Pack meat since 0.13.0, see t56)
    await openExact(p, "/staff/inventory/stock-in");
    f = p.locator("main form").filter({ has: p.locator('[name="qty"]') });
    await f.locator('[data-stock-kind="material"]:visible').click();
    const item = f.locator('[name="item_id"]');
    const label = db("select id from app.packaging_materials where code = 'LBL' and deleted_at is null");
    await item.locator(`option[value="${label}"]`).waitFor({ state: "attached", timeout: 20000 });
    await item.selectOption(label);
    await f.locator('[name="batch_no"]').fill("T31-BATCH");
    await f.locator('[name="qty"]').fill("3");
    await clickSave(p, saveBtn(f));
    ok(db(`select count(*) from app.batches where batch_no = 'T31-BATCH' and material_id = '${label}' and received_qty = 3`) === "1", "Stock in saved (3 labels)");

    // 8. Record a payment on t30's order
    await openExact(p, `/staff/orders/${ORDER}`);
    await p.locator("main [data-open-payment]:visible").click(); // the form opens from its button (compact)
    f = p.locator("main form").filter({ has: p.locator('[name="amount"]') });
    await f.locator('[name="amount"]').fill("100");
    await f.locator('[name="reference"]').fill("T31-PAY");
    await clickSave(p, saveBtn(f));
    ok(db(`select count(*) from app.payments where order_id = '${ORDER}' and reference = 'T31-PAY' and amount = 100`) === "1", "Payment recorded on the order");

    step = "9 add staff";
    // 9. Add staff account: refused (outside email), typed text kept; then saved
    await openExact(p, "/staff/settings/users");
    await p.locator("main [data-open-add-staff]:visible").click(); // the form opens from its button
    f = await emptyForm(p, "full_name");
    await f.locator('[name="full_name"]').fill("TEST T31 Staff");
    await f.locator('[name="email"]').fill("test+t31@example.com");
    await clickSave(p, saveBtn(f));
    await redMsg(p).waitFor({ timeout: 20000 });
    ok(await f.locator('[name="full_name"]').inputValue() === "TEST T31 Staff" && db("select count(*) from app.profiles where full_name = 'TEST T31 Staff'") === "0",
      "Add staff refused (not a company email): name still typed, nothing saved");
    await f.locator('[name="email"]').fill("test+t31@sunnyfoods.com.ph");
    await clickSave(p, saveBtn(f));
    await p.locator("main div.font-mono").first().waitFor({ timeout: 20000 });   // the one-time password box (never read)
    await p.locator("main div.font-mono").first().evaluate((el) => { el.textContent = "(hidden in this picture)"; });
    ok(db("select role_key || '|' || must_change_password from app.profiles where email = 'test+t31@sunnyfoods.com.ph'") === "office|true", "Staff account saved (office, must set a new password)");
    ok(await fits360(p), "Staff accounts page fits 360 px");
    await p.screenshot({ path: path.join(OUT, "t31_staff_created.png"), fullPage: true });
  } catch (e) {
    ok(false, `t31 stopped at step ${step || "?"}: ${e.message.split("\n")[0]}`);
    try { const [pg] = browser.contexts()[0].pages(); console.log(`  page ${new URL(pg.url()).pathname}; screen says "${await screenSays(pg)}"`);
      await pg.screenshot({ path: path.join(OUT, "t31_stopped.png"), fullPage: true }); } catch (e2) { console.log(`  (no picture: ${e2.message.split("\n")[0]})`); }
  } finally {
    ok(errors.length === 0, `No page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
    await browser.close();
    console.log(failures() ? `${failures()} FAILED` : "ALL PASS");
    process.exit(failures() ? 1 : 0);
  }
})();
