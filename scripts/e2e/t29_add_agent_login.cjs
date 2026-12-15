// The boss adds an agent by hand (staff app > Agents > Add agent) with a login; the new agent then logs in at the
// agent app, must set a new password first, and lands on his home page with the Check in button.
// LOCAL TEST COPY ONLY (scripts/e2e/local/start.sh). The temporary password on the screen is never read or printed.
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t29_add_agent_login.cjs
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium, BASE, OUT, testAccount, newContext, login, openExact, clickTo, clickSave, fits360, ok, failures } = require("./lib.cjs");
// Two old faults this test found on 2026-12-15 (gaps G12 and G13) were fixed in v0.8.0 with Earvin's OK; both are real checks now.
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t29 makes an agent and a login: run it on the local test copy only.");
const db = (sql) => execFileSync("psql", ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", "sf_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();
const EMAIL = "test+newagent@example.com";   // agents may use any email address
const NAME = "TEST New Agent";
if (db(`select count(*) from app.agents where email = '${EMAIL}'`) !== "0") throw new Error("The test agent is already there. Start a fresh local copy first.");

let boss = null;
(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    // ---------------- A. the boss adds the agent ----------------
    boss = await (await newContext(browser)).newPage();
    boss.on("pageerror", (e) => errors.push(`boss: ${e}`));
    await login(boss, "owner", "/staff");
    await openExact(boss, "/staff/agents");
    await clickTo(boss, boss.locator('main a[href="/staff/agents/new"]').first(), "/staff/agents/new");
    const form = boss.locator("main form", { has: boss.locator('input[name="name"]') });
    await form.locator('input[name="name"]').waitFor();
    // the form as it opens (the steps given to Earvin are written from this, lesson L-035)
    const start = await form.evaluate((f) => ({
      name: f.querySelector('[name="name"]').value, email: f.querySelector('[name="email"]').value,
      type: f.querySelector('[name="type"]').value, role: f.querySelector('[name="role_key"]').value,
      code: f.querySelector('[name="referral_code"]').value, rate: f.querySelector('[name="default_rate"]')?.value ?? null,
      rateKind: f.querySelector('[name="default_rate_kind"]')?.value ?? null,
      login: f.querySelector('[name="create_login"]')?.checked ?? null, mine: f.querySelector('[name="own_record"]')?.checked ?? null,
    }));
    ok(start.name === "" && start.email === "" && start.code === "", "Add agent opens with Name, Email and Referral code empty");
    ok(start.type === "agent" && start.role === "agent", `Type and Access role start as Agent (${start.type}, ${start.role})`);
    ok(start.rateKind === "percent" && start.rate === "0", `Default commission starts as % with rate 0 (${start.rateKind}, ${start.rate})`);
    ok(start.login === true && start.mine === false, "'Create agent-portal login' is already ticked; 'This agent is me' is not");
    ok(await fits360(boss), "Add agent form fits 360 px");

    // with the login box ticked, an email is needed: clear message, nothing saved
    await form.locator('input[name="name"]').fill(NAME);
    await clickSave(boss, form.locator("button.btn-primary"));
    await boss.locator("div.fixed.inset-x-0 div.bg-st-problem:visible").first().waitFor({ timeout: 20000 });   // the app's own red message
    ok(db(`select count(*) from app.agents where name = '${NAME}'`) === "0", "No email: a message is shown and no agent is saved");

    // what he typed must still be there after a refused save (he should only have to add the email)
    const kept = await form.locator('input[name="name"]').inputValue();
    ok(kept === NAME, `After a refused save the typed name is still in the form (G12; it is "${kept}")`);
    // the code is made from the first word of the name; when another agent already has it, the app adds -2
    const CODE = db("select count(*) from app.agents where referral_code = 'AG-TEST'") === "0" ? "AG-TEST" : "AG-TEST-2";
    await form.locator('input[name="email"]').fill(EMAIL);
    await form.locator('input[name="default_rate"]').fill("5");
    await clickSave(boss, form.locator("button.btn-primary"));
    // the result itself: the box with the email and the temporary password (not read), or the app's red message
    await boss.locator("main div.font-mono, div.fixed.inset-x-0 div.bg-st-problem").first().waitFor({ timeout: 20000 });
    if (await boss.locator("main div.font-mono").count() === 0) throw new Error(`Save refused: ${await boss.locator("div.fixed.inset-x-0 div.bg-st-problem").last().innerText()}`);
    ok(await fits360(boss), "'Login created' card fits 360 px");
    await boss.locator("main div.font-mono").evaluate((el) => { el.textContent = "(email and temporary password: hidden in this picture)"; });
    await boss.screenshot({ path: path.join(OUT, "t29_login_created.png"), fullPage: true });
    const row = db(`select a.id || '|' || a.referral_code || '|' || a.default_rate || '|' || a.status || '|' || p.role_key || '|' || p.must_change_password || '|' || (p.agent_id = a.id)
      from app.agents a join app.profiles p on p.id = a.profile_id where a.email = '${EMAIL}'`);
    const [agentId, ...rest] = row.split("|");
    ok(/^[0-9a-f-]{36}$/.test(agentId) && new RegExp(`^${CODE}\\|5(\\.0+)?\\|active\\|agent\\|true\\|true$`).test(rest.join("|")),
      `Agent saved with a login: code ${CODE} made from the name (unique), rate 5, active, role agent, must change the password (${rest.join("|")})`);
    ok(db(`select count(*) from auth.users u join app.profiles p on p.id = u.id where p.agent_id = '${agentId}'`) === "1", "The login itself was made and linked to the agent");
    await clickTo(boss, boss.locator("main .card button.btn-primary"), `/staff/agents/${agentId}`);
    ok((await boss.locator("main h1").first().innerText()).includes(NAME), "'Open agent' opens the new agent's page");
    ok(await boss.locator("[data-create-login]").count() === 0, "The agent page offers no second login");
    await openExact(boss, "/staff/agents");
    ok(await boss.locator(`main a[href="/staff/agents/${agentId}"]`).count() >= 1, "The new agent is in the agents list");

    // ---------------- B. the new agent logs in ----------------
    const pw = testAccount("agent").pw;   // the stand-in login server knows one password for every test login
    const agent = await (await newContext(browser, { geolocation: { latitude: 14.5547, longitude: 121.0244, accuracy: 10 }, permissions: ["geolocation"] })).newPage();
    agent.on("pageerror", (e) => errors.push(`agent: ${e}`));
    await openExact(agent, "/agent/login");
    await agent.fill('input[type="email"]', EMAIL);
    await agent.fill('input[type="password"]', pw);
    await clickTo(agent, agent.locator("main form button.btn-primary").first(), "/agent/reset-password");
    ok(true, "New agent: the first login goes to 'set a new password'");
    await agent.goto(`${BASE}/agent`);
    ok(new URL(agent.url()).pathname === "/agent/reset-password" && await agent.locator("[data-checkin-btn]").count() === 0,
      `New agent: typing the home address goes back to 'set a new password' (G13; he is at ${new URL(agent.url()).pathname})`);
    await agent.goto(`${BASE}/agent/customers`);
    ok(new URL(agent.url()).pathname === "/agent/reset-password", "New agent: no other page opens before the new password is set");
    const feed = await agent.request.get(`${BASE}/api/notifications`);
    ok(feed.status() === 401, `New agent: no data is given before the new password is set (notifications answered ${feed.status()})`);
    await openExact(agent, "/agent/reset-password");
    const pws = agent.locator('main form input[type="password"]');
    await pws.nth(0).fill(pw); await pws.nth(1).fill(pw);
    await clickTo(agent, agent.locator("main form button.btn-primary"), "/agent");
    await agent.locator('[data-checkin-btn="in"]:visible').waitFor({ timeout: 20000 });
    ok((await agent.locator("main h1").first().innerText()).includes(NAME), "New agent: home page with his own name");
    ok(db(`select must_change_password from app.profiles where agent_id = '${agentId}'`) === "f", "New agent: the 'must change password' mark is cleared");
    ok(await fits360(agent), "New agent home page fits 360 px");
    await agent.screenshot({ path: path.join(OUT, "t29_new_agent_home.png"), fullPage: true });
    // he can check in at once
    await agent.locator('[data-checkin-btn="in"]').click();
    await agent.locator('[data-checkin-state="in"] [data-checkin-btn="out"]').waitFor({ timeout: 30000 });
    ok(db(`select count(*) from app.agent_checkins where agent_id = '${agentId}' and in_accuracy_m = 10`) === "1", "New agent: check in saved for his own agent record");
    // and he is kept out of the staff app
    await agent.goto(`${BASE}/staff`);
    ok(!/^\/staff(\/(?!login|not-allowed).*)?$/.test(new URL(agent.url()).pathname) || new URL(agent.url()).pathname.includes("not-allowed") || new URL(agent.url()).pathname.endsWith("/login"),
      `New agent: cannot open the staff app (sent to ${new URL(agent.url()).pathname})`);

    // ---------------- C. the same email cannot be used twice ----------------
    await openExact(boss, "/staff/agents/new");
    const form2 = boss.locator("main form", { has: boss.locator('input[name="name"]') });
    await form2.locator('input[name="name"]').fill("TEST Twin Agent");
    await form2.locator('input[name="email"]').fill(EMAIL);
    await clickSave(boss, form2.locator("button.btn-primary"));
    await boss.locator("div.fixed.inset-x-0 div.bg-st-problem:visible").first().waitFor({ timeout: 20000 });   // the app's own red message
    ok(db("select count(*) from app.agents where name = 'TEST Twin Agent'") === "0", "Same email again: a message is shown, no second agent and no half-made record");

    ok(errors.length === 0, `No page errors (${errors.join(" | ") || "none"})`);
  } catch (e) {
    console.log("STOPPED:", e.message.split("\n")[0]);
    if (boss) {   // what the boss saw when it stopped (main text only; the temporary password box is never on screen here)
      await boss.screenshot({ path: path.join(OUT, "t29_stopped.png"), fullPage: true }).catch(() => {});
      console.log("Boss page at stop:", (await boss.locator("main").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 300));
      console.log("Messages at stop:", (await boss.locator("div.fixed.inset-x-0").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 300));
    }
    process.exitCode = 1;
  } finally {
    await browser.close();
  }
  console.log(failures() === 0 && !process.exitCode ? "\nT29 ADD AGENT WITH LOGIN: ALL PASS" : `\nT29 ADD AGENT WITH LOGIN: ${failures()} FAIL${process.exitCode ? " (stopped early)" : ""}`);
  if (failures()) process.exitCode = 1;
})();
