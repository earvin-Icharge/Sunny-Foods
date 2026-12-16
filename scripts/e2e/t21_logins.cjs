// Every TEST login gets in and lands inside its own area (360 px).
// Areas come from app.roles (employee = "Employee buyer" = portal), not from the role name (lesson L-020).
// Usage: SF_E2E_DIR=... node scripts/e2e/t21_logins.cjs
const { chromium, newContext, login, ok, failures } = require("./lib.cjs");
const ROLES = [["owner", "/staff"], ["boss", "/staff"], ["master", "/staff"], ["office", "/staff"], ["warehouse", "/staff"], ["driver", "/staff"],
  ["employee", "/portal"], ["customer", "/portal"], ["agent", "/agent"], ["broker", "/agent"]];
(async () => {
  const browser = await chromium.launch();
  for (const [role, area] of ROLES) {
    const c = await newContext(browser); const p = await c.newPage();
    try {
      await login(p, role, area);
      const at = new URL(p.url()).pathname;
      ok(at.startsWith(area) && !at.endsWith("/login") && !at.includes("not-allowed"), `${role} logs in and lands on ${at}`);
    } catch (e) { ok(false, `${role}: ${e.message}`); }
    await c.close();
  }
  await browser.close();
  process.exit(failures() ? 1 : 0);
})();
