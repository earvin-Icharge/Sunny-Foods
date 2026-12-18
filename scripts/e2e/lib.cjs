// Shared helpers for browser checks against the Vercel test address (lessons X-002, X-003, L-012, L-013, OH-007).
// Secrets stay OUT of git: set SF_E2E_DIR to a folder holding
//   bypass             – the Vercel "protection bypass for automation" value
//   test_accounts.json – [{ role, email, pw }] for the TEST logins only
// Screenshots go to $SF_E2E_DIR/shots.
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const DIR = process.env.SF_E2E_DIR;
// Visitor mode (SF_E2E_VISITOR=1, 2026-12-18): public pages only (the shop before login, login pages). It sends no
// Vercel key and has no logins: login() stops at once. Safe on the test address, which uses the real database.
const VISITOR = process.env.SF_E2E_VISITOR === "1";
if (!DIR || (!VISITOR && !fs.existsSync(path.join(DIR, "bypass")))) throw new Error("Set SF_E2E_DIR to the folder with 'bypass' and 'test_accounts.json' (kept outside git), or SF_E2E_VISITOR=1 for public pages only.");
const BASE = process.env.SF_E2E_BASE || "https://sunny-foods-git-build-v1-icharge1.vercel.app";
const bypass = VISITOR ? "" : fs.readFileSync(path.join(DIR, "bypass"), "utf8").trim();
// L-045: start.sh writes the placeholder "local" into a missing key file; it only works on the local copy
if (bypass === "local" && !/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error(`${DIR}/bypass holds the local placeholder, not the Vercel bypass key: this test cannot open ${BASE}.`);
const accounts = VISITOR ? {} : Object.fromEntries(JSON.parse(fs.readFileSync(path.join(DIR, "test_accounts.json"), "utf8")).map((r) => [r.role, r]));
const OUT = path.join(DIR, "shots");
fs.mkdirSync(OUT, { recursive: true });

/** Guard (X-005): only TEST logins (test+…@) may be used by scripts. */
function testAccount(role) {
  const a = accounts[role];
  if (!a || !/^test\+/.test(a.email)) throw new Error(`No TEST login for role "${role}" – scripts never use real accounts.`);
  return a;
}

/** Phone-size context by default (360 px, rule OH-002/OH-010). */
async function newContext(browser, { width = 360, height = 780, ...more } = {}) {
  return browser.newContext({
    extraHTTPHeaders: VISITOR ? {} : { "x-vercel-protection-bypass": bypass, "x-vercel-set-bypass-cookie": "true" },
    viewport: { width, height }, deviceScaleFactor: 1,
    ...more,   // e.g. { geolocation: { latitude, longitude, accuracy }, permissions: ["geolocation"] } for the agent check-in
  });
}

async function login(page, role, area) {
  const a = testAccount(role);
  // customer login offers Google/Facebook/phone/email; the password form is on ?password=1
  await page.goto(`${BASE}${area}/login${area === "/portal" ? "?password=1" : ""}`);
  await page.fill('input[type="email"]', a.email);
  await page.fill('input[type="password"]', a.pw);
  await Promise.all([
    page.waitForURL((u) => !u.pathname.endsWith("/login"), { timeout: 30000 }),
    page.locator("main form button.btn-primary").first().click(),
  ]).catch(() => { throw new Error(`Login as ${role} did not leave the login page`); });
}

/** Guard (L-013): open a page by its exact address; stop the test if we land anywhere else. */
async function openExact(page, pathname) {
  await page.goto(`${BASE}${pathname}`);
  const got = new URL(page.url()).pathname;
  if (got !== pathname.split("?")[0]) throw new Error(`Expected to be on ${pathname} but landed on ${got}`);
  await page.locator("main").first().waitFor();
  return page;
}

/** Guard (OH-007): click and WAIT until the address is `pathname`; stop the test if it never arrives. */
async function clickTo(page, locator, pathname, timeout = 20000) {
  await Promise.all([page.waitForURL((u) => u.pathname === pathname, { timeout }), locator.click()])
    .catch(() => { throw new Error(`Clicked, but did not reach ${pathname} (still on ${new URL(page.url()).pathname})`); });
  return page;
}

/** A request that saves: a Server Action, or a write to the app's own /api (not a read, not the file storage). */
const isSave = (r) => r.method() !== "GET" && r.url().startsWith(BASE)
  && (r.headers()["next-action"] !== undefined || new URL(r.url()).pathname.startsWith("/api/"));

/** Guard (rule #67/#85 "saves are safe against double taps", 2026-12-17): a REAL double tap on something that saves.
 *  The first save is HELD on its way to the server, so the second tap always arrives while the first is still
 *  being saved (the worst case; no luck with timing). A third tap follows while it is still held.
 *  Answers { off, saves, what, where }:
 *    off   – the button was switched off (or gone) while the save was on its way
 *    saves – how many times the SAME save was sent (1 = safe). A save made of two different steps (ask for an
 *            upload link, then save) counts as 1: each step is counted by itself.
 *  Options: path – count only writes to this address of the app's API (a screen that also re-prices in the background);
 *           match – count only these requests (for the login service, which is not the app's own server);
 *           enter – a box of the form: press Enter twice in it instead of tapping the button twice.
 *           shot  – a file name: a picture of the screen while the save is on its way (in $SF_E2E_DIR/shots).
 *  Every double tap is written to $SF_E2E_DIR/double-tap.log (one line each). */
async function doubleTap(page, locator, { timeout = 20000, tail = 3000, path: only, match, enter, shot } = {}) {
  const what = await locator.evaluate((el) => el.outerHTML.slice(0, el.outerHTML.indexOf(">") + 1).replace(/\s+/g, " ").slice(0, 150));
  const where = new URL(page.url()).pathname;
  const mine = match ?? ((r) => isSave(r) && (!only || new URL(r.url()).pathname === only));
  const kind = (r) => r.headers()["next-action"] ?? `${r.method()} ${new URL(r.url()).pathname}`;
  const held = [], seen = {}; let open = false;
  const all = () => true;
  // counted where the browser SENDS the request (this runs before any wait for a request ends; counting inside the
  // gate below came too late: a second save was sent but not yet counted when the helper answered)
  const flights = [];   // every counted save, until its answer is complete
  const count = (rq) => {
    if (!mine(rq)) return;
    seen[kind(rq)] = (seen[kind(rq)] ?? 0) + 1;
    flights.push(rq.response().then((a) => a?.finished()).catch(() => {}));
  };
  const gate = async (route) => {
    if (!mine(route.request())) return route.fallback();
    if (open) return route.continue();
    held.push(route);
  };
  page.on("request", count);
  await page.route(all, gate);
  try {
    if (await locator.evaluate((el) => el.matches(":disabled"))) throw new Error(`doubleTap: the button is switched off before the tap: ${what} on ${where}`);
    const first = page.waitForRequest(mine, { timeout }).catch(() => null);
    if (enter) { await enter.press("Enter"); await enter.press("Enter"); }   // the keyboard way to send a form, twice
    else await locator.dblclick({ timeout });                               // two real taps, a few milliseconds apart
    const rq = await first;                                                 // the save is on its way (held)
    if (!rq) throw new Error(`doubleTap: the taps sent no save: ${what} on ${where}`);
    const state = (el) => !el.isConnected || el.matches(":disabled") || getComputedStyle(el).pointerEvents === "none" || el.getClientRects().length === 0;
    const off = await locator.evaluate(state, null, { timeout: 1500 }).catch(() => true);   // gone = cannot be tapped
    if (shot) {
      // a picture of the screen while the save is on its way. The "switched off" look fades in (a CSS transition):
      // wait until every fading on the page has ended, so the picture shows the look a person ends up seeing.
      await page.evaluate(() => Promise.all(document.getAnimations()
        .filter((a) => Number.isFinite(Number(a.effect?.getComputedTiming().endTime)))
        .map((a) => a.finished.then(() => null, () => null))));
      await page.screenshot({ path: path.join(OUT, shot) });
    }
    if (!off) await locator.click({ force: true, timeout: 1500 }).catch(() => {});          // a third tap while saving
    open = true;
    for (const r of held) await r.continue().catch(() => {});
    const answer = await rq.response().catch(() => null);
    if (answer) await answer.finished().catch(() => {});
    if (off) {
      // switched off: it comes back on (or goes away) only when every save this screen started has ended
      // (waitForFunction ends by itself after `tail`: a button that stays off for another reason, e.g. an emptied form, must not hold the test)
      const el = await locator.elementHandle({ timeout: 1500 }).catch(() => null);
      if (el) await page.waitForFunction((x) => !x.isConnected || !(x.matches(":disabled") || getComputedStyle(x).pointerEvents === "none" || x.getClientRects().length === 0),
        el, { timeout: tail }).catch(() => {});
    } else {
      // stayed on: a second save, if any, follows the first at once. Wait for the thing that must NOT come.
      if (Math.max(0, ...Object.values(seen)) < 2) await page.waitForRequest(mine, { timeout: tail }).catch(() => {});
      // let every save these taps started end before the test goes on (each one starts when the one before has ended)
      const limit = new Promise((done) => setTimeout(done, tail));
      for (let n = -1; n !== flights.length;) { n = flights.length; await Promise.race([Promise.all(flights), limit]); await page.evaluate(() => new Promise(requestAnimationFrame)).catch(() => {}); }
    }
    const saves = Math.max(0, ...Object.values(seen));
    const line = `${path.basename(require.main?.filename ?? "?")} | ${where} | ${what} | off while saving: ${off ? "yes" : "NO"} | same save sent: ${saves}`;
    fs.appendFileSync(path.join(DIR, "double-tap.log"), line + "\n");
    return { off, saves, what, where };
  } finally {
    page.off("request", count);
    await page.unroute(all, gate).catch(() => {});
    for (const r of held) await r.continue().catch(() => {});
  }
}

/** Guard (rule #67/#85, second half: "a unique key", 2026-12-18): the SAME save reaches the server more than once.
 *  The request the tap sends is taken on its way and sent to the server twice at the same instant, and a third
 *  time after both have ended (what a weak connection or a network box in between can do, however well the
 *  button is switched off). The page gets the first answer. The test then counts its rows: exactly 1 new row.
 *  Answers { answers: [status, status, status], what, where }. Options: path, match (as doubleTap).
 *  Every use is written to $SF_E2E_DIR/send-twice.log. */
async function sendTwice(page, locator, { timeout = 30000, path: only, match } = {}) {
  const what = await locator.evaluate((el) => el.outerHTML.slice(0, el.outerHTML.indexOf(">") + 1).replace(/\s+/g, " ").slice(0, 150));
  const where = new URL(page.url()).pathname;
  const mine = match ?? ((r) => isSave(r) && (!only || new URL(r.url()).pathname === only));
  const all = () => true;
  let taken = false, finish;
  const done = new Promise((r) => { finish = r; });
  const gate = async (route) => {
    if (taken || !mine(route.request())) return route.fallback();
    taken = true;
    try {
      const [a, b] = await Promise.all([route.fetch({ timeout }), route.fetch({ timeout })]);   // the same request, twice, at the same instant
      const c = await route.fetch({ timeout });                                                // and once more, after both have ended
      const answers = [a.status(), b.status(), c.status()];
      await route.fulfill({ response: a });
      finish({ answers });
    } catch (e) { await route.abort().catch(() => {}); finish({ error: String(e.message || e).split("\n")[0] }); }
  };
  await page.route(all, gate);
  let stop;
  try {
    if (await locator.evaluate((el) => el.matches(":disabled"))) throw new Error(`sendTwice: the button is switched off before the tap: ${what} on ${where}`);
    await locator.click({ timeout });
    const r = await Promise.race([done, new Promise((res) => { stop = setTimeout(() => res({ error: "the tap sent no save, or the server did not answer three times" }), timeout * 3); })]);
    if (r.error) throw new Error(`sendTwice: ${r.error}: ${what} on ${where}`);
    fs.appendFileSync(path.join(DIR, "send-twice.log"), `${path.basename(require.main?.filename ?? "?")} | ${where} | ${what} | sent 3 times, answers: ${r.answers.join(" ")}\n`);
    return { answers: r.answers, what, where };
  } finally {
    clearTimeout(stop);
    await page.unroute(all, gate).catch(() => {});
  }
}

/** The server saves, but its answer never reaches the phone (the connection drops). The person then sees that the
 *  save did not go through and taps again: the test does that second tap itself (a plain tap) and counts 1 new row.
 *  This helper does the first tap only: the request goes to the server, its answer is thrown away, and the page
 *  gets a broken connection. Answers the server's status for the save that was lost. */
async function loseAnswer(page, locator, { timeout = 30000, path: only, match } = {}) {
  const what = await locator.evaluate((el) => el.outerHTML.slice(0, el.outerHTML.indexOf(">") + 1).replace(/\s+/g, " ").slice(0, 150));
  const where = new URL(page.url()).pathname;
  const mine = match ?? ((r) => isSave(r) && (!only || new URL(r.url()).pathname === only));
  const all = () => true;
  let taken = false, finish;
  const done = new Promise((r) => { finish = r; });
  const gate = async (route) => {
    if (taken || !mine(route.request())) return route.fallback();
    taken = true;
    try {
      const a = await route.fetch({ timeout });      // the server has saved …
      await route.abort("connectionreset");          // … and the phone never hears of it
      finish({ status: a.status() });
    } catch (e) { await route.abort().catch(() => {}); finish({ error: String(e.message || e).split("\n")[0] }); }
  };
  await page.route(all, gate);
  let stop;
  try {
    await locator.click({ timeout });
    const r = await Promise.race([done, new Promise((res) => { stop = setTimeout(() => res({ error: "the tap sent no save" }), timeout * 2); })]);
    if (r.error) throw new Error(`loseAnswer: ${r.error}: ${what} on ${where}`);
    fs.appendFileSync(path.join(DIR, "send-twice.log"), `${path.basename(require.main?.filename ?? "?")} | ${where} | ${what} | answer lost (the server answered ${r.status})\n`);
    return { status: r.status, what, where };
  } finally {
    clearTimeout(stop);
    await page.unroute(all, gate).catch(() => {});
  }
}

/** Click a button that saves and wait for the server's answer (never a pause).
 *  Since 2026-12-17 the click is a REAL double tap (doubleTap above): the test fails when the two taps save twice.
 *  For a tick box or switch, where a second tap is a second choice, pass { once: true }. */
async function clickSave(page, locator, opts = {}) {
  const o = typeof opts === "number" ? { timeout: opts } : opts;
  if (o.once) {
    await Promise.all([page.waitForResponse((r) => isSave(r.request()), { timeout: o.timeout ?? 20000 }), locator.click()]);
    return;
  }
  const r = await doubleTap(page, locator, o);
  if (r.saves !== 1) ok(false, `a double tap sent the same save ${r.saves} times: ${r.what} on ${r.where}`);
}

/** Guard (L-042 repeat, 2026-12-17): the app takes a person's language at LOGIN (the NEXT_LOCALE cookie), not on
 *  each page. So: set the language first (setLang), then log in on a NEW context. Stops the test if the page
 *  language is not the one asked for. Returns the logged-in page. */
async function loginInLanguage(browser, role, area, lang, setLang) {
  setLang(role, lang);
  const page = await (await newContext(browser)).newPage();
  await login(page, role, area);
  const got = (await page.context().cookies()).find((c) => c.name === "NEXT_LOCALE")?.value;
  if (got !== lang) throw new Error(`Logged in as ${role}, but the page language is "${got}", not "${lang}"`);
  return page;
}

/** Guard (L-042 repeat 3, 2026-12-17): ask "can this person use this page?" by opening its address, NEVER by looking
 *  for its menu link (on a phone only the first 4 links are in the bottom bar; the others are inside the ☰ sheet).
 *  Answers true when the address stays, false when the app sends the person somewhere else. */
async function pageOpens(page, pathname) {
  await page.goto(`${BASE}${pathname}`);
  await page.locator("main:visible").first().waitFor({ timeout: 20000 });
  return new URL(page.url()).pathname === pathname;
}

/** Guard (L-042, repeat 5): open the packing screen of one order the way the warehouse does. The screen opens in
 *  four ways: a Confirmed order shows only a "start packing" button, or (0.12.0) the message that its packaging
 *  waits for the boss; an order being packed shows its items; any other order shows "already packed". This clicks
 *  the start button when it is there and waits for the items; it stops with a clear message when the order shows
 *  neither. { waits: true }: the test expects the "waits for the boss" message; answers that message. */
async function openPacking(page, orderId, { waits = false } = {}) {
  await openExact(page, `/staff/packing/${orderId}`);
  const items = page.locator("main section.card h2:visible").first();
  const begin = page.locator("main div.card.text-center button.btn-primary:visible").first();
  const wait = page.locator("[data-pk-waits]:visible").first();
  await items.or(begin).or(wait).first().waitFor({ timeout: 20000 }).catch(() => {
    throw new Error(`openPacking: the packing screen of order ${orderId} shows no items, no start button and no "waits for the boss" message (the order is not Confirmed or Packing, or this login may not pack)`);
  });
  if (await wait.count()) {
    if (waits) return wait;
    throw new Error(`openPacking: the packaging of order ${orderId} waits for the boss, so it cannot be packed yet`);
  }
  if (waits) throw new Error(`openPacking: order ${orderId} was expected to wait for the boss, but its packing screen does not say so`);
  if (await items.count() === 0) { await begin.click(); await items.waitFor({ timeout: 20000 }); }
  return items;
}

const fits360 = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

/** Guard (L-033): "this form cannot be changed" = every box in it is switched off AND it has no Save button.
 *  Ask the boxes themselves; Playwright's isDisabled() answers false for the group box (fieldset) around them. */
const formLocked = (form) => form.evaluate((f) => {
  const boxes = [...f.querySelectorAll("input:not([type=hidden]), select, textarea")];
  return boxes.length > 0 && boxes.every((b) => b.matches(":disabled")) && f.querySelectorAll("button:not([type=button]):not(:disabled)").length === 0;
});

/** A picture for a preview page for Earvin: the phone screen (360 px) with `target` just under the app's top bar. */
async function preview(page, target, file, height = 780) {
  await page.setViewportSize({ width: 360, height });
  await target.evaluate((el) => window.scrollTo(0, Math.max(0, el.getBoundingClientRect().top + window.scrollY - 96)));
  await page.screenshot({ path: path.join(OUT, file), fullPage: false });
  await page.setViewportSize({ width: 360, height: 780 });
}

/** LOCAL TEST COPY ONLY. SQL helpers for tests that must act as a TEST login in the database itself
 *  (guard, lesson L-042 repeat 4: one proven helper instead of a new one per test).
 *  sql(q): runs as the database owner, answers the text.
 *  sqlAs(user, q): runs as that login with that person's access, keeps the result, answers the LAST RESULT LINE
 *    (quiet mode: psql does not add its own words BEGIN / COMMIT to the answer); "" when the query answers nothing.
 *  sqlTried(user, q): tries it and undoes it; answers the database's refusal, or "" when it was let through. */
function localDb(name = "sf_e2e") {
  if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("localDb is for the local test copy only.");
  const { execFileSync } = require("child_process");
  const args = ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", name, "-At", "-q", "-v", "ON_ERROR_STOP=1", "-c"];
  const who = (user) => `set local role authenticated; select set_config('request.jwt.claims', '{"sub":"${user}"}', true)`;
  const sql = (q) => execFileSync("psql", [...args, q], { encoding: "utf8" }).trim();
  const sqlAs = (user, q) => {
    const lines = sql(`begin; ${who(user)}; ${q}; commit;`).split("\n");
    if (!lines[0].includes(user)) throw new Error(`sqlAs: unexpected answer from the database: ${lines.join(" / ").slice(0, 200)}`);
    return lines.length > 1 ? lines[lines.length - 1] : "";   // one line only = the query itself answered nothing (a function without a result)
  };
  const sqlTried = (user, q) => {
    try { execFileSync("psql", [...args, `begin; ${who(user)}; ${q}; rollback;`], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); return ""; }
    catch (e) { return String(e.stderr || e.message); }
  };
  return { sql, sqlAs, sqlTried };
}

let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? "PASS" : "FAIL"} ${msg}`); if (!cond) fails++; };
const failures = () => fails;

module.exports = { chromium, BASE, OUT, testAccount, newContext, login, loginInLanguage, openExact, pageOpens, openPacking, clickTo, clickSave, doubleTap, sendTwice, loseAnswer, isSave, fits360, formLocked, localDb, preview, ok, failures };
