// Shared helpers for browser checks against the Vercel test address (lessons X-002, X-003, L-012, L-013, OH-007).
// Secrets stay OUT of git: set SF_E2E_DIR to a folder holding
//   bypass             – the Vercel "protection bypass for automation" value
//   test_accounts.json – [{ role, email, pw }] for the TEST logins only
// Screenshots go to $SF_E2E_DIR/shots.
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const DIR = process.env.SF_E2E_DIR;
if (!DIR || !fs.existsSync(path.join(DIR, "bypass"))) throw new Error("Set SF_E2E_DIR to the folder with 'bypass' and 'test_accounts.json' (kept outside git).");
const BASE = process.env.SF_E2E_BASE || "https://sunny-foods-git-build-v1-icharge1.vercel.app";
const bypass = fs.readFileSync(path.join(DIR, "bypass"), "utf8").trim();
// L-045: start.sh writes the placeholder "local" into a missing key file; it only works on the local copy
if (bypass === "local" && !/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error(`${DIR}/bypass holds the local placeholder, not the Vercel bypass key: this test cannot open ${BASE}.`);
const accounts = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(DIR, "test_accounts.json"), "utf8")).map((r) => [r.role, r]));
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
    extraHTTPHeaders: { "x-vercel-protection-bypass": bypass, "x-vercel-set-bypass-cookie": "true" },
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

/** Click a button that runs a Server Action and wait for the server's answer (never a pause). */
async function clickSave(page, locator, timeout = 20000) {
  await Promise.all([
    page.waitForResponse((r) => r.request().method() === "POST" && r.request().headers()["next-action"] !== undefined, { timeout }),
    locator.click(),
  ]);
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
 *  three ways: a Confirmed order shows only a "start packing" button, an order being packed shows its items, any
 *  other order shows "already packed". This clicks the start button when it is there and waits for the items;
 *  it stops with a clear message when the order shows neither. */
async function openPacking(page, orderId) {
  await openExact(page, `/staff/packing/${orderId}`);
  const items = page.locator("main section.card h2:visible").first();
  const begin = page.locator("main div.card.text-center button.btn-primary:visible").first();
  await items.or(begin).first().waitFor({ timeout: 20000 }).catch(() => {
    throw new Error(`openPacking: the packing screen of order ${orderId} shows no items and no start button (the order is not Confirmed or Packing, or this login may not pack)`);
  });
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

module.exports = { chromium, BASE, OUT, testAccount, newContext, login, loginInLanguage, openExact, pageOpens, openPacking, clickTo, clickSave, fits360, formLocked, localDb, preview, ok, failures };
