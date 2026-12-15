// What a visitor (nobody logged in) sees, at 360 px: the three login pages open, fit the phone screen,
// and the pages behind the login send a visitor to the right login page. Uses NO login, so it is safe
// on the test address and on the live address. Pictures go to $SF_E2E_DIR/shots/t28_*.png.
// Guard for lesson L-021 (repeat): pictures of public pages are taken with this script, never a one-off
// script; it waits only for things a person can see (":visible").
// Usage: SF_E2E_DIR=... node scripts/e2e/t28_visitor_pages.cjs
const path = require("path");
const { chromium, BASE, OUT, newContext, openExact, fits360, ok, failures } = require("./lib.cjs");

const LOGINS = [
  // [name, address, something only a person can see on that page]
  ["staff", "/staff/login", 'main input[type="email"]:visible'],
  ["agent", "/agent/login", 'main input[type="email"]:visible'],
  ["order", "/portal/login", "main :is(a, button):visible"],   // customer login offers buttons first; the password form is on ?password=1
];
const BEHIND = [
  ["/staff", "/staff/login"], ["/staff/hr/agent-checkins", "/staff/login"], ["/staff/agents", "/staff/login"],
  ["/agent", "/agent/login"], ["/portal", "/portal/login"],
];

(async () => {
  const browser = await chromium.launch();
  const c = await newContext(browser);
  const p = await c.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  for (const [name, at, seen] of LOGINS) {
    try {
      await openExact(p, at);
      await p.locator(seen).first().waitFor({ state: "visible", timeout: 20000 });
      ok(true, `${name} login page opens at ${at}`);
      ok(await fits360(p), `${name} login page fits a 360 px phone screen`);
      await p.screenshot({ path: path.join(OUT, `t28_${name}_login.png`), fullPage: true });
    } catch (e) { ok(false, `${name} login page: ${e.message.split("\n")[0]}`); }
  }
  for (const [at, want] of BEHIND) {
    await p.goto(`${BASE}${at}`);
    const got = new URL(p.url()).pathname;
    ok(got === want, `visitor at ${at} is sent to ${want} (got ${got})`);
  }
  ok(errors.length === 0, `no page errors (${errors.length})`);
  await browser.close();
  process.exit(failures() ? 1 : 0);
})();
