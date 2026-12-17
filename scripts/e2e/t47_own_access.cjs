// v0.9.9 (Earvin, 2026-12-17): "Yes, stop own-access changes."
// Before: a person given Master Control (not the Owner) could change the levels and hidden-field switches of the
// access they hold themselves (an Office person could raise every Office level), and so raise their own access.
// Now: that column is shown, not changed, with a note; the database refuses the change too. Other access still saves.
// The Owner is not limited (the same checks are run as the boss, to prove they are real).
// The test puts every level, switch and language back as it was at the end, so it can run again.
// LOCAL TEST COPY ONLY (scripts/e2e/local/start.sh).
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t47_own_access.cjs
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium, BASE, OUT, newContext, login, loginInLanguage, openExact, fits360, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t47 changes access levels: run it on the local test copy only.");
const PSQL = ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", "sf_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c"];
const db = (sql) => execFileSync("psql", [...PSQL, sql], { encoding: "utf8" }).trim();

const MASTER = "00000000-0000-0000-0000-0000000000a2";   // TEST login "master": Office + Master Control
const OFFICE = "00000000-0000-0000-0000-0000000000a3";   // TEST login "office"
const OWN_MESSAGE = "You cannot change your own access. Only the Owner can.";
const level = (role, mod) => db(`select level || ':' || scope from app.role_permissions where role_key = '${role}' and module = '${mod}' and deleted_at is null`);
const fieldValue = (role, f) => db(`select value from app.field_visibility where role_key = '${role}' and field = '${f}' and deleted_at is null`);
const language = () => db(`select language from app.profiles where id = '${MASTER}'`);

if (db(`select role_key || '|' || app.perm_for(id, 'settings') from app.profiles where id = '${MASTER}'`) !== "office|5")
  throw new Error("The TEST login \"master\" is not an Office person with Master Control on this local copy. Start a fresh local copy first.");
const before = { officeReports: level("office", "reports"), warehouseOrders: level("warehouse", "orders"),
  warehouseTotals: fieldValue("warehouse", "sales_totals"), language: language() };
if (!before.officeReports || !before.warehouseOrders || !before.warehouseTotals) throw new Error(`An access row this test uses is missing (${JSON.stringify(before)}).`);
const restore = () => {
  const [ol, os] = before.officeReports.split(":"); const [wl, ws] = before.warehouseOrders.split(":");
  db(`update app.role_permissions set level = ${Number(ol)}, scope = '${os}' where role_key = 'office' and module = 'reports'`);
  db(`update app.role_permissions set level = ${Number(wl)}, scope = '${ws}' where role_key = 'warehouse' and module = 'orders'`);
  db(`update app.field_visibility set value = '${before.warehouseTotals}' where role_key = 'warehouse' and field = 'sales_totals'`);
  db(`update app.profiles set language = '${before.language}' where id = '${MASTER}'`);
};
/** Wait until the database shows the result of a save. */
async function until(read, want, what) {
  let got = "";
  for (let i = 0; i < 40; i++) { got = read(); if (got === want) break; await new Promise((r) => setTimeout(r, 250)); }
  ok(got === want, `${what}${got === want ? "" : ` (database shows: ${got})`}`);
}
/** Tries a change straight in the database as the Master Control person (not through a screen) and undoes it.
 *  Answers the database's refusal, or "" when the change was let through. */
