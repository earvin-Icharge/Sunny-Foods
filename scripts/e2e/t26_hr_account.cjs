// The boss makes the "HR" account in Settings -> Users; a person given Master Control is not offered the HR or Owner role.
// LOCAL TEST COPY ONLY (scripts/e2e/local/start.sh). The temporary password on the screen is never read or printed.
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t26_hr_account.cjs
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium, BASE, OUT, newContext, login, openExact, clickSave, fits360, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t26_hr_account makes a login: run it on the local test copy only.");
const db = (sql) => execFileSync("psql", ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", "sf_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();
const EMAIL = "test+hr2@sunnyfoods.com.ph";
if (db(`select count(*) from app.profiles where email = '${EMAIL}'`) !== "0") throw new Error("The test HR account is already there. Start a fresh local copy first.");

(async () => {
  const browser = await chromium.launch();
  try {
    const boss = await (await newContext(browser)).newPage();
    await login(boss, "owner", "/staff");
    await openExact(boss, "/staff/settings/users");
    await boss.locator("main button.btn-primary").first().click();
    const form = boss.locator("main form", { has: boss.locator('select[name="role_key"]') });
    ok(await form.locator('select[name="role_key"] option[value="hr"]').count() === 1, "Boss: the role list offers HR");
    await form.locator('input[name="full_name"]').fill("HR");
    await form.locator('input[name="email"]').fill(EMAIL);
    await form.locator('select[name="role_key"]').selectOption("hr");
    ok(await fits360(boss), "Add staff form fits 360 px");
    await boss.screenshot({ path: path.join(OUT, "t26_add_hr_form.png"), fullPage: true });
    await clickSave(boss, form.locator("button.btn-primary"));
    await boss.locator("main div.font-mono").waitFor({ timeout: 20000 });   // the box with the temporary password (not read)
    const id = db(`select id from app.profiles where email = '${EMAIL}' and role_key = 'hr' and full_name = 'HR' and must_change_password`);
    ok(/^[0-9a-f-]{36}$/.test(id), "Boss: HR account saved (name HR, role HR, must change the password at first login)");
    ok(db(`select count(*) from auth.users where id = '${id}'`) === "1", "Boss: the login itself was made");
    const access = db(`select string_agg(m || '=' || app.perm_for('${id}', m), ',' order by m) from unnest(array['hr','orders','payments','reports','settings','customers','products','inventory']) m`);
    ok(access === "customers=0,hr=5,inventory=0,orders=0,payments=0,products=0,reports=0,settings=0", `the HR account opens the HR part only (${access})`);

    const admin = await (await newContext(browser)).newPage();
    await login(admin, "master", "/staff");
    await openExact(admin, "/staff/settings/users");
    await admin.locator("main button.btn-primary").first().click();
    const roles = await admin.locator('main select[name="role_key"] option').evaluateAll((o) => o.map((x) => x.value));
    ok(roles.length > 0 && !roles.includes("hr") && !roles.includes("owner"), `Master Control: is offered neither HR nor Owner (${roles.join(", ")})`);
    await openExact(admin, `/staff/settings/users/${id}`);
    const before = db(`select role_key from app.profiles where id = '${id}'`);
    const roleBox = admin.locator('main select[name="role_key"]').first();
    if (await roleBox.count()) {
      await roleBox.selectOption("office").catch(() => {});
      await clickSave(admin, admin.locator("main form", { has: roleBox }).locator("button.btn-primary").first()).catch(() => {});
    }
    ok(before === "hr" && db(`select role_key from app.profiles where id = '${id}'`) === "hr", "Master Control: cannot take the HR role away from the HR account");
  } catch (e) {
    console.log("STOPPED:", e.message);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
  console.log(failures() === 0 && !process.exitCode ? "\nT26 HR ACCOUNT: ALL PASS" : `\nT26 HR ACCOUNT: ${failures()} FAIL${process.exitCode ? " (stopped early)" : ""}`);
  if (failures()) process.exitCode = 1;
})();
