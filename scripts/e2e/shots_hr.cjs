// Pictures of the HR pages at computer width (1280 px) and phone width (360 px), logged in as the boss.
// Only takes pictures; changes nothing. Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/shots_hr.cjs [tag]
const path = require("path");
const { chromium, OUT, newContext, login, openExact } = require("./lib.cjs");
const tag = process.argv[2] || "now";
const PAGES = ["/staff/hr", "/staff/hr/pay"];
(async () => {
  const browser = await chromium.launch();
  try {
    for (const width of [1280, 360]) {
      const p = await (await newContext(browser, { width, height: 860 })).newPage();
      await login(p, "owner", "/staff");
      for (const addr of PAGES) {
        await openExact(p, addr);
        await p.locator("main h1:visible").first().waitFor();
        const file = path.join(OUT, `hr_${tag}_${width}_${addr.split("/").pop()}.png`);
        await p.screenshot({ path: file, fullPage: width === 360 });
        console.log("picture", file);
      }
    }
  } finally { await browser.close(); }
})().catch((e) => { console.error("STOPPED:", e.message); process.exit(1); });