function triedAsMaster(sql) {
  try {
    execFileSync("psql", [...PSQL, `begin; set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${MASTER}"}', true); ${sql}; rollback;`],
      { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    return "";
  } catch (e) { return String(e.stderr || e.message); }
}
const count = (page, sel) => page.locator(sel).count();

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    // ---------------- A. Access levels: the own column is shown, not changed ----------------
    const master = await (await newContext(browser)).newPage();
    master.on("pageerror", (e) => errors.push(`master: ${e}`));
    await login(master, "master", "/staff");
    await openExact(master, "/staff/settings/master-control");
    await master.locator('select[data-level^="warehouse:"]:visible').first().waitFor({ timeout: 20000 });
    const modules = await count(master, 'select[data-level^="warehouse:"]');
    ok(modules > 5, `Access levels: the Warehouse column has a choice box for each of the ${modules} modules`);
    ok(await count(master, 'td[data-own-access]:visible') === modules, `Access levels: the person's own column (Office) shows ${modules} levels as text`);
    ok(await count(master, 'select[data-level^="office:"]') === 0, "Access levels: the own column has no choice box");
    const note = master.locator("[data-own-access-note]:visible");
    ok(await note.count() === 1 && (await note.innerText()).length > 30, "Access levels: a note says the own access cannot be changed here");
    ok(await fits360(master), "Access levels fits 360 px");
    await master.locator("td[data-own-access]:visible").first().scrollIntoViewIfNeeded();
    await note.scrollIntoViewIfNeeded();
    await master.screenshot({ path: path.join(OUT, "t47_levels_master.png"), fullPage: false });

    // another access than their own still saves
    const wLevel = before.warehouseOrders.startsWith("2:") ? "3" : "2";
    await master.locator('select[data-level="warehouse:orders"]').selectOption(wLevel);
    await until(() => level("warehouse", "orders").split(":")[0], wLevel, "Master Control person: a Warehouse level is saved");

    // straight in the database, not through the screen: refused for the own access, let through for another
    const own = triedAsMaster("update app.role_permissions set level = 5 where role_key = 'office' and module = 'reports'");
    ok(own.includes(OWN_MESSAGE), `Database: raising an Office level as the Office person is refused${own.includes(OWN_MESSAGE) ? "" : ` (answer: ${own || "not refused"})`}`);
    const ownField = triedAsMaster("update app.field_visibility set value = 'on' where role_key = 'office' and field = 'cost'");
    ok(ownField.includes(OWN_MESSAGE), `Database: an Office hidden-field switch as the Office person is refused${ownField.includes(OWN_MESSAGE) ? "" : ` (answer: ${ownField || "not refused"})`}`);
    const other = triedAsMaster("update app.role_permissions set level = 3 where role_key = 'warehouse' and module = 'orders'");
    ok(other === "", `Database: the same change to the Warehouse access is let through (the check above is real)${other ? ` (answer: ${other})` : ""}`);
    ok(level("office", "reports") === before.officeReports, "The Office level is as it was");

    // ---------------- B. Hidden fields: the same ----------------
    await openExact(master, "/staff/settings/master-control?tab=fields");
    await master.locator('button[data-field-switch^="warehouse:"]:visible').first().waitFor({ timeout: 20000 });
    const fieldRows = await count(master, 'button[data-field-switch^="warehouse:"]');
    ok(await count(master, 'td[data-own-access]:visible') === fieldRows, `Hidden fields: the own column (Office) shows ${fieldRows} values as text`);
    ok(await count(master, 'button[data-field-switch^="office:"]') === 0, "Hidden fields: the own column has no switch");
    ok(await count(master, "[data-own-access-note]:visible") === 1, "Hidden fields: the note is shown");
    ok(await fits360(master), "Hidden fields fits 360 px");
    await master.screenshot({ path: path.join(OUT, "t47_fields_master.png"), fullPage: false });
    const wTotals = before.warehouseTotals === "on" ? "off" : "on";
    await master.locator('button[data-field-switch="warehouse:sales_totals"]').click();
    await until(() => fieldValue("warehouse", "sales_totals"), wTotals, "Master Control person: a Warehouse hidden-field switch is saved");

    // ---------------- C. Settings > Users: own page has a note, no boxes; another person's page has the boxes ----------------
    await openExact(master, `/staff/settings/users/${MASTER}`);
    await master.locator("[data-own-access-note]:visible").waitFor({ timeout: 20000 });
    ok(await count(master, "[data-overrides-editor]") === 0, "Own page in Users: the personal access boxes are not shown, a note is");
    ok(await fits360(master), "Own page in Users fits 360 px");
    await master.locator("[data-own-access-note]:visible").scrollIntoViewIfNeeded();
    await master.screenshot({ path: path.join(OUT, "t47_own_page.png"), fullPage: false });
    await openExact(master, `/staff/settings/users/${OFFICE}`);
    await master.locator("[data-overrides-editor]:visible").waitFor({ timeout: 20000 });
    ok(await count(master, "[data-own-access-note]") === 0, "Another person's page in Users: the personal access boxes are shown, no note");

    // ---------------- D. the boss is not limited (the same checks, to prove they are real) ----------------
    const boss = await (await newContext(browser)).newPage();
    boss.on("pageerror", (e) => errors.push(`boss: ${e}`));
    await login(boss, "owner", "/staff");
    await openExact(boss, "/staff/settings/master-control");
    await boss.locator('select[data-level^="office:"]:visible').first().waitFor({ timeout: 20000 });
    ok(await count(boss, 'select[data-level^="office:"]') === modules && await count(boss, "td[data-own-access]") === 0
      && await count(boss, "[data-own-access-note]") === 0, "Boss: every Office level has a choice box, no note");
    const oLevel = before.officeReports.startsWith("1:") ? "2" : "1";
    await boss.locator('select[data-level="office:reports"]').selectOption(oLevel);
    await until(() => level("office", "reports").split(":")[0], oLevel, "Boss: an Office level is saved");
    await openExact(boss, "/staff/settings/master-control?tab=fields");
    await boss.locator('button[data-field-switch^="office:"]:visible').first().waitFor({ timeout: 20000 });
    ok(await count(boss, 'button[data-field-switch^="office:"]') === fieldRows && await count(boss, "td[data-own-access]") === 0, "Boss: every Office hidden field has a switch");

    // ---------------- E. Change history: no Undo for changes to the own access ----------------
    await openExact(master, "/staff/settings/master-control?tab=history");
    const ownRows = master.locator('li[data-history-row="role_permissions:office"][data-own-row]:visible');
    await ownRows.first().waitFor({ timeout: 20000 });
    ok(await ownRows.locator('[data-confirm-button="rollback"]').count() === 0, "History (Master Control person): the boss's change to the Office access has no Undo button");
    ok(await count(master, 'li[data-history-row="role_permissions:warehouse"]:not([data-own-row]) [data-confirm-button="rollback"]') > 0,
      "History (Master Control person): a change to the Warehouse access has the Undo button");
    ok(await fits360(master), "History fits 360 px");
    await openExact(boss, "/staff/settings/master-control?tab=history");
    const bossRow = boss.locator('li[data-history-row="role_permissions:office"]:visible');
    await bossRow.first().waitFor({ timeout: 20000 });
    ok(await count(boss, "li[data-own-row]") === 0 && await bossRow.first().locator('[data-confirm-button="rollback"]').count() === 1,
      "History (boss): the same change has the Undo button");

    // ---------------- F. the note in Chinese ----------------
    const setLang = (role, lang) => db(`update app.profiles set language = '${lang}' where email like 'test+${role}@%'`);
    const zh = await loginInLanguage(browser, "master", "/staff", "zh-Hans", setLang);
    zh.on("pageerror", (e) => errors.push(`master (Chinese): ${e}`));
    await openExact(zh, "/staff/settings/master-control");
    const zhNote = zh.locator("[data-own-access-note]:visible");
    await zhNote.waitFor({ timeout: 20000 });
    const text = await zhNote.innerText();
    ok(/[\u4e00-\u9fff]/.test(text) && !/[A-Za-z]{3,}/.test(text), `The note is in Chinese ("${text}")`);
    await zhNote.scrollIntoViewIfNeeded();
    await zh.screenshot({ path: path.join(OUT, "t47_note_zh.png"), fullPage: false });
  } catch (e) {
    ok(false, `t47 stopped: ${e.message}`);
  } finally {
    restore();
    ok(level("office", "reports") === before.officeReports && level("warehouse", "orders") === before.warehouseOrders
      && fieldValue("warehouse", "sales_totals") === before.warehouseTotals && language() === before.language, "Every level, switch and language is put back as it was");
    ok(errors.length === 0, `No page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
    await browser.close();
    console.log(failures() ? `${failures()} FAILED` : "ALL PASS");
    process.exit(failures() ? 1 : 0);
  }
})();
