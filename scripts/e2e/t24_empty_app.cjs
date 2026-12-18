// After the go-live clean-up: every staff screen must open with NO data (no orders, customers, stock) at 360 px.
// Usage: SF_E2E_DIR=... node scripts/e2e/t24_empty_app.cjs   (needs a staff test login: run it BEFORE remove_test_logins.sql)
const path = require("path");
const { chromium, BASE, OUT, newContext, login, openExact, fits360, ok, failures } = require("./lib.cjs");
const PAGES = ["", "/orders", "/orders/new", "/packing", "/deliveries", "/payments", "/customers", "/customers/new", "/customers/new-employee",
  "/products", "/products/new", "/products/categories", "/products/materials", "/products/raw", "/pricing", "/inventory", "/inventory/batches", "/inventory/movements",
  "/inventory/stock-in", "/inventory/pack", "/inventory/adjust", "/inventory/counts", "/vouchers", "/vouchers/new", "/agents", "/agents/new", "/agents/payouts", "/agents/rules",
  "/reports", "/signup-requests", "/delete-requests", "/trash", "/settings", "/settings/general", "/settings/users", "/settings/master-control",
  "/settings/data-requests", "/settings/changelog"];

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    const c = await newContext(browser); const p = await c.newPage();
    p.on("pageerror", (e) => errors.push(`${new URL(p.url()).pathname}: ${e.message}`));
    const bad = [];
    p.on("response", (r) => { if (r.status() >= 500 && r.url().startsWith(BASE)) bad.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    await login(p, "owner", "/staff");
    for (const pg of PAGES) {
      const before = errors.length + bad.length;
      try {
        await openExact(p, "/staff" + pg);
        const text = await p.locator("body").innerText();
        const fine = errors.length + bad.length === before && !/SAMPLE/.test(text) && !/Application error|Something went wrong/i.test(text) && (await fits360(p));
        ok(fine, `/staff${pg || ""} opens empty${/SAMPLE/.test(text) ? " (still shows SAMPLE)" : ""}`);
        if (["", "/orders", "/products", "/inventory", "/reports", "/customers"].includes(pg)) await p.screenshot({ path: path.join(OUT, `t24_empty${pg.replace(/\//g, "_") || "_home"}.png`), fullPage: true });
      } catch (e) { ok(false, `/staff${pg}: ${e.message.split("\n")[0]}`); }
    }
    ok(bad.length === 0, `no server errors ${bad.length ? JSON.stringify(bad) : ""}`);
    await c.close();
  } catch (e) { ok(false, e.message.split("\n")[0]); }
  ok(errors.length === 0, `no page errors ${errors.length ? JSON.stringify(errors) : ""}`);
  await browser.close();
  process.exit(failures() ? 1 : 0);
})();
