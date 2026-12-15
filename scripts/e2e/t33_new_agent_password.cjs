// "New temporary password" for an agent login (Earvin, 2026-12-15: Johanna's copied password lost a character).
// The boss asks for it on the agent's page (app's own question box), the new password shows once on his screen in
// the easy-to-read form, and the agent must set a new password at the next login. The password is never printed
// or kept: the test only asks the page whether it has the right form, and hides it in the picture.
// LOCAL TEST COPY ONLY. Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t33_new_agent_password.cjs
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium, BASE, OUT, newContext, login, openExact, clickSave, fits360, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t33 changes a login: run it on the local test copy only.");
const db = (sql) => execFileSync("psql", ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", "sf_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();
const AGENT = db("select a.id from app.agents a join app.profiles p on p.id = a.profile_id where p.email like 'test+agent@%' and a.deleted_at is null");
const PROFILE = db("select id from app.profiles where email like 'test+agent@%'");
if (!AGENT || !PROFILE) throw new Error("The test agent login is missing on this copy.");
db(`update app.profiles set must_change_password = false where id = '${PROFILE}'`);
// same rule as src/lib/temp-password.ts (TEMP_PASSWORD_PATTERN); an old-style password fails it
const PATTERN = "^Sf-[a-hj-km-np-z2-9]{10}$";
ok(!new RegExp(PATTERN).test("Sf-a7Vt_enC"), "The form check refuses an old-style password (it can tell them apart)");
let step = "";

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    const p = await (await newContext(browser)).newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("dialog", (d) => { errors.push("browser's own box opened"); d.dismiss().catch(() => {}); });
    await login(p, "owner", "/staff");

    step = "1 cancel";
    await openExact(p, `/staff/agents/${AGENT}`);
    const btn = p.locator('main [data-confirm-button="new-password"]:visible');
    await btn.click();
    const box = p.locator("[data-confirm-box]:visible");
    await box.waitFor({ timeout: 10000 });
    await box.locator("[data-confirm-cancel]").click();
    await box.waitFor({ state: "hidden", timeout: 10000 });
    ok(db(`select must_change_password from app.profiles where id = '${PROFILE}'`) === "f", "Cancel changes nothing");

    step = "2 new password";
    await btn.click();
    await clickSave(p, box.locator("[data-confirm-ok]"));
    const shown = p.locator("main [data-new-password]:visible");
    await shown.waitFor({ timeout: 20000 });
    const goodForm = await shown.locator("[data-temp-password]").evaluate((el, re) => new RegExp(re).test(el.textContent.trim()), PATTERN);
    ok(goodForm, "New password shown once, in the easy-to-read form (Sf- and 10 letters/digits, no look-alikes)");
    await shown.locator("[data-temp-password]").evaluate((el) => { el.textContent = "(hidden in this picture)"; });
    ok(await fits360(p), "Agent page with the new password fits 360 px");
    await p.screenshot({ path: path.join(OUT, "t33_new_password.png"), fullPage: true });
    ok(db(`select must_change_password from app.profiles where id = '${PROFILE}'`) === "t", "The agent must set a new password at the next login");

    step = "3 agent logs in";
    const a = await (await newContext(browser)).newPage();
    await login(a, "agent", "/agent");
    ok(new URL(a.url()).pathname === "/agent/reset-password", `The agent is sent to "set a new password" (got ${new URL(a.url()).pathname})`);
    await a.goto(`${BASE}/agent/customers`);
    ok(new URL(a.url()).pathname === "/agent/reset-password", "Typing another address still goes to \"set a new password\"");
  } catch (e) {
    ok(false, `t33 stopped at step ${step || "?"}: ${e.message.split("\n")[0]}`);
  } finally {
    db(`update app.profiles set must_change_password = false where id = '${PROFILE}'`);   // leave the test login usable
    ok(errors.length === 0, `No page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
    await browser.close();
    console.log(failures() ? `${failures()} FAILED` : "ALL PASS");
    process.exit(failures() ? 1 : 0);
  }
})();
