// Staff app = @sunnyfoods.com.ph emails only; agent sign-up takes any email (boss rule 2026-12-07, migration 0026). 360 px.
// Usage: SF_E2E_DIR=... node scripts/e2e/t22_staff_email.cjs
// Nothing is created: both refusals happen before a login is made. Read auth.users afterwards to confirm.
const path = require("path");
const { chromium, OUT, newContext, login, openExact, fits360, ok, failures } = require("./lib.cjs");
const DOMAIN = "@sunnyfoods.com.ph";
const OUTSIDE = "e2e-outsider-0026@gmail.com";

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    // 1) Staff sign-up screen: hint shown, outside email refused with the reason
    const c1 = await newContext(browser); const p = await c1.newPage(); p.on("pageerror", (e) => errors.push(e.message));
    await openExact(p, "/staff/signup");
    const emailLabel = p.locator("label", { has: p.locator('input[name="email"]') });
    ok((await emailLabel.innerText()).includes(DOMAIN), "staff sign-up shows the company-email hint under Email");
    await p.fill('input[name="full_name"]', "E2E Outsider");
    await p.fill('input[name="email"]', OUTSIDE);
    await p.fill('input[name="phone"]', "0917 555 0199");
    await p.fill('input[name="password"]', "Test-pass-0026");
    await p.check('input[name="consent"]');
    await p.locator("form button.btn-primary").click();
    const err = p.locator("form ul li");
    await err.first().waitFor({ timeout: 20000 });
    ok((await err.allInnerTexts()).join(" ").includes(DOMAIN), `refused with the reason: "${(await err.allInnerTexts()).join(" ")}"`);
    ok(await p.locator('input[name="email"]').count() === 1, "still on the sign-up form (no code step)");
    ok(await fits360(p), "staff sign-up fits 360 px");
    await p.screenshot({ path: path.join(OUT, "t22_staff_signup_refused.png"), fullPage: true });

    // 2) Agent sign-up screen: no company-email hint (any email allowed)
    await openExact(p, "/agent/signup");
    const agentEmail = p.locator("label", { has: p.locator('input[name="email"]') });
    ok(!(await agentEmail.innerText()).includes(DOMAIN), "agent sign-up has no company-email hint");
    await c1.close();

    // 3) Settings -> Users: hint shown, outside email refused before any login is made
    const c2 = await newContext(browser); const q = await c2.newPage(); q.on("pageerror", (e) => errors.push(e.message));
    await login(q, "owner", "/staff");
    await openExact(q, "/staff/settings/users");
    await q.locator("main button.btn-primary").first().click();
    const form = q.locator("main form", { has: q.locator('input[name="role_key"], select[name="role_key"]') });
    await form.waitFor();
    ok((await form.locator("label", { has: q.locator('input[name="email"]') }).innerText()).includes(DOMAIN), "Users form shows the company-email hint");
    await form.locator('input[name="full_name"]').fill("E2E Outsider");
    await form.locator('input[name="email"]').fill(OUTSIDE);
    ok(await fits360(q), "Users form fits 360 px");
    await form.locator("button.btn-primary").click();
    const toast = q.locator("div.fixed.inset-x-0", { hasText: DOMAIN });
    await toast.first().waitFor({ timeout: 20000 });
    ok(true, `Users form refused: "${(await toast.first().innerText()).trim()}"`);
    await q.screenshot({ path: path.join(OUT, "t22_users_refused.png"), fullPage: true });
    await c2.close();
  } catch (e) { ok(false, e.message.split("\n")[0]); }
  ok(errors.length === 0, `no page errors ${errors.length ? JSON.stringify(errors) : ""}`);
  await browser.close();
  process.exit(failures() ? 1 : 0);
})();
