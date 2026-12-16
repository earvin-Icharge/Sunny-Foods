// v0.9.4 (Earvin, 2026-12-16): "in english should be access but still role is showing". In English, every screen that
// named a person's type "Role" says "Access", and a refused save from the database says "access" too.
// LOCAL TEST COPY ONLY (scripts/e2e/local/start.sh): it sets the boss test login's language to English.
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t42_english_access.cjs
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium, BASE, OUT, newContext, login, openExact, fits360, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t42 changes a test login: run it on the local test copy only.");
const db = (sql) => execFileSync("psql", ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", "sf_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();
const en = require("../../messages/en/masterControl.json");
const enSet = require("../../messages/en/settings.json");

const ROLE = /\broles?\b/i;
// what a person reads: the visible text plus button and field labels (not class names or code)
const visibleText = (page) => page.evaluate(() => {
  const parts = [document.title, document.body.innerText];
  for (const e of document.querySelectorAll("[placeholder],[aria-label],[title]")) parts.push(e.getAttribute("placeholder") ?? "", e.getAttribute("aria-label") ?? "", e.getAttribute("title") ?? "");
  return parts.join("\n");
});
const roleLines = (text) => text.split("\n").filter((l) => ROLE.test(l)).slice(0, 5);

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    db("update app.profiles set language = 'en' where email like 'test+owner@%'");
    ok(db("select language from app.profiles where email like 'test+owner@%'") === "en", "Boss test login uses English");
    const someone = db("select id from app.profiles where email like 'test+office@%'");
    if (!/^[0-9a-f-]{36}$/.test(someone)) throw new Error("The office test login was not found on this local copy.");

    const boss = await (await newContext(browser)).newPage();
    boss.on("pageerror", (e) => errors.push(`${e}`));
    await login(boss, "owner", "/staff");

    // ---------------- A. no "role" on the screens that had it ----------------
    const pages = ["/staff/settings", "/staff/settings/users", `/staff/settings/users/${someone}`, "/staff/signup-requests", "/staff/trash",
      "/staff/settings/master-control", "/staff/settings/master-control?tab=roles", "/staff/settings/master-control?tab=viewas", "/staff/settings/master-control?tab=history"];
    for (const p of pages) {
      await openExact(boss, p);
      await boss.locator("main :visible").first().waitFor({ timeout: 20000 });
      const left = roleLines(await visibleText(boss));
      ok(left.length === 0, `${p}: no "role" in English${left.length ? ` (found: ${left.join(" | ")})` : ""}`);
    }

    // ---------------- B. the new words are there ----------------
    await openExact(boss, "/staff/settings/master-control");
    const tabs = await boss.locator('main a[href^="?tab="]:visible').allInnerTexts();
    ok(tabs.includes(en.tab_matrix) && en.tab_matrix === "Access levels", `Master Control tab: "${en.tab_matrix}"`);
    ok(tabs.includes(en.tab_roles) && en.tab_roles === "Access", `Master Control tab: "${en.tab_roles}"`);
    ok(await fits360(boss), "Master Control fits 360 px");
    await boss.screenshot({ path: path.join(OUT, "t42_master_control_en.png"), fullPage: false });
    await openExact(boss, "/staff/settings/users");
    ok((await boss.locator("main th:visible").allInnerTexts()).some((x) => x.trim() === enSet.role) && enSet.role === "Access",
      `Users list column: "${enSet.role}"`);
    await boss.screenshot({ path: path.join(OUT, "t42_users_en.png"), fullPage: false });

    // ---------------- C. a refused save says "access" (the database writes "Role code: …") ----------------
    await openExact(boss, "/staff/settings/master-control?tab=roles");
    const card = boss.locator("main div.card:visible").filter({ has: boss.locator("select") }).last();
    await card.waitFor({ timeout: 20000 });
    const inputs = card.locator("input.input");
    await inputs.nth(0).fill("T42 test");
    await inputs.nth(1).fill("1ab");   // starts with a number: refused by the database
    await card.locator("button.btn-primary").click();
    const toast = boss.locator('[data-toast="error"]:visible').first();
    await toast.waitFor({ timeout: 20000 });
    const msg = (await toast.innerText()).trim();
    ok(/^Access code: 3–31/.test(msg) && !ROLE.test(msg), `Refused save says "access": "${msg}"`);
    ok(await inputs.nth(0).inputValue() === "T42 test", "Refused save keeps the typed name");
    ok(db("select count(*) from app.roles where key = '1ab'") === "0", "Nothing was saved");
    await boss.screenshot({ path: path.join(OUT, "t42_refused_en.png"), fullPage: false });

    ok(errors.length === 0, `No page errors${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  } catch (e) {
    ok(false, `t42 stopped: ${e.message}`);
  } finally {
    await browser.close();
  }
  console.log(failures() ? `t42: ${failures()} FAILED` : "t42: all passed");
  process.exit(failures() ? 1 : 0);
})();
