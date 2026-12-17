// v0.9.7 (Earvin, 2026-12-17): "Resigned agents will no longer see any page as the account is stop."
// Before: after his last working day a resigned agent kept the agent app read-only for 60 days.
// Now: the agent app is closed for him as soon as the last working day is over; every address shows the closed
// page. On the last working day itself nothing changes.
// The test resigns the TEST agent through the boss's screen, moves the last working day back one day in the
// database (time cannot be clicked), and puts the agent back as he was at the end, so it can run again.
// LOCAL TEST COPY ONLY (scripts/e2e/local/start.sh).
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t45_resigned_agent.cjs
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium, BASE, OUT, newContext, login, loginInLanguage, openExact, pageOpens, clickSave, fits360, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t45 changes an agent: run it on the local test copy only.");
const db = (sql) => execFileSync("psql", ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", "sf_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();

const TEST_AGENT = "a0000000-0000-0000-0000-0000000000a8";
const state = () => db(`select status || '|' || coalesce(last_working_day::text, '') || '|' || (portal_locked_at is not null) from app.agents where id = '${TEST_AGENT}'`);
if (state() !== "active||false") throw new Error(`The test agent is not active on this local copy (${state()}). Start a fresh local copy first.`);
const NAME = db(`select name from app.agents where id = '${TEST_AGENT}'`);
const TODAY = db("select app.today()::text");
const CJK = /[一-鿿]/;
const PAGES = ["/agent", "/agent/products", "/agent/customers", "/agent/orders", "/agent/commissions", "/agent/payouts", "/agent/account",
  "/agent/customers/new", "/agent/new-order", "/agent/invite"];
/** Put the test agent back as he was (the settlement the resign box made is moved to the Trash). */
const restore = () => db(`update app.agents set status = 'active', referral_active = true, last_working_day = null, portal_locked_at = null where id = '${TEST_AGENT}';
  update app.agent_settlements set deleted_at = now() where agent_id = '${TEST_AGENT}' and deleted_at is null;
  update app.profiles set language = 'en' where email like 'test+agent@%';`);
/** Wait until the database shows the result of a save (the save itself is awaited with clickSave). */
async function until(sql, want, what) {
  let got = "";
  for (let i = 0; i < 40; i++) { got = db(sql); if (got === want) break; await new Promise((r) => setTimeout(r, 250)); }
  ok(got === want, `${what}${got === want ? "" : ` (database shows: ${got})`}`);
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    // ---------------- A. before: the agent uses his app ----------------
    const agent = await (await newContext(browser)).newPage();
    agent.on("pageerror", (e) => errors.push(`agent: ${e}`));
    await login(agent, "agent", "/agent");
    await openExact(agent, "/agent/products");
    ok(await agent.locator("[data-agent-closed]").count() === 0 && await agent.locator('a[href="/agent/customers"]:visible').count() > 0,
      "Before: the agent app opens for the test agent");
    ok(await pageOpens(agent, "/agent/new-order"), "Before: the New order page opens for the test agent");

    // ---------------- B. the boss marks him resigned; the last working day is today ----------------
    const boss = await (await newContext(browser)).newPage();
    boss.on("pageerror", (e) => errors.push(`boss: ${e}`));
    await login(boss, "owner", "/staff");
    await openExact(boss, `/staff/agents/${TEST_AGENT}`);
    await boss.locator("button[data-resign-open]:visible").click();
    const rbox = boss.locator("[data-resign-box]:visible");
    await rbox.waitFor({ timeout: 20000 });
    ok((await rbox.locator("[data-resign-help]").innerText()).length > 80, "Resign box: tells the boss that the agent app closes after the last working day");
    ok(await rbox.locator('input[type="date"]').inputValue() === TODAY, `Resign box: the last working day starts as today (${TODAY})`);
    ok(await rbox.locator("button[data-resign-go]").isDisabled(), "Resign box: the button waits until the agent's name is typed");
    ok(await fits360(boss), "Resign box fits 360 px");
    await boss.screenshot({ path: path.join(OUT, "t45_resign_box.png"), fullPage: false });
    await rbox.locator('input:not([type="date"])').fill(NAME);
    await Promise.all([
      boss.waitForURL((u) => u.pathname.startsWith(`/staff/agents/${TEST_AGENT}/settlement/`), { timeout: 20000 }),
      clickSave(boss, rbox.locator("button[data-resign-go]")),
    ]);
    await until(`select status || '|' || last_working_day || '|' || (portal_locked_at is not null) from app.agents where id = '${TEST_AGENT}'`,
      `resigned|${TODAY}|false`, "The agent is marked resigned with today as the last working day");

    // ---------------- C. on the last working day the pages still open (he can no longer order) ----------------
    await openExact(agent, "/agent/products");
    ok(await agent.locator("[data-agent-closed]").count() === 0 && await agent.locator('a[href="/agent/customers"]:visible').count() > 0,
      "Last working day: the agent app still opens");
    ok(!(await pageOpens(agent, "/agent/new-order")), "Last working day: the New order page no longer opens (not active any more)");

    // ---------------- D. the day after: every address shows the closed page, at once ----------------
    db(`update app.agents set last_working_day = app.today() - 1 where id = '${TEST_AGENT}'`);
    ok(state() === `resigned|${db("select (app.today() - 1)::text")}|false`, "The day after: the nightly job has not run, nothing is written in his record yet");
    const open = [];
    for (const p of PAGES) {
      await agent.goto(`${BASE}${p}`);
      await agent.locator("main:visible").first().waitFor({ timeout: 20000 });
      const closed = await agent.locator("main[data-agent-closed]:visible").count() === 1;
      const menu = await agent.locator('a[href^="/agent/"]:visible').count();
      if (!closed || menu > 0) open.push(`${p} (closed page: ${closed}, menu links: ${menu})`);
    }
    ok(open.length === 0, `The day after: all ${PAGES.length} agent addresses show only the closed page${open.length ? " — still open: " + open.join("; ") : ""}`);
    await agent.goto(`${BASE}/agent`);
    const closedPage = agent.locator("main[data-agent-closed]:visible");
    await closedPage.waitFor({ timeout: 20000 });
    ok(await closedPage.locator("form button:visible").count() === 1, "Closed page: one button (sign out)");
    ok(await fits360(agent), "Closed page fits 360 px");
    await agent.screenshot({ path: path.join(OUT, "t45_agent_closed.png"), fullPage: false });

    // ---------------- E. a new login lands on the same closed page; in Chinese ----------------
    // (the app takes the language at login, so the language is set first and the agent logs in again)
    const setLang = (role, lang) => db(`update app.profiles set language = '${lang}' where email like 'test+${role}@%'`);
    const again = await loginInLanguage(browser, "agent", "/agent", "zh-Hans", setLang);
    again.on("pageerror", (e) => errors.push(`agent (new login): ${e}`));
    const zh = again.locator("main[data-agent-closed]:visible");
    await zh.waitFor({ timeout: 20000 });
    ok(true, "A new login of the resigned agent lands on the closed page");
    const texts = [await zh.locator("h1").innerText(), (await zh.locator("p").innerText()).replace(/Sunny Foods/g, ""), await zh.locator("form button").innerText()];
    ok(texts.every((x) => CJK.test(x) && !/[A-Za-z]/.test(x)), `Closed page in Chinese: title, text and button (${texts.join(" | ")})`);
    await again.screenshot({ path: path.join(OUT, "t45_agent_closed_zh.png"), fullPage: false });

    // ---------------- F. the boss still sees the agent and the settlement ----------------
    await openExact(boss, `/staff/agents/${TEST_AGENT}`);
    ok(await boss.locator("button[data-resign-open]").count() === 0, "Boss: the agent's page still opens; 'Mark resigned' is gone for a resigned agent");
  } catch (e) {
    ok(false, `t45 stopped: ${e.message}`);
  } finally {
    restore();
    ok(state() === "active||false", "The test agent is put back as he was");
    ok(errors.length === 0, `No page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
    await browser.close();
    console.log(failures() ? `${failures()} FAILED` : "ALL PASS");
    process.exit(failures() ? 1 : 0);
  }
})();
