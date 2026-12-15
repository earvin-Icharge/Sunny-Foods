// HR salary approval (Earvin, 2026-12-15: "Once HR finish computing salary should notification to boss for confirmation
// before release of salary"). HR makes the monthly list and sends it; the boss is told, sends it back with a note; HR sends
// again; the boss approves; the list is locked; HR marks it released and the boss is told. Per-day staff: a weekly list,
// HR types the days, the app shows rate x days, and it cannot be sent before every day count is typed.
// LOCAL TEST COPY ONLY. Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t36_pay_approval.cjs
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium, BASE, OUT, newContext, login, openExact, fits360, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t36 changes test data: run it on the local test copy only.");
const db = (sql) => execFileSync("psql", ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", "sf_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();
const OWNER = db("select id from app.profiles where email like 'test+owner@%'");
const HRP = db("select id from app.profiles where email like 'test+hr@%'");
if (!OWNER || !HRP) throw new Error("The test boss or test HR login is missing on this copy.");
const TODAY = db("select (now() at time zone 'Asia/Manila')::date");
const MONTH = db(`select date_trunc('month', '${TODAY}'::date)::date`);
const MONDAY = db(`select ('${TODAY}'::date - ((extract(isodow from '${TODAY}'::date)::int + 6) % 7))::date`);
const RUN_URL = /\/staff\/hr\/payroll\/[0-9a-f-]{36}$/;
let step = "";

async function confirm(page, testId) {
  await page.locator(`[data-confirm-button=${testId}]:visible`).click();
  await page.locator("[data-confirm-box] [data-confirm-ok]:visible").click();
}
const badge = (page, status) => page.locator(`main [data-pay-state=${status}]:visible`).waitFor({ timeout: 20000 });

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    step = "set-up";
    // lists from an earlier run of this test for the same month / week are removed (kept, marked as removed)
    db(`update app.hr_pay_lines set deleted_at = now() where deleted_at is null and run_id in (select id from app.hr_pay_runs where deleted_at is null
          and ((kind = 'monthly' and period_start = '${MONTH}') or (kind = 'weekly' and period_start <= '${MONDAY}'::date + 6 and period_end >= '${MONDAY}')))`);
    db(`update app.hr_pay_runs set deleted_at = now() where deleted_at is null
          and ((kind = 'monthly' and period_start = '${MONTH}') or (kind = 'weekly' and period_start <= '${MONDAY}'::date + 6 and period_end >= '${MONDAY}'))`);
    db("delete from app.notifications where kind like 'pay\\_%'");
    for (const [name, basis, rate, allow] of [["T36 Monthly", "monthly", 30000, 1000], ["T36 Per Day", "daily", 650, 0]]) {
      if (!db(`select id from app.hr_employees where full_name = '${name}' and deleted_at is null`)) {
        const id = db(`insert into app.hr_employees (full_name, position, status, date_hired) values ('${name}', 'Tester', 'regular', '2025-01-06') returning id`).split("\n")[0];
        db(`insert into app.hr_salaries (employee_id, effective_from, pay_basis, basic_salary, allowances) values ('${id}', '2025-01-06', '${basis}', ${rate}, ${allow})`);
      }
    }
    const MID = db("select id from app.hr_employees where full_name = 'T36 Monthly' and deleted_at is null");
    if (!db(`select id from app.hr_contributions where employee_id = '${MID}' and month = '${MONTH}' and deleted_at is null`)) {
      db(`insert into app.hr_contributions (employee_id, month, sss_ee, sss_er, philhealth_ee, philhealth_er, pagibig_ee, pagibig_er, tax)
          values ('${MID}', '${MONTH}', 900, 1900, 750, 750, 200, 200, 1500)`);
    }

    step = "HR makes the monthly list";
    const h = await (await newContext(browser, { width: 1280, height: 900 })).newPage();
    h.on("pageerror", (e) => errors.push(e.message));
    await login(h, "hr", "/staff");
    await openExact(h, "/staff/hr/payroll");
    ok(await h.locator("aside [data-side-item=payroll][aria-current=page]:visible").count() === 1, "Salary approval is in the HR left menu and marked");
    const form = h.locator("[data-form=pay-new]:visible");
    await form.locator("input[name=month]").fill(MONTH.slice(0, 7));
    await Promise.all([h.waitForURL(RUN_URL, { timeout: 20000 }), form.locator("button:not([type=button])").click()]);
    const monthlyUrl = new URL(h.url()).pathname;
    await badge(h, "draft");
    const mLine = h.locator("[data-pay-line='T36 Monthly']:visible");
    ok((await mLine.locator("[data-v=amount]").innerText()).includes("30,000.00"), "A monthly line shows the salary from the HR record");
    ok(await mLine.locator("[data-form=pay-line]").count() === 0, "A monthly line takes no days");

    step = "HR sends it";
    await confirm(h, "pay-send");
    await badge(h, "sent");
    ok(await h.locator("[data-confirm-button=pay-approve]").count() === 0, "HR has no Approve button");
    ok(await h.locator("[data-confirm-button=pay-send]").count() === 0, "A sent list is locked for HR (no Send)");
    ok(db(`select count(*) from app.notifications where user_id = '${OWNER}' and kind = 'pay_sent' and data->>'tk' = 'pay_sent' and link = '${monthlyUrl}'`) === "1",
      "The boss is told (with a link to the list)");

    step = "the boss sends it back (phone)";
    const b = await (await newContext(browser)).newPage();
    b.on("pageerror", (e) => errors.push(e.message));
    await login(b, "owner", "/staff");
    await openExact(b, "/staff/hr/payroll");
    ok(await b.locator("[data-pay-waiting]:visible").count() === 1, "The boss sees what waits for his approval");
    await openExact(b, monthlyUrl);
    await badge(b, "sent");
    ok(await fits360(b), "The salary list fits a 360 px phone");
    await b.screenshot({ path: path.join(OUT, "t36_boss_phone.png"), fullPage: true });
    await b.locator("[data-open=pay-send-back]:visible").click();
    await b.locator("[data-form=pay-send-back] textarea:visible").fill("T36: check the allowance");
    await b.locator("[data-form=pay-send-back] button:not([type=button]):visible").click();
    await badge(b, "returned");
    ok(db(`select count(*) from app.notifications where user_id = '${HRP}' and kind = 'pay_returned' and data->'b'->0->'v'->>'note' = 'T36: check the allowance'`) === "1",
      "HR is told it was sent back, with the boss's note");

    step = "HR sends again, the boss approves";
    await openExact(h, monthlyUrl);
    await badge(h, "returned");
    ok((await h.locator("[data-boss-note]:visible").innerText()).includes("T36: check the allowance"), "HR sees the boss's note");
    await confirm(h, "pay-send");
    await badge(h, "sent");
    await openExact(b, monthlyUrl);
    await confirm(b, "pay-approve");
    await badge(b, "approved");
    ok(await b.locator("[data-open=pay-reopen]:visible").count() === 1, "The boss can reopen an approved list");
    ok(db(`select count(*) from app.notifications where user_id = '${HRP}' and kind = 'pay_approved'`) === "1", "HR is told it was approved");

    step = "HR marks it released";
    await openExact(h, monthlyUrl);
    await badge(h, "approved");
    ok(await h.locator("[data-confirm-button=pay-send], [data-pay-action=refresh]").count() === 0, "An approved list is locked for HR");
    await h.locator("[data-form=pay-release] button:visible").click();
    await badge(h, "released");
    ok(db(`select count(*) from app.notifications where user_id = '${OWNER}' and kind = 'pay_released'`) === "1", "The boss is told it was released");
    ok(await h.locator("[data-pay-actions]").count() === 0, "A released list has no more buttons");
    await h.screenshot({ path: path.join(OUT, "t36_hr_released_computer.png"), fullPage: true });

    step = "weekly list for per-day staff";
    await openExact(h, "/staff/hr/payroll");
    await h.locator("[data-form=pay-new] [data-kind=weekly]:visible").click();
    await h.locator("[data-form=pay-new] input[name=start]:visible").fill(MONDAY);
    await Promise.all([h.waitForURL(RUN_URL, { timeout: 20000 }), h.locator("[data-form=pay-new] button:not([type=button]):visible").click()]);
    const weeklyUrl = new URL(h.url()).pathname;
    await badge(h, "draft");
    const dLine = h.locator("[data-pay-line='T36 Per Day']:visible");
    ok(await h.locator("[data-pay-line='T36 Monthly']").count() === 0, "The weekly list has only per-day staff");
    ok(await h.locator("[data-days-missing]:visible").count() === 1, "Missing day counts are shown");
    await confirm(h, "pay-send");
    await h.locator("[data-toast=error]:visible").waitFor({ timeout: 20000 });
    await openExact(h, weeklyUrl);
    await badge(h, "draft");
    ok(db(`select status from app.hr_pay_runs where deleted_at is null and kind = 'weekly' and period_start = '${MONDAY}'`) === "draft",
      "Send is refused while a day count is missing (error shown, the list stays in preparation)");
    await dLine.locator("input[name=days]").fill("5.5");
    await dLine.locator("[data-form=pay-line] button").click();
    const shown = await h.locator("[data-pay-line='T36 Per Day'] [data-v=amount]:visible").filter({ hasText: "3,575.00" }).waitFor({ timeout: 20000 }).then(() => true, () => false);
    ok(shown, "Rate x days is shown (650 x 5.5 = 3,575.00)");
    await confirm(h, "pay-send");
    await badge(h, "sent");
    ok(db(`select count(*) from app.notifications where user_id = '${OWNER}' and kind = 'pay_sent' and link = '${weeklyUrl}'`) === "1", "The boss is told of the weekly list too");
    const p = await (await newContext(browser)).newPage();
    await login(p, "hr", "/staff");
    await openExact(p, weeklyUrl);
    ok(await fits360(p), "HR's weekly list fits a 360 px phone");
    await p.screenshot({ path: path.join(OUT, "t36_hr_weekly_phone.png"), fullPage: true });

    step = "a login without HR";
    const w = await (await newContext(browser)).newPage();
    await login(w, "warehouse", "/staff");
    await w.goto(`${BASE}${weeklyUrl}`);
    ok(await w.locator("[data-pay-line]").count() === 0 && await w.locator("[data-pay-actions]").count() === 0, "Warehouse cannot open a salary list");
    ok(errors.length === 0, `No page errors (${errors.join(" | ") || "none"})`);
  } catch (e) {
    ok(false, `t36 stopped at step ${step}: ${e.message.split("\n")[0]}`);
  } finally {
    await browser.close();
  }
  console.log(failures() ? `t36: ${failures()} failed` : "t36: all passed");
  process.exit(failures() ? 1 : 0);
})();
