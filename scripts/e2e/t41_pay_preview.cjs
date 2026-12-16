// Pictures for Earvin (2026-12-16: "Let me see a preview of how HR payroll approval works"): every step of the salary
// approval, from HR's list to the boss's approval and the release, saved as numbered pictures in shots/pay_preview/.
// Same steps as t36 (which checks them); this script only stops when a step does not show.
// LOCAL TEST COPY ONLY: it makes two sample employees and their salary lists.
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 [SF_LANG=zh-Hans] node scripts/e2e/t41_pay_preview.cjs
// SF_LANG: the language the HR and boss test logins see (en, zh-Hans, zh-Hant, tl); pictures go to shots/pay_preview_<lang>.
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium, BASE, OUT, newContext, login, openExact, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t41 makes sample data: run it on the local test copy only.");
const db = (sql) => execFileSync("psql", ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", "sf_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();
const LANG = process.env.SF_LANG || "en";
if (!["en", "zh-Hans", "zh-Hant", "tl"].includes(LANG)) throw new Error(`SF_LANG must be en, zh-Hans, zh-Hant or tl (got ${LANG}).`);
const DIR = path.join(OUT, LANG === "en" ? "pay_preview" : `pay_preview_${LANG}`);
fs.mkdirSync(DIR, { recursive: true });
for (const f of fs.readdirSync(DIR)) fs.unlinkSync(path.join(DIR, f));
const TODAY = db("select (now() at time zone 'Asia/Manila')::date");
const MONTH = db(`select date_trunc('month', '${TODAY}'::date)::date`);
const MONDAY = db(`select ('${TODAY}'::date - ((extract(isodow from '${TODAY}'::date)::int + 6) % 7))::date`);
const RUN_URL = /\/staff\/hr\/payroll\/[0-9a-f-]{36}$/;
if (db(`select count(*) from app.hr_pay_runs where deleted_at is null and ((kind = 'monthly' and period_start = '${MONTH}') or (kind = 'weekly' and period_start = '${MONDAY}'))`) !== "0")
  throw new Error("This copy already has a salary list for this month or week (t36 ran). Start a fresh local copy first.");
let n = 0, step = "";
const shot = async (page, name, full = true) => {
  n += 1;
  const file = path.join(DIR, `${String(n).padStart(2, "0")}_${name}.png`);
  await page.screenshot({ path: file, fullPage: full });
  ok(fs.statSync(file).size > 5000, `picture ${path.basename(file)}`);
};
const badge = (page, status) => page.locator(`main [data-pay-state=${status}]:visible`).waitFor({ timeout: 20000 });
async function confirm(page, testId, picture) {
  await page.locator(`[data-confirm-button=${testId}]:visible`).click();
  const box = page.locator("[data-confirm-box]:visible");
  await box.waitFor({ timeout: 20000 });
  if (picture) await shot(page, picture, false);
  await box.locator("[data-confirm-ok]:visible").click();
}

(async () => {
  const browser = await chromium.launch();
  try {
    step = "sample employees";
    db("delete from app.notifications where kind like 'pay\\_%'");
    db(`update app.profiles set language = '${LANG}' where email like 'test+hr@%' or email like 'test+owner@%'`);
    ok(db("select string_agg(distinct language, ',') from app.profiles where email like 'test+hr@%' or email like 'test+owner@%'") === LANG, `HR and boss test logins use ${LANG}`);
    const people = [["Maria Reyes", "Office clerk", "monthly", 25000, 2000], ["Ana Lopez", "Packer", "monthly", 18000, 1000],
      ["Jun Cruz", "Helper (per day)", "daily", 650, 0], ["Ben Ramos", "Helper (per day)", "daily", 610, 0]];
    for (const [name, pos, basis, rate, allow] of people) {
      if (db(`select count(*) from app.hr_employees where full_name = '${name}' and deleted_at is null`) !== "0") continue;
      const id = db(`insert into app.hr_employees (full_name, position, status, date_hired) values ('${name}', '${pos}', 'regular', '2025-01-06') returning id`).split("\n")[0];
      db(`insert into app.hr_salaries (employee_id, effective_from, pay_basis, basic_salary, allowances) values ('${id}', '2025-01-06', '${basis}', ${rate}, ${allow})`);
      if (basis === "monthly") db(`insert into app.hr_contributions (employee_id, month, sss_ee, sss_er, philhealth_ee, philhealth_er, pagibig_ee, pagibig_er, tax)
          values ('${id}', '${MONTH}', 900, 1900, 625, 625, 200, 200, ${rate > 20000 ? 1200 : 0})`);
    }

    step = "HR: salary approval page";
    const h = await (await newContext(browser, { width: 1280, height: 900 })).newPage();
    await login(h, "hr", "/staff");
    await openExact(h, "/staff/hr/payroll");
    const form = h.locator("[data-form=pay-new]:visible");
    await form.waitFor({ timeout: 20000 });
    await form.locator("input[name=month]").fill(MONTH.slice(0, 7));
    await shot(h, "hr_new_monthly_list");

    step = "HR: monthly list in preparation";
    await Promise.all([h.waitForURL(RUN_URL, { timeout: 20000 }), form.locator("button:not([type=button])").click()]);
    const monthlyUrl = new URL(h.url()).pathname;
    await badge(h, "draft");
    await shot(h, "hr_monthly_list_draft");

    step = "HR: send to the boss";
    await confirm(h, "pay-send", "hr_send_confirm");
    await badge(h, "sent");
    await shot(h, "hr_monthly_list_sent_locked");

    step = "boss: bell";
    const b = await (await newContext(browser)).newPage();
    await login(b, "owner", "/staff");
    await openExact(b, "/staff");
    await b.locator("[data-bell]:visible").first().click();
    await b.locator("[data-notification=pay_sent]:visible").first().waitFor({ timeout: 20000 });
    await shot(b, "boss_phone_bell", false);

    step = "boss: the list";
    await openExact(b, monthlyUrl);
    await badge(b, "sent");
    await shot(b, "boss_phone_list_waiting");

    step = "boss: send back with a note";
    await b.locator("[data-open=pay-send-back]:visible").click();
    await b.locator("[data-form=pay-send-back] textarea:visible").fill("Please check Ana's allowance.");
    await shot(b, "boss_phone_send_back_note", false);
    await b.locator("[data-form=pay-send-back] button:not([type=button]):visible").click();
    await badge(b, "returned");

    step = "HR: sees the note, sends again";
    await openExact(h, monthlyUrl);
    await badge(h, "returned");
    await h.locator("[data-boss-note]:visible").waitFor({ timeout: 20000 });
    await shot(h, "hr_returned_with_note");
    await confirm(h, "pay-send");
    await badge(h, "sent");

    step = "boss: approves";
    await openExact(b, monthlyUrl);
    await badge(b, "sent");
    await confirm(b, "pay-approve", "boss_phone_approve_confirm");
    await badge(b, "approved");
    await shot(b, "boss_phone_approved");

    step = "HR: marks released";
    await openExact(h, monthlyUrl);
    await badge(h, "approved");
    await shot(h, "hr_approved_ready_to_release");
    await h.locator("[data-form=pay-release] button:visible").click();
    await badge(h, "released");
    await shot(h, "hr_released");

    step = "weekly list for per-day staff";
    await openExact(h, "/staff/hr/payroll");
    await h.locator("[data-form=pay-new] [data-kind=weekly]:visible").click();
    await h.locator("[data-form=pay-new] input[name=start]:visible").fill(MONDAY);
    await Promise.all([h.waitForURL(RUN_URL, { timeout: 20000 }), h.locator("[data-form=pay-new] button:not([type=button]):visible").click()]);
    await badge(h, "draft");
    await h.locator("[data-days-missing]:visible").waitFor({ timeout: 20000 });
    await shot(h, "hr_weekly_days_to_type");
    for (const [name, days] of [["Jun Cruz", "6"], ["Ben Ramos", "5.5"]]) {
      const line = h.locator(`[data-pay-line='${name}']:visible`);
      await line.locator("input[name=days]").fill(days);
      await line.locator("[data-form=pay-line] button").click();
      await line.locator("[data-form=pay-line] input[name=days]").waitFor({ timeout: 20000 });
      await h.waitForFunction((nm) => !document.querySelector(`[data-pay-line='${nm}'] [data-days-missing]`), name, { timeout: 20000 }).catch(() => {});
    }
    await h.locator("[data-days-missing]:visible").waitFor({ state: "detached", timeout: 20000 }).catch(() => {});
    await shot(h, "hr_weekly_days_typed");
    await confirm(h, "pay-send");
    await badge(h, "sent");
    await shot(h, "hr_weekly_sent");
  } catch (e) {
    ok(false, `t41 stopped at step ${step}: ${e.message.split("\n")[0]}`);
  } finally {
    await browser.close();
  }
  console.log(failures() ? `t41: ${failures()} failed` : `t41: all passed (${n} pictures in ${DIR})`);
  process.exit(failures() ? 1 : 0);
})();
