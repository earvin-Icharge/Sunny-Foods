// Pictures and checks of the screens changed for the language fix (L-048), in Chinese, at phone size (360 px):
// the change history (field names, yes/no), Master Control history, the "Back" link, the browser tab title,
// the agent's check-in times. Run after t25–t37 on the same local copy (it uses their rows).
// LOCAL TEST COPY ONLY. Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t38_zh_pictures.cjs
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium, BASE, OUT, newContext, login, openExact, fits360, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t38 changes test data: run it on the local test copy only.");
const db = (sql) => execFileSync("psql", ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", "sf_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();
const zhBack = require("../../messages/zh-Hans/common.json").back;
const CJK = /[一-鿿]/;

async function look(page, name, pathname) {
  await openExact(page, pathname);
  await page.locator("main h1:visible").first().waitFor();
  // a detail page may show only the brand name; besides the brand and "HR" (kept as is, as in t37), the tab title is Chinese
  const title = await page.title();
  ok(!/[A-Za-z]/.test(title.replace(/Sunny Foods|\bHR\b/g, "")), `${name}: no English in the browser tab title ("${title}")`);
  ok(await fits360(page), `${name}: fits a 360 px screen`);
  return page;
}

(async () => {
  const browser = await chromium.launch();
  const setLang = (role, lang) => db(`update app.profiles set language = '${lang}' where email like 'test+${role}@%'`);
  try {
    setLang("owner", "zh-Hans"); setLang("agent", "zh-Hans");
    const page = await (await newContext(browser)).newPage();
    await login(page, "owner", "/staff");

    // 1. Change history of a customer: field names and yes/no in Chinese
    const cust = db("select record_id from app.audit_log where table_name = 'customers' and action = 'update' and array_length(changed_fields, 1) > 0 order by at desc limit 1");
    ok(Boolean(cust), "A customer with a change history exists (made by t30)");
    if (cust) {
      await look(page, "Customer page", `/staff/customers/${cust}`);
      await page.locator("details summary:visible").last().click();
      const first = page.locator("li[data-field]:visible").first();
      await first.waitFor();
      const field = await first.getAttribute("data-field");
      const text = await first.innerText();
      ok(CJK.test(text.split(":")[0]) && !text.startsWith(field), `History shows the field "${field}" by its Chinese name ("${text.split(":")[0]}")`);
      const back = await page.locator("main a:visible", { hasText: "←" }).first().innerText();
      ok(back.includes(zhBack), `Back link in Chinese ("${back}")`);
      await page.screenshot({ path: path.join(OUT, "t38_customer_history_zh.png"), fullPage: true });
    }

    // 2. Master Control history (access changes)
    await look(page, "Master Control history", "/staff/settings/master-control?tab=history");
    const mc = page.locator("li[data-field]:visible");
    if (await mc.count()) {
      const t = await mc.first().innerText();
      ok(CJK.test(t.split(":")[0]), `Master Control history field name in Chinese ("${t.split(":")[0]}")`);
    } else console.log("NOTE Master Control history has no field changes on this copy (nothing to check)");
    await page.screenshot({ path: path.join(OUT, "t38_master_control_history_zh.png"), fullPage: true });

    // 3. Salary list and What's new (tab titles, no developer note)
    await look(page, "Salary list", "/staff/hr/payroll");
    await page.screenshot({ path: path.join(OUT, "t38_payroll_zh.png"), fullPage: true });
    await look(page, "What's new", "/staff/settings/changelog");
    ok(!(await page.locator("main").innerText()).includes("[critical]"), "What's new: the note for developers is not shown");
    {
      // the notes come from messages/zh-Hans/changelog.md: its first point must be on the page, and no English point
      const zhNotes = fs.readFileSync(path.join(__dirname, "../../messages/zh-Hans/changelog.md"), "utf8");
      const enNotes = fs.readFileSync(path.join(__dirname, "../../CHANGELOG.md"), "utf8");
      const first = (md) => md.split("\n").find((l) => l.startsWith("- ")).slice(2, 40);
      const notes = await page.locator("[data-notes]").innerText();
      ok(notes.includes(first(zhNotes)), `What's new notes in Chinese ("${first(zhNotes)}…")`);
      ok(!notes.includes(first(enNotes)), "What's new: the English notes are not shown");
    }
    await page.screenshot({ path: path.join(OUT, "t38_whats_new_zh.png") });

    // 4. Check-in times in Chinese (HR list and the agent's home page)
    await look(page, "Agent check-ins", "/staff/hr/agent-checkins");
    const inTimes = await page.locator("[data-in]:visible").allInnerTexts();
    // Simplified Chinese writes the 24-hour clock (18:05); English writes 6:05 PM
    if (inTimes.length) ok(inTimes.every((x) => /\d{1,2}:\d{2}/.test(x) && !/\b[AP]M\b/.test(x)), `Check-in times in Chinese style ("${inTimes[0]}")`);
    else console.log("NOTE no check-ins on this day on this copy (times not checked)");
    await page.screenshot({ path: path.join(OUT, "t38_checkins_zh.png"), fullPage: true });

    const ag = await (await newContext(browser)).newPage();
    await login(ag, "agent", "/agent");
    await look(ag, "Agent home", "/agent");
    const body = await ag.locator("main").innerText();
    ok(!/\b\d{1,2}:\d{2}\s?[AP]M\b/.test(body), "Agent home: no English AM/PM times");
    await ag.screenshot({ path: path.join(OUT, "t38_agent_home_zh.png"), fullPage: true });
  } catch (e) {
    ok(false, `t38 stopped: ${e.message.split("\n")[0]}`);
  } finally {
    setLang("owner", "en"); setLang("agent", "en");
    await browser.close();
  }
  console.log(failures() ? `t38: ${failures()} failed` : "t38: all passed");
  process.exit(failures() ? 1 : 0);
})();
