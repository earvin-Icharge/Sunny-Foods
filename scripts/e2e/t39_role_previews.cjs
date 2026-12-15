// Pictures of what each role sees (Earvin, 2026-12-15: "give me preview of what each role can see in there app").
// LOCAL TEST COPY ONLY, with supabase/sample/sample_data.sql loaded. Logs in with each TEST login, opens the
// role's own app on a computer (left menu shows every part the role can open) and on a phone, and saves the
// pictures plus the menu names to $SF_E2E_DIR/shots/roles/ (menu.json). Nothing is changed in the app.
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t39_role_previews.cjs
const fs = require("fs");
const path = require("path");
const { chromium, OUT, newContext, login, openExact, ok, failures } = require("./lib.cjs");

const DIR = path.join(OUT, "roles");
fs.mkdirSync(DIR, { recursive: true });
// role -> [app, pages to picture]; the first page is the one the role lands on
const ROLES = [
  ["owner", "/staff", ["/staff", "/staff/products"]],
  ["admin", "/staff", ["/staff", "/staff/products"]],
  ["office", "/staff", ["/staff", "/staff/products"]],
  ["warehouse", "/staff", ["/staff", "/staff/products"]],
  ["driver", "/staff", ["/staff", "/staff/deliveries"]],
  ["hr", "/staff", ["/staff/hr", "/staff/hr/payroll"]],
  ["agent", "/agent", ["/agent", "/agent/new-order"]],
  ["customer", "/portal", ["/portal", "/portal/orders"]],
];
let step = "";
let last = null; // the page open when the script stops: pictured, so the stop can be seen

(async () => {
  const browser = await chromium.launch();
  const menu = {};
  try {
    for (const [role, app, pages] of ROLES) {
      step = role;
      const ctx = await newContext(browser, { width: 1280, height: 860, deviceScaleFactor: 2 });
      const c = await ctx.newPage();
      last = c;
      await login(c, role, app);
      for (const [n, p] of pages.entries()) {
        await openExact(c, p);
        await c.locator("main h1:visible, main h2:visible, main img:visible, main input:visible").first().waitFor({ timeout: 20000 });
        if (n === 0) {
          // the left menu (computer) lists every part this role can open
          menu[role] = await c.locator("aside nav a:visible").evaluateAll((as) => as.map((a) => a.innerText.replace(/\s+/g, " ").trim()).filter(Boolean));
          ok(true, `${role}: ${p} opened, menu: ${menu[role].join(" | ") || "(no left menu)"}`);
        }
        await c.screenshot({ path: path.join(DIR, `${role}_${n}_computer.png`) });
      }
      // the same first page on a phone (the bottom bar and ☰ menu)
      const ph = await (await browser.newContext({ storageState: await ctx.storageState(), viewport: { width: 360, height: 780 }, deviceScaleFactor: 2 })).newPage();
      await openExact(ph, pages[0]);
      await ph.locator("main h1:visible, main h2:visible, main img:visible, main input:visible").first().waitFor({ timeout: 20000 });
      await ph.screenshot({ path: path.join(DIR, `${role}_phone.png`) });
      await ctx.close();
    }
    fs.writeFileSync(path.join(DIR, "menu.json"), JSON.stringify(menu, null, 2));
    ok(Object.keys(menu).length === ROLES.length, `Pictures for all ${ROLES.length} roles in ${DIR}`);
  } catch (e) {
    ok(false, `stopped at ${step}: ${e.message}`);
    if (last) await last.screenshot({ path: path.join(DIR, `stopped_${step}.png`) }).catch((x) => console.log(`no picture of the stop: ${x.message}`));
  } finally {
    await browser.close();
  }
  if (failures()) { console.log(`t39: ${failures()} failed`); process.exit(1); }
  console.log("t39: all passed");
})();
