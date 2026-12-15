// HR parts in the left menu on computers (Earvin, 2026-12-15: "left side is very empty. choices on top can be
// relocated to left side"). Computer: the HR parts are under HR in the left menu, the top buttons are gone.
// Phone: the top buttons stay (the left menu is not shown on phones). A login without HR sees no HR at all.
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t35_hr_menu.cjs
const path = require("path");
const { chromium, OUT, newContext, login, openExact, clickTo, fits360, ok, failures } = require("./lib.cjs");
const PARTS = ["employees", "attendance", "leaves", "discipline", "pay", "payroll", "agentCheckins"];
let step = "";

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    step = "computer";
    const c = await (await newContext(browser, { width: 1280, height: 860 })).newPage();
    c.on("pageerror", (e) => errors.push(e.message));
    await login(c, "hr", "/staff");
    await openExact(c, "/staff/hr");
    const side = c.locator("aside [data-side-sub='/staff/hr']:visible");
    await side.waitFor({ timeout: 15000 });
    const shown = await side.locator("[data-side-item]").evaluateAll((els) => els.map((e) => e.getAttribute("data-side-item")));
    ok(PARTS.every((k) => shown.includes(k)), `Every HR part is in the left menu (${shown.join(", ")})`);
    ok(await c.locator("[data-hr-tabs]").isHidden(), "The top buttons are gone on a computer");
    ok((await side.locator("[aria-current=page]").getAttribute("data-side-item")) === "employees", "Employees is marked on the HR page");
    await c.screenshot({ path: path.join(OUT, "t35_hr_menu_computer.png") });
    await clickTo(c, side.locator("[data-side-item=attendance]"), "/staff/hr/attendance");
    ok((await c.locator("aside [aria-current=page]:visible").getAttribute("data-side-item")) === "attendance", "Attendance opens from the left menu and is marked");
    await clickTo(c, c.locator("aside [data-side-item=pay]:visible"), "/staff/hr/pay");
    ok((await c.locator("aside [aria-current=page]:visible").getAttribute("data-side-item")) === "pay", "Salary & government opens from the left menu");
    // an employee's own page (and Add employee) belongs to Employees; the HR page links each employee with data-employee
    await openExact(c, "/staff/hr/new");
    ok((await c.locator("aside [aria-current=page]:visible").getAttribute("data-side-item")) === "employees", "Add employee keeps Employees marked");
    await openExact(c, "/staff/hr");
    const first = c.locator("main a[data-employee]:visible").first();
    if (await first.count()) {
      const href = await first.getAttribute("href");
      await clickTo(c, first, href);
      ok((await c.locator("aside [aria-current=page]:visible").getAttribute("data-side-item")) === "employees", "An employee's page keeps Employees marked");
    } else ok(false, "No employee on the HR page of this copy (t25 adds them: run it first)");

    step = "phone";
    const p = await (await newContext(browser)).newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    await login(p, "hr", "/staff");
    await openExact(p, "/staff/hr");
    ok(await p.locator("[data-hr-tabs]:visible").count() === 1, "Phone: the top buttons are still there");
    ok(await p.locator("aside").isHidden(), "Phone: no left menu");
    ok(await fits360(p), "Phone: the HR page fits 360 px");
    await p.screenshot({ path: path.join(OUT, "t35_hr_menu_phone.png") });

    step = "no HR";
    const w = await (await newContext(browser, { width: 1280, height: 860 })).newPage();
    await login(w, "warehouse", "/staff");
    await openExact(w, "/staff");
    ok(await w.locator("aside a[href='/staff/hr']").count() === 0 && await w.locator("[data-side-sub]").count() === 0, "A login without HR sees no HR in the menu");
    ok(errors.length === 0, `No page errors (${errors.join(" | ") || "none"})`);
  } catch (e) {
    ok(false, `t35 stopped at step ${step}: ${e.message.split("\n")[0]}`);
  } finally {
    await browser.close();
    if (failures()) process.exitCode = 1;
    console.log(failures() ? `t35: ${failures()} FAILED` : "t35: all passed");
  }
})();
