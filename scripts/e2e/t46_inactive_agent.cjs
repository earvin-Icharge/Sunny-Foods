// v0.9.8 (Earvin, 2026-12-17): "Stop Inactive agents too."
// Before: an agent set to Inactive kept the agent app read-only (he saw his pages, he changed nothing).
// Now: the agent app is closed for him at once; every address shows the closed page. Set back to Active, it
// opens again at once.
// The test sets the TEST agent to Inactive and back to Active through the boss's agent form, and puts the agent
// back as he was at the end, so it can run again.
// LOCAL TEST COPY ONLY (scripts/e2e/local/start.sh).
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t46_inactive_agent.cjs
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium, BASE, OUT, newContext, login, openExact, pageOpens, clickSave, fits360, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t46 changes an agent: run it on the local test copy only.");
const db = (sql) => execFileSync("psql", ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", "sf_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();

const TEST_AGENT = "a0000000-0000-0000-0000-0000000000a8";
const state = () => db(`select status || '|' || coalesce(last_working_day::text, '') || '|' || (portal_locked_at is not null) from app.agents where id = '${TEST_AGENT}'`);
if (state() !== "active||false") throw new Error(`The test agent is not active on this local copy (${state()}). Start a fresh local copy first.`);
const PAGES = ["/agent", "/agent/products", "/agent/customers", "/agent/orders", "/agent/commissions", "/agent/payouts", "/agent/account",
  "/agent/customers/new", "/agent/new-order", "/agent/invite"];
const restore = () => db(`update app.agents set status = 'active' where id = '${TEST_AGENT}'`);
/** Wait until the database shows the result of a save (the save itself is awaited with clickSave). */
async function until(sql, want, what) {
  let got = "";
  for (let i = 0; i < 40; i++) { got = db(sql); if (got === want) break; await new Promise((r) => setTimeout(r, 250)); }
  ok(got === want, `${what}${got === want ? "" : ` (database shows: ${got})`}`);
}
/** The boss changes the Status box of the agent form (Profile tab) and saves. */
async function setStatus(boss, value) {
  await openExact(boss, `/staff/agents/${TEST_AGENT}?tab=profile`);
  const box = boss.locator("select[data-agent-status]:visible");
  await box.waitFor({ timeout: 20000 });
  await box.selectOption(value);
  await clickSave(boss, boss.locator("form:has(select[data-agent-status]) button.btn-primary:visible"));
  await until(`select status from app.agents where id = '${TEST_AGENT}'`, value, `The boss saved the status: ${value}`);
}
/** The agent addresses that do NOT show only the closed page. */
async function stillOpen(agent) {
  const open = [];
  for (const p of PAGES) {
    await agent.goto(`${BASE}${p}`);
    await agent.locator("main:visible").first().waitFor({ timeout: 20000 });
    const closed = await agent.locator("main[data-agent-closed]:visible").count() === 1;
    const menu = await agent.locator('a[href^="/agent/"]:visible').count();
    if (!closed || menu > 0) open.push(`${p} (closed page: ${closed}, menu links: ${menu})`);
  }
  return open;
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
    ok((await stillOpen(agent)).length === PAGES.length, `Before: none of the ${PAGES.length} agent addresses shows the closed page (the check below is real)`);

    // ---------------- B. the boss sets him to Inactive in the agent form ----------------
    const boss = await (await newContext(browser)).newPage();
    boss.on("pageerror", (e) => errors.push(`boss: ${e}`));
    await login(boss, "owner", "/staff");
    await openExact(boss, `/staff/agents/${TEST_AGENT}?tab=profile`);
    const box = boss.locator("select[data-agent-status]:visible");
    await box.waitFor({ timeout: 20000 });
    ok(await box.inputValue() === "active", "Agent form: Status starts as Active");
    const hint = boss.locator("label:has(select[data-agent-status]) > span:last-child:visible");
    ok((await hint.innerText()).length > 40, "Agent form: the text under Status says that Inactive closes the agent app");
    await box.scrollIntoViewIfNeeded();
    ok(await fits360(boss), "Agent form fits 360 px");
    await boss.screenshot({ path: path.join(OUT, "t46_status_box.png"), fullPage: false });
    await setStatus(boss, "inactive");
    ok(state() === "inactive||false", "Inactive: nothing else is written in his record (no lock, no last working day)");

    // ---------------- C. every address shows only the closed page, at once ----------------
    const open = await stillOpen(agent);
    ok(open.length === 0, `Inactive: all ${PAGES.length} agent addresses show only the closed page${open.length ? " — still open: " + open.join("; ") : ""}`);
    await agent.goto(`${BASE}/agent`);
    const closedPage = agent.locator("main[data-agent-closed]:visible");
    await closedPage.waitFor({ timeout: 20000 });
    ok(await closedPage.locator("form button:visible").count() === 1, "Closed page: one button (sign out)");
    ok(await fits360(agent), "Closed page fits 360 px");
    await agent.screenshot({ path: path.join(OUT, "t46_agent_closed.png"), fullPage: false });

    // ---------------- D. a new login of the Inactive agent lands on the same closed page ----------------
    const again = await (await newContext(browser)).newPage();
    again.on("pageerror", (e) => errors.push(`agent (new login): ${e}`));
    await login(again, "agent", "/agent");
    await again.locator("main[data-agent-closed]:visible").waitFor({ timeout: 20000 });
    ok(true, "A new login of the Inactive agent lands on the closed page");

    // ---------------- E. the boss sets him back to Active: the agent app opens again at once ----------------
    await setStatus(boss, "active");
    await openExact(agent, "/agent/products");
    ok(await agent.locator("[data-agent-closed]").count() === 0 && await agent.locator('a[href="/agent/customers"]:visible').count() > 0,
      "Active again: the agent app opens again, without a new login");
    ok(await pageOpens(agent, "/agent/new-order"), "Active again: the New order page opens again");
  } catch (e) {
    ok(false, `t46 stopped: ${e.message}`);
  } finally {
    restore();
    ok(state() === "active||false", "The test agent is put back as he was");
    ok(errors.length === 0, `No page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
    await browser.close();
    console.log(failures() ? `${failures()} FAILED` : "ALL PASS");
    process.exit(failures() ? 1 : 0);
  }
})();
