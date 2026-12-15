// Staff app: one listed outside address may get a staff account; another address of the same domain may not
// (migration 0027, 2026-12-15). 360 px.
// Usage: SF_E2E_DIR=... node scripts/e2e/t23_staff_listed_email.cjs <listed test address> <unlisted test address>
// Before: put <listed> in app.staff_email_exceptions (lower case). Both must be test+ addresses on a domain that
// is not the company's. After: remove the test profile, its login and the list row (this test CREATES one login).
// The one-time password is read from the screen only to log in; it is never printed or saved.
const path = require("path");
const { chromium, BASE, OUT, newContext, login, openExact, fits360, ok, failures } = require("./lib.cjs");
const [LISTED, UNLISTED] = process.argv.slice(2);
if (![LISTED, UNLISTED].every((e) => /^test\+[^@\s]+@[^@\s]+$/.test(e || "")) || /@sunnyfoods\.com\.ph$/.test(LISTED + UNLISTED)) {
  console.error("Give two outside test+ addresses: <listed> <unlisted>"); process.exit(2);
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    const c = await newContext(browser); const q = await c.newPage(); q.on("pageerror", (e) => errors.push(e.message));
    await login(q, "owner", "/staff");
    const openForm = async () => {
      await openExact(q, "/staff/settings/users");
      await q.locator("main button.btn-primary").first().click();
      const form = q.locator("main form", { has: q.locator('select[name="role_key"]') });
      await form.waitFor();
      return form;
    };

    // 1) another address of the same outside domain: refused, no login made
    let form = await openForm();
    await form.locator('input[name="full_name"]').fill("E2E Unlisted (TEST)");
    await form.locator('input[name="email"]').fill(UNLISTED);
    await form.locator('select[name="role_key"]').selectOption("owner");
    await form.locator("button.btn-primary").click();
    const toast = q.locator("div.fixed.inset-x-0", { hasText: "@sunnyfoods.com.ph" });
    await toast.first().waitFor({ timeout: 20000 });
    ok(true, `unlisted outside address refused: "${(await toast.first().innerText()).trim()}"`);

    // 2) the listed address as Owner: account made, one-time password shown once
    form = await openForm();
    await form.locator('input[name="full_name"]').fill("E2E Listed Boss (TEST)");
    await form.locator('input[name="email"]').fill(LISTED);
    await form.locator('select[name="role_key"]').selectOption("owner");
    await form.locator("button.btn-primary").click();
    const box = q.locator("main div.card div.font-mono");
    await box.waitFor({ timeout: 30000 });
    const lines = (await box.innerText()).split("\n").map((x) => x.trim()).filter(Boolean);
    ok(lines[0] === LISTED && lines.length === 2 && lines[1].length >= 8, "listed address: account created, one-time password shown on screen");
    ok(await fits360(q), "account-created card fits 360 px");
    await box.evaluate((el) => { el.textContent = el.textContent.split("\n")[0] + " / (password hidden for the screenshot)"; });
    await q.screenshot({ path: path.join(OUT, "t23_listed_created.png"), fullPage: true });
    await c.close();

    // 3) the new boss logs in with that password: let in, and sent to "set your own password" first
    const c2 = await newContext(browser); const p = await c2.newPage(); p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(`${BASE}/staff/login`);
    await p.fill('input[type="email"]', LISTED);
    await p.fill('input[type="password"]', lines[1]);
    await Promise.all([
      p.waitForURL((u) => !u.pathname.endsWith("/login"), { timeout: 30000 }),
      p.locator("main form button.btn-primary").first().click(),
    ]);
    const at = new URL(p.url()).pathname;
    ok(at.startsWith("/staff"), `new boss is let into the staff app (landed on ${at})`);
    ok(await p.locator('input[type="password"]').count() >= 1, "asked to set a new password before anything else");
    ok(await fits360(p), "first-login page fits 360 px");
    await p.screenshot({ path: path.join(OUT, "t23_listed_first_login.png"), fullPage: true });
    await c2.close();
  } catch (e) { ok(false, e.message.split("\n")[0]); }
  ok(errors.length === 0, `no page errors ${errors.length ? JSON.stringify(errors) : ""}`);
  await browser.close();
  process.exit(failures() ? 1 : 0);
})();
