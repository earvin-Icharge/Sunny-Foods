// "New temporary password" for a staff login (Earvin, 2026-12-18: warehouse logins use a made-up
// @sunnyfoods.com.ph address, which gets no reset email). Same as the agent page's button (t33):
// the Owner asks for it on the person's page in Settings > Users & teams (app's own question box), the new password
// shows once on his screen in the easy-to-read form, and the person must set a new password at the next login.
// Only the Owner sees it, and never on his own login or another Owner's. The password is never printed or kept: the
// test only asks the page whether it has the right form, and hides it in the picture.
// LOCAL TEST COPY ONLY. Run it with scripts/e2e/run-all.sh.
const path = require("path");
const { chromium, BASE, OUT, newContext, login, openExact, clickSave, fits360, localDb, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t59 changes a login: run it on the local test copy only.");
const { sql } = localDb();
const WH = sql("select id from app.profiles where email = 'test+warehouse@sunnyfoods.com.ph'");
const OWNER = sql("select id from app.profiles where email = 'test+owner@sunnyfoods.com.ph'");
if (!WH || !OWNER) throw new Error("The test warehouse or owner login is missing on this copy.");
// same rule as src/lib/temp-password.ts (TEMP_PASSWORD_PATTERN); an old-style password fails it
const PATTERN = "^Sf-[a-hj-km-np-z2-9]{10}$";
ok(!new RegExp(PATTERN).test("Sf-a7Vt_enC"), "The form check refuses an old-style password (it can tell them apart)");
const mustChange = () => sql(`select must_change_password from app.profiles where id = '${WH}'`);
let step = "";

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    sql(`update app.profiles set must_change_password = false where id = '${WH}'`);
    const p = await (await newContext(browser)).newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("dialog", (d) => { errors.push("browser's own box opened"); d.dismiss().catch(() => {}); });
    await login(p, "owner", "/staff");

    step = "1 cancel";
    await openExact(p, `/staff/settings/users/${WH}`);
    const btn = p.locator('main [data-confirm-button="new-password"]:visible');
    await btn.waitFor({ timeout: 15000 });
    ok(await btn.count() === 1, "Owner sees New temporary password on a staff login's page");
    await btn.click();
    const box = p.locator("[data-confirm-box]:visible");
    await box.waitFor({ timeout: 10000 });
    await box.locator("[data-confirm-cancel]").click();
    await box.waitFor({ state: "hidden", timeout: 10000 });
    ok(mustChange() === "f", "Cancel changes nothing");

    step = "2 new password";
    await btn.click();
    await clickSave(p, box.locator("[data-confirm-ok]"));
    const shown = p.locator("main [data-new-password]:visible");
    await shown.waitFor({ timeout: 20000 });
    const goodForm = await shown.locator("[data-temp-password]").evaluate((el, re) => new RegExp(re).test(el.textContent.trim()), PATTERN);
    ok(goodForm, "New password shown once, in the easy-to-read form (Sf- and 10 letters/digits, no look-alikes)");
    ok((await shown.textContent()).includes("test+warehouse@sunnyfoods.com.ph"), "The box shows the login's address (the username)");
    await shown.locator("[data-temp-password]").evaluate((el) => { el.textContent = "(hidden in this picture)"; });
    ok(await fits360(p), "User page with the new password fits 360 px");
    await p.screenshot({ path: path.join(OUT, "t59_new_staff_password.png"), fullPage: true });
    ok(mustChange() === "t", "The person must set a new password at the next login");

    step = "3 not on own or an Owner's login";
    await openExact(p, `/staff/settings/users/${OWNER}`);
    await p.locator('main [data-confirm-button="deactivate"]:visible, main h1:visible').first().waitFor({ timeout: 15000 });
    ok(await p.locator('main [data-confirm-button="new-password"]').count() === 0, "No New temporary password on the Owner's own login");

    step = "4 warehouse logs in";
    const w = await (await newContext(browser)).newPage();
    await login(w, "warehouse", "/staff");
    ok(new URL(w.url()).pathname === "/staff/reset-password", `The warehouse person is sent to "set a new password" (got ${new URL(w.url()).pathname})`);
    await w.goto(`${BASE}/staff/packing`);
    ok(new URL(w.url()).pathname === "/staff/reset-password", "Typing another address still goes to \"set a new password\"");
    sql(`update app.profiles set must_change_password = false where id = '${WH}'`);

    step = "5 not for Master Control";
    const m = await (await newContext(browser)).newPage();
    m.on("pageerror", (e) => errors.push(e.message));
    await login(m, "master", "/staff");
    await m.goto(`${BASE}/staff/settings/users/${WH}`);
    await m.locator("main:visible").first().waitFor({ timeout: 20000 });
    const onPage = new URL(m.url()).pathname === `/staff/settings/users/${WH}`;
    if (onPage) await m.locator("main h1:visible").first().waitFor({ timeout: 15000 });
    ok(await m.locator('main [data-confirm-button="new-password"]').count() === 0,
      `Master Control (not the Owner) gets no New temporary password (${onPage ? "page opens without it" : "page does not open"})`);
  } catch (e) {
    ok(false, `t59 stopped at step ${step || "?"}: ${e.message.split("\n")[0]}`);
  } finally {
    sql(`update app.profiles set must_change_password = false where id = '${WH}'`);   // leave the test login usable
    ok(errors.length === 0, `No page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
    await browser.close();
    console.log(failures() ? `${failures()} FAILED` : "ALL PASS");
    process.exit(failures() ? 1 : 0);
  }
})();
