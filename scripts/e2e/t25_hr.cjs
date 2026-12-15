// HR part click-through at 360 px. LOCAL TEST COPY ONLY (scripts/e2e/local/start.sh): it writes HR test rows.
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t25_hr.cjs
//   HR:     every save on every HR page, each row read back in the database (lessons #71, X-007)
//   Boss:   sees everything; links the HR login to its own employee record; HR then sees no salary of its own
//   Others: admin, office, warehouse, driver and a customer get no HR menu item, no HR page, no HR file, no HR export
//   Guard:  a signed copy never passes through the app server (it takes 4.5 MB at most per save; lesson L-031)
// Elements are found by data-* / name, never by English text (L-012).
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const ExcelJS = require("exceljs");
const { chromium, BASE, OUT, newContext, login, openExact, clickTo, clickSave, fits360, formLocked, ok, failures } = require("./lib.cjs");

if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t25_hr writes test rows: run it on the local test copy only (SF_E2E_BASE=http://localhost:3100).");
const DIR = process.env.SF_E2E_DIR;
const db = (sql) => execFileSync("psql", ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", "sf_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();
if (db("select count(*) from app.profiles where email like 'test+%'") !== "8") throw new Error("This is not the local test copy (8 test logins expected).");
if (db("select count(*) from app.hr_employees") !== "0") throw new Error("HR rows are already there. Start a fresh local copy first: SKIP_BUILD=1 bash scripts/e2e/local/start.sh <work folder>");

const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
const year = Number(today.slice(0, 4)), month = today.slice(0, 7);
const nextMonth = new Date(Date.UTC(year, Number(month.slice(5, 7)), 1)).toISOString().slice(0, 7);
const HR_LOGIN = "00000000-0000-0000-0000-0000000000a6", OFFICE_LOGIN = "00000000-0000-0000-0000-0000000000a3", OWNER_LOGIN = "00000000-0000-0000-0000-0000000000a1";
const ANA = "TEST Ana Reyes", BEN = "TEST Ben Cruz", HRP = "TEST HR Person";
const UUID_PAGE = /^\/staff\/hr\/[0-9a-f-]{36}$/;

// files to upload: a 6 MB PDF (bigger than the app server takes), a tiny photo, and a file type that is not allowed
const bigPdf = path.join(DIR, "t25_signed_copy_6mb.pdf");
fs.writeFileSync(bigPdf, Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(6 * 1024 * 1024, 0x20), Buffer.from("\n%%EOF\n")]));
const photo = path.join(DIR, "t25_signed_copy.png");
fs.writeFileSync(photo, Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"));
const textFile = path.join(DIR, "t25_not_allowed.txt");
fs.writeFileSync(textFile, "not a signed copy");

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  let biggestPost = 0;
  const open = async (role, area = "/staff", width = 360) => {
    const c = await newContext(browser, { width, height: width === 360 ? 780 : 900 });
    const p = await c.newPage();
    p.on("pageerror", (e) => errors.push(`${role}: ${e.message}`));
    p.on("request", (r) => {
      if (r.method() === "POST" && r.url().startsWith(BASE)) biggestPost = Math.max(biggestPost, Number(r.headers()["content-length"] ?? r.postDataBuffer()?.length ?? 0));
    });
    await login(p, role, area);
    return p;
  };
  const shot = async (p, name) => {
    ok(await fits360(p), `${name} fits 360 px`);
    await p.screenshot({ path: path.join(OUT, `t25_${name}.png`), fullPage: true });
  };
  const errorToast = (p) => p.locator("div.pointer-events-auto.bg-st-problem");
  /** Save a form that closes itself after a good save; wait for the result itself (the form goes away). */
  const saveAndClose = async (p, form) => {
    await clickSave(p, form.locator("button.btn-primary"));
    await form.waitFor({ state: "detached", timeout: 30000 });
  };
  /** Save that the server must refuse: the red message shows and the form stays open. */
  const saveRefused = async (p, form) => {
    await clickSave(p, form.locator("button.btn-primary"));
    await errorToast(p).first().waitFor({ timeout: 20000 });
    const text = await errorToast(p).first().innerText();
    await errorToast(p).first().waitFor({ state: "detached", timeout: 15000 });
    return text;
  };
  const addEmployee = async (p, name, position, status, hired, profile) => {
    await openExact(p, "/staff/hr");
    await clickTo(p, p.locator('[data-open="new-employee"]'), "/staff/hr/new");
    const f = p.locator('form[data-form="employee"]');
    await f.locator('input[name="full_name"]').fill(name);
    await f.locator('input[name="position"]').fill(position);
    await f.locator('select[name="status"]').selectOption(status);
    await f.locator('input[name="date_hired"]').fill(hired);
    if (profile) await f.locator('select[name="profile_id"]').selectOption(profile);
    await Promise.all([p.waitForURL((u) => UUID_PAGE.test(u.pathname), { timeout: 20000 }), f.locator("button.btn-primary").click()])
      .catch(() => { throw new Error(`Saving employee ${name} did not open the employee page`); });
    return new URL(p.url()).pathname.split("/").pop();
  };

  try {
    // ------------------------------------------------------------------ HR
    const hr = await open("hr");
    ok(await hr.locator('[data-section="hr-home"]').count() === 1, "HR: home page shows the HR block");
    await shot(hr, "home_hr");
    await openExact(hr, "/staff/hr");
    await shot(hr, "employees_empty");
    await openExact(hr, "/staff/hr/new");
    await shot(hr, "employee_new");

    const ana = await addEmployee(hr, ANA, "Packer", "regular", `${year - 1}-01-06`);
    ok(db(`select full_name||'|'||status||'|'||date_hired from app.hr_employees where id='${ana}'`) === `${ANA}|regular|${year - 1}-01-06`, "HR: employee Ana saved (row read back)");
    const ben = await addEmployee(hr, BEN, "Driver helper", "probationary", `${year}-11-03`);
    ok(db(`select status from app.hr_employees where id='${ben}'`) === "probationary", "HR: employee Ben saved");

    // employee details: edit
    await openExact(hr, `/staff/hr/${ana}`);
    const emp = hr.locator('form[data-form="employee"]');
    await emp.locator('input[name="sss_no"]').fill("34-1234567-8");
    await clickSave(hr, emp.locator("button.btn-primary"));
    await hr.waitForFunction(() => document.querySelector('form[data-form="employee"] button.btn-primary')?.disabled === false);
    ok(db(`select sss_no from app.hr_employees where id='${ana}'`) === "34-1234567-8", "HR: employee details edited (SSS number saved)");

    // salary
    const sec = (name) => hr.locator(`[data-section="${name}"]`);
    await sec("salary").locator('[data-open="add-salary"]').click();
    let f = sec("salary").locator('form[data-form="salary"]');
    await f.locator('input[name="effective_from"]').fill(`${year}-01-01`);
    await f.locator('input[name="basic_salary"]').fill("18000");
    await f.locator('input[name="allowances"]').fill("1500");
    await saveAndClose(hr, f);
    ok(db(`select basic_salary||'|'||allowances||'|'||pay_basis from app.hr_salaries where employee_id='${ana}' and deleted_at is null`) === "18000.00|1500.00|monthly", "HR: salary saved");
    await hr.locator("[data-salary]").first().waitFor();
    ok((await hr.locator("[data-current-salary]").innerText()).includes("18,000"), "HR: current salary shows ₱18,000");
    await hr.locator('[data-salary] [data-open="edit-salary"]').click();
    f = hr.locator('[data-salary] form[data-form="salary"]');
    await f.locator('input[name="basic_salary"]').fill("19000");
    await saveAndClose(hr, f);
    ok(db(`select basic_salary from app.hr_salaries where employee_id='${ana}' and deleted_at is null`) === "19000.00", "HR: salary edited to 19,000");

    // government amounts for this month
    await sec("government").locator('[data-open="add-contribution"]').click();
    f = sec("government").locator('form[data-form="contribution"]');
    for (const [k, v] of [["sss_ee", "900"], ["sss_er", "1900"], ["philhealth_ee", "450"], ["philhealth_er", "450"], ["pagibig_ee", "200"], ["pagibig_er", "200"], ["tax", "0"]]) await f.locator(`input[name="${k}"]`).fill(v);
    await hr.screenshot({ path: path.join(OUT, "t25_employee_form_open.png"), fullPage: true });
    ok(await fits360(hr), "employee page with a form open fits 360 px");
    await saveAndClose(hr, f);
    ok(db(`select sss_ee||'|'||sss_er||'|'||philhealth_ee||'|'||pagibig_er||'|'||tax||'|'||month from app.hr_contributions where employee_id='${ana}' and deleted_at is null`) === `900.00|1900.00|450.00|200.00|0.00|${month}-01`, "HR: government amounts of the month saved");

    // loan: add, remove, undo
    await sec("government").locator('[data-open="add-loan"]').click();
    f = sec("government").locator('form[data-form="loan"]');
    await f.locator('select[name="kind"]').selectOption("sss");
    await f.locator('input[name="label"]').fill("Salary loan");
    await f.locator('input[name="amount"]').fill("20000");
    await f.locator('input[name="monthly_payment"]').fill("1000");
    await f.locator('input[name="balance"]').fill("15000");
    await saveAndClose(hr, f);
    ok(db(`select kind||'|'||amount||'|'||balance from app.hr_loans where employee_id='${ana}' and deleted_at is null`) === "sss|20000.00|15000.00", "HR: government loan saved");
    await hr.locator("[data-loan]").first().waitFor();
    await errorToast(hr).first().waitFor({ state: "detached" }).catch(() => {});
    await hr.locator('[data-loan] [data-remove="hr_loans"]').click();
    await clickSave(hr, hr.locator("[data-confirm-remove]"));
    await hr.locator("[data-loan]").first().waitFor({ state: "detached" });
    ok(db(`select count(*) from app.hr_loans where employee_id='${ana}' and deleted_at is not null`) === "1", "HR: loan removed (kept in the database, marked removed)");
    await clickSave(hr, hr.locator("div.pointer-events-auto button").last());
    await hr.locator("[data-loan]").first().waitFor();
    ok(db(`select count(*) from app.hr_loans where employee_id='${ana}' and deleted_at is null`) === "1", "HR: Undo brought the loan back");

    // 13th month pay
    await sec("government").locator('[data-open="add-thirteenth"]').click();
    f = sec("government").locator('form[data-form="thirteenth"]');
    await f.locator('input[name="amount"]').fill("18000");
    await f.locator('input[name="paid_on"]').fill(`${year}-12-10`);
    await saveAndClose(hr, f);
    ok(db(`select year||'|'||amount||'|'||paid_on from app.hr_thirteenth where employee_id='${ana}' and deleted_at is null`) === `${year}|18000.00|${year}-12-10`, "HR: 13th month pay saved");

    // leave: 2 days, then more than what is left is refused and the typed values stay
    await sec("leaves").locator('[data-open="add-leave"]').click();
    f = sec("leaves").locator('form[data-form="leave"]');
    await f.locator('input[name="start_date"]').fill(`${year}-01-05`);
    await f.locator('input[name="end_date"]').fill(`${year}-01-06`);
    await saveAndClose(hr, f);
    ok(db(`select days||'|'||leave_type from app.hr_leaves where employee_id='${ana}' and deleted_at is null`) === "2.0|service_incentive", "HR: 2-day leave saved");
    ok(db(`select remaining from app.hr_leave_balance('${ana}', ${year})`) === "3.0", "HR: 3 days of service incentive leave left");
    await hr.locator("[data-leave]").first().waitFor();
    ok(/\b3\b/.test(await hr.locator("[data-balance]").innerText()), "HR: the employee page shows 3 days left");
    await sec("leaves").locator('[data-open="add-leave"]').click();
    f = sec("leaves").locator('form[data-form="leave"]').last();
    await f.locator('input[name="start_date"]').fill(`${year}-02-02`);
    await f.locator('input[name="end_date"]').fill(`${year}-02-05`);
    const refusal = await saveRefused(hr, f);
    ok(refusal.length > 5, `HR: a 4-day leave with 3 days left is refused: "${refusal}"`);
    ok(await f.locator('input[name="start_date"]').inputValue() === `${year}-02-02`, "HR: the typed dates stay after a refused save");
    ok(db(`select count(*) from app.hr_leaves where employee_id='${ana}' and deleted_at is null`) === "1", "HR: the refused leave was not saved");

    // disciplinary record with a 6 MB signed copy, sent straight to file storage
    await sec("discipline").locator('[data-open="add-discipline"]').click();
    f = sec("discipline").locator('form[data-form="discipline"]');
    await f.locator('select[name="record_type"]').selectOption("written_warning");
    await f.locator('textarea[name="details"]').fill("TEST: late three times in one week.");
    await f.locator('textarea[name="decision"]').fill("TEST: written warning given.");
    await f.locator('input[name="signed_copy"]').setInputFiles(bigPdf);
    await saveAndClose(hr, f);
    const [dAna, copyPath, copyName] = db(`select id, signed_copy_path, signed_copy_name from app.hr_discipline where employee_id='${ana}' and deleted_at is null`).split("|");
    ok(new RegExp(`^hr/discipline/${dAna}/[0-9a-f-]{36}\\.pdf$`).test(copyPath ?? ""), "HR: disciplinary record saved with the signed copy in its own private folder");
    ok(copyName === path.basename(bigPdf), "HR: the file name is kept");
    const size = fs.statSync(bigPdf).size;
    ok(fs.existsSync(path.join(DIR, "files", "private", copyPath)) && fs.statSync(path.join(DIR, "files", "private", copyPath)).size === size, "HR: the 6 MB file is in private storage, complete");
    await hr.locator(`[data-discipline="${dAna}"] [data-copy="yes"]`).waitFor();
    const file = await hr.request.get(`${BASE}/staff/hr/discipline/${dAna}/file`);
    ok(file.status() === 200 && (await file.body()).length === size, "HR: the signed copy opens and is the same file");

    await shot(hr, "employee_page");

    // disciplinary page: record without a copy, wrong file type refused, then a photo uploaded
    await openExact(hr, "/staff/hr/discipline");
    await hr.locator('[data-open="add-discipline"]').click();
    f = hr.locator('form[data-form="discipline"]').first();
    await f.locator('select[name="employee_id"]').selectOption(ben);
    await f.locator('select[name="record_type"]').selectOption("nte");
    await f.locator('textarea[name="details"]').fill("TEST: did not report for work.");
    await hr.screenshot({ path: path.join(OUT, "t25_discipline_form_open.png"), fullPage: true });
    ok(await fits360(hr), "disciplinary page with the form open fits 360 px");
    await saveAndClose(hr, f);
    const dBen = db(`select id from app.hr_discipline where employee_id='${ben}' and deleted_at is null and signed_copy_path is null`);
    ok(/^[0-9a-f-]{36}$/.test(dBen), "HR: record without a signed copy saved");
    await openExact(hr, "/staff/hr/discipline?copy=missing");
    ok(await hr.locator("[data-discipline]").count() === 1 && await hr.locator(`[data-discipline="${dBen}"] [data-copy="no"]`).count() === 1, "HR: 'no signed copy yet' list shows only Ben's record");
    await hr.locator(`[data-discipline="${dBen}"] [data-open="upload-copy"]`).click();
    f = hr.locator(`[data-discipline="${dBen}"] form[data-form="signed-copy"]`);
    await f.locator('input[name="signed_copy"]').setInputFiles(textFile);
    const wrongType = await saveRefused(hr, f);
    ok(wrongType.length > 5 && db(`select count(*) from app.hr_discipline where id='${dBen}' and signed_copy_path is null`) === "1", `HR: a text file is refused as signed copy: "${wrongType}"`);
    await f.locator('input[name="signed_copy"]').setInputFiles(photo);
    await saveAndClose(hr, f);
    ok(db(`select signed_copy_path like 'hr/discipline/${dBen}/%.png' and signed_copy_by = '${HR_LOGIN}' from app.hr_discipline where id='${dBen}'`) === "t", "HR: photo uploaded as signed copy (who uploaded is kept)");
    await openExact(hr, "/staff/hr/discipline");
    ok(await hr.locator('[data-copy="yes"]').count() === 2, "HR: both records now show a signed copy");
    await shot(hr, "discipline");

    // leaves page: probationary employee cannot take service incentive leave; paternity leave is fine
    await openExact(hr, "/staff/hr/leaves");
    await hr.locator('[data-open="add-leave"]').click();
    f = hr.locator('form[data-form="leave"]').first();
    await f.locator('select[name="employee_id"]').selectOption(ben);
    await f.locator('input[name="start_date"]').fill(`${year}-12-01`);
    await f.locator('input[name="end_date"]').fill(`${year}-12-01`);
    const notRegular = await saveRefused(hr, f);
    ok(notRegular.length > 5, `HR: service incentive leave for a probationary employee is refused: "${notRegular}"`);
    await f.locator('select[name="leave_type"]').selectOption("paternity");
    await saveAndClose(hr, f);
    ok(db(`select leave_type||'|'||days from app.hr_leaves where employee_id='${ben}' and deleted_at is null`) === "paternity|1.0", "HR: paternity leave saved after changing the type (typed values stayed)");
    ok((await hr.locator(`[data-balance-of="${ANA}"]`).innerText()).includes("3"), "HR: leaves page shows Ana's balance");
    await shot(hr, "leaves");

    // attendance: one day, both employees; then one line cleared
    await openExact(hr, `/staff/hr/attendance?day=${today}`);
    f = hr.locator('form[data-form="attendance"]');
    await f.locator(`input[name="in_${ana}"]`).fill("08:00");
    await f.locator(`input[name="out_${ana}"]`).fill("17:00");
    await f.locator(`input[name="note_${ben}"]`).fill("Absent");
    await clickSave(hr, f.locator("button.btn-primary"));
    await hr.waitForFunction(() => /\b2\b/.test(document.querySelector("[data-entered]")?.textContent ?? "") && !/\b0\b/.test(document.querySelector("[data-entered]")?.textContent ?? ""));
    ok(db(`select string_agg(coalesce(time_in::text,'-')||'/'||coalesce(time_out::text,'-')||'/'||note, ';' order by note) from app.hr_attendance where day='${today}' and deleted_at is null`) === "08:00:00/17:00:00/;-/-/Absent", "HR: attendance of the day saved for both employees");
    await shot(hr, "attendance");
    await f.locator(`input[name="note_${ben}"]`).fill("");
    await clickSave(hr, f.locator("button.btn-primary"));
    await hr.waitForFunction(() => /\b1\b/.test(document.querySelector("[data-entered]")?.textContent ?? ""));
    ok(db(`select count(*) filter (where deleted_at is null)||'|'||count(*) filter (where deleted_at is not null) from app.hr_attendance where day='${today}'`) === "1|1", "HR: a cleared attendance line is marked removed");
    const xlsx = await hr.request.get(`${BASE}/api/hr/attendance?month=${month}`);
    ok(xlsx.status() === 200 && /spreadsheetml/.test(xlsx.headers()["content-type"] ?? ""), "HR: attendance Excel downloads");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await xlsx.body());
    const rows = [];
    wb.worksheets[0].eachRow((r) => rows.push(r.values.slice(1)));
    ok(rows.length === 2 && rows[1][0] === ANA && rows[1][2] === today && rows[1][3] === "08:00" && rows[1][4] === "17:00" && Number(rows[1][5]) === 9, `HR: the Excel file opens and has Ana's line with 9 hours (${JSON.stringify(rows[1])})`);

    // salary & government page: month overview, add for Ben, copy to next month (twice: no doubles)
    await openExact(hr, `/staff/hr/pay?month=${month}`);
    const card = (name) => hr.locator(`[data-pay="${name}"]`);
    ok((await card(ANA).locator('[data-v="salary"]').innerText()).includes("19,000"), "HR: month overview shows Ana's salary");
    ok((await card(ANA).locator('[data-v="sss"]').innerText()).includes("900"), "HR: month overview shows Ana's SSS amounts");
    ok((await card(BEN).locator('[data-v="salary"]').innerText()).trim() === "—", "HR: no salary recorded shows — (not ₱0)");
    const totals = await hr.locator('[data-section="totals"]').innerText();
    ok(totals.includes("1,550.00") && totals.includes("2,550.00") && totals.includes("4,100.00"), "HR: month totals are right (employee 1,550 · company 2,550 · all 4,100)");
    await card(BEN).locator('[data-open="month-amounts"]').click();
    f = card(BEN).locator('form[data-form="contribution"]');
    await f.locator('input[name="sss_ee"]').fill("500");
    await f.locator('input[name="sss_er"]').fill("1000");
    await saveAndClose(hr, f);
    ok(db(`select sss_ee||'|'||sss_er||'|'||tax from app.hr_contributions where employee_id='${ben}' and month='${month}-01' and deleted_at is null`) === "500.00|1000.00|0.00", "HR: month amounts added for Ben from the overview");
    await shot(hr, "pay");
    await openExact(hr, `/staff/hr/pay?month=${nextMonth}`);
    for (const round of [1, 2]) {
      await hr.locator('[data-open="copy-month"]').click();
      await clickSave(hr, hr.locator("[data-confirm-copy]"));
      await hr.locator("[data-confirm-copy]").waitFor({ state: "detached" });
      ok(db(`select count(*)||'|'||sum(sss_ee) from app.hr_contributions where month='${nextMonth}-01' and deleted_at is null`) === "2|1400.00", `HR: copy from last month, round ${round}: 2 lines in ${nextMonth}, no doubles`);
    }
    await card(ANA).locator('[data-v="sss"]').filter({ hasText: "900" }).waitFor();

    // an employee with records cannot be removed
    await openExact(hr, `/staff/hr/${ana}`);
    await hr.locator('[data-remove="hr_employees"]').click();
    await clickSave(hr, hr.locator("[data-confirm-remove]"));
    await errorToast(hr).first().waitFor();
    ok(db(`select deleted_at is null from app.hr_employees where id='${ana}'`) === "t", `HR: an employee with records cannot be removed: "${await errorToast(hr).first().innerText()}"`);

    // ------------------------------------------------------------------ boss
    const boss = await open("owner");
    ok(await boss.locator('[data-section="hr-home"]').count() === 1, "Boss: home page shows the HR block");
    await openExact(boss, `/staff/hr/${ana}`);
    ok(await boss.locator('[data-section="salary"] [data-salary]').count() === 1 && await boss.locator(`[data-discipline="${dAna}"]`).count() === 1, "Boss: sees Ana's salary and disciplinary record");
    const hrp = await addEmployee(boss, HRP, "HR", "regular", `${year - 2}-03-01`, HR_LOGIN);
    ok(db(`select profile_id from app.hr_employees where id='${hrp}'`) === HR_LOGIN, "Boss: HR person's employee record linked to the HR login");
    await boss.locator('[data-section="salary"] [data-open="add-salary"]').click();
    f = boss.locator('[data-section="salary"] form[data-form="salary"]');
    await f.locator('input[name="basic_salary"]').fill("25000");
    await saveAndClose(boss, f);
    ok(db(`select basic_salary from app.hr_salaries where employee_id='${hrp}' and deleted_at is null`) === "25000.00", "Boss: salary of the HR person saved");

    // HR looks at its own record: no salary, no government amounts, no disciplinary records, cannot change it
    await openExact(hr, `/staff/hr/${hrp}`);
    ok(await hr.locator("[data-own-note]").count() === 1, "HR: own record shows the 'only the boss' note");
    ok(await hr.locator('[data-section="salary"], [data-section="government"], [data-section="discipline"]').count() === 0, "HR: own record shows no salary, government amounts or disciplinary records");
    ok(await formLocked(hr.locator('form[data-form="employee"]')) && await hr.locator('[data-remove="hr_employees"]').count() === 0, "HR: own record cannot be changed or removed");
    await openExact(boss, `/staff/hr/${hrp}`);
    ok(!(await formLocked(boss.locator('form[data-form="employee"]'))), "Boss: the same record CAN be changed by the boss (so the check above is real)");
    await openExact(hr, `/staff/hr/${hrp}`);
    ok(!(await hr.content()).includes("25,000"), "HR: own salary is nowhere on the page");
    await shot(hr, "own_record");
    await openExact(hr, `/staff/hr/pay?month=${month}`);
    ok(await card(HRP).locator("[data-v]").count() === 0 && !(await hr.content()).includes("25,000"), "HR: month overview hides the amounts of its own record");

    // ------------------------------------------------------------------ everyone else is blocked
    const pages = ["/staff/hr", "/staff/hr/new", `/staff/hr/${ana}`, "/staff/hr/attendance", "/staff/hr/leaves", "/staff/hr/discipline", "/staff/hr/pay"];
    const wide = await open("owner", "/staff", 1280);
    ok(await wide.locator('a[href="/staff/hr"]').count() > 0, "Boss: the menu has the HR item (computer width)");
    for (const role of ["admin", "office", "warehouse", "driver"]) {
      const p = await open(role, "/staff", 1280);
      ok(await p.locator('a[href="/staff/hr"]').count() === 0 && await p.locator('[data-section="hr-home"]').count() === 0, `${role}: no HR item in the menu, no HR block on the home page`);
      const landed = [];
      for (const u of pages) { await p.goto(`${BASE}${u}`); landed.push(new URL(p.url()).pathname); }
      ok(landed.every((x) => x === "/staff/not-allowed"), `${role}: all ${pages.length} HR pages answer "not allowed" (${[...new Set(landed)].join(", ")})`);
      const fileTry = await p.request.get(`${BASE}/staff/hr/discipline/${dAna}/file`, { maxRedirects: 0 });
      const excelTry = await p.request.get(`${BASE}/api/hr/attendance?month=${month}`);
      ok(fileTry.status() === 403 && excelTry.status() === 403, `${role}: signed copy and attendance Excel are refused (${fileTry.status()}, ${excelTry.status()})`);
      await p.context().close();
    }
    const cust = await open("customer", "/portal", 1280);
    await cust.goto(`${BASE}/staff/hr`);
    const custFile = await cust.request.get(`${BASE}/staff/hr/discipline/${dAna}/file`, { maxRedirects: 0 });
    const custExcel = await cust.request.get(`${BASE}/api/hr/attendance?month=${month}`);
    ok(new URL(cust.url()).pathname !== "/staff/hr" && await cust.locator("[data-tab]").count() === 0 && [401, 403].includes(custFile.status()) && [401, 403].includes(custExcel.status()),
      `customer: no HR page, file or Excel (${new URL(cust.url()).pathname}, ${custFile.status()}, ${custExcel.status()})`);
    const anon = await (await newContext(browser)).newPage();
    const anonFile = await anon.request.get(`${BASE}/staff/hr/discipline/${dAna}/file`, { maxRedirects: 0 });
    ok([401, 403, 302, 307].includes(anonFile.status()) && !(anonFile.headers()["location"] ?? "").includes("/object/"), `not logged in: the signed copy is not given out (${anonFile.status()})`);

    // "View as": an Admin with Master Control can preview office staff, but not a person with HR access (HR, boss)
    db(`insert into app.user_permission_overrides (user_id, module, level, scope) select id, 'settings', 5, 'all' from app.profiles where email = 'test+admin@sunnyfoods.com.ph'`);
    const admin = await open("admin", "/staff", 1280);
    const viewAs = async (id) => { await admin.context().addCookies([{ name: "sf_view_as", value: id, url: BASE }]); await admin.goto(`${BASE}/staff`); return admin.locator("form.bg-gold").count(); };
    ok(await viewAs(OFFICE_LOGIN) === 1, "Admin with Master Control: preview of office staff works (the check below is real)");
    ok(await viewAs(HR_LOGIN) === 0, "Admin with Master Control: cannot preview the HR person");
    await admin.goto(`${BASE}/staff/hr/pay`);
    ok(new URL(admin.url()).pathname === "/staff/not-allowed", "Admin with Master Control: HR pages stay closed while trying to preview HR");
    ok(await viewAs(OWNER_LOGIN) === 0, "Admin with Master Control: cannot preview the boss");
    await admin.goto(`${BASE}/staff/hr`);
    ok(new URL(admin.url()).pathname === "/staff/not-allowed", "Admin with Master Control: HR pages stay closed while trying to preview the boss");

    // ------------------------------------------------------------------ guards
    ok(biggestPost > 0 && biggestPost < 1024 * 1024, `no save sent more than 1 MB through the app server (biggest: ${biggestPost} bytes); the 6 MB file went straight to file storage`);
    ok(errors.length === 0, `no page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
  } catch (e) {
    console.log("STOPPED:", e.message);
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
  console.log(failures() === 0 && !process.exitCode ? "\nT25 HR: ALL PASS" : `\nT25 HR: ${failures()} FAIL${process.exitCode ? " (stopped early)" : ""}`);
  if (failures()) process.exitCode = 1;
})();
