// G14 (rule #119): buttons that ask "are you sure?" must use the app's own box (ConfirmButton), never the
// browser's yes/no box (it can fail inside the Android app). Checks 4 of the 7 places: the box opens over the page,
// Cancel changes nothing, OK saves; a button that needs no question (unarchive) saves at once; no browser box ever opens.
// The guard in scripts/check-app-guards.mjs covers the code of all of them. LOCAL TEST COPY ONLY.
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t32_confirm_boxes.cjs
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium, BASE, OUT, newContext, login, openExact, clickSave, fits360, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t32 changes records: run it on the local test copy only.");
const db = (sql) => execFileSync("psql", ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", "sf_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();
if (db("select count(*) from app.customers where name like 'TEST T32 %'") !== "0") throw new Error("This local copy already has t32 rows. Start a fresh local copy first.");

const CUST = db("insert into app.customers (name, status) values ('TEST T32 Customer', 'approved') returning id").split("\n")[0];
const PEND = db("insert into app.customers (name, status) values ('TEST T32 Pending', 'pending') returning id").split("\n")[0];
const VOUCH = db("insert into app.vouchers (name, type) values ('TEST T32 Voucher', 'free_delivery') returning id").split("\n")[0];
const OFFICE = db("select id from app.profiles where email like 'test+office@%' and active");
if (!CUST || !PEND || !VOUCH || !OFFICE) throw new Error("t32 set-up rows were not made (customer, pending customer, voucher, test office login).");

const box = (p) => p.locator("[data-confirm-box]:visible");
const button = (p, name) => p.locator(`main [data-confirm-button="${name}"]:visible`);
let step = "";

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  let browserBoxes = 0;
  try {
    const p = await (await newContext(browser)).newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("dialog", (d) => { browserBoxes++; d.dismiss().catch(() => {}); });
    await login(p, "owner", "/staff");

    step = "1 suspend customer";
    await openExact(p, `/staff/customers/${CUST}`);
    await button(p, "suspend").click();
    await box(p).waitFor({ timeout: 10000 });
    ok(await fits360(p), "Question box fits 360 px");
    await p.screenshot({ path: path.join(OUT, "t32_confirm_box.png") });
    await box(p).locator("[data-confirm-cancel]").click();
    await box(p).waitFor({ state: "hidden", timeout: 10000 });
    ok(db(`select status from app.customers where id = '${CUST}'`) === "approved", "Suspend: Cancel closes the box and changes nothing");
    await button(p, "suspend").click();
    await clickSave(p, box(p).locator("[data-confirm-ok]"), { shot: "t32_confirm_box_saving.png" });   // a real double tap (lib.cjs), with a picture of the box while it saves
    ok(db(`select status from app.customers where id = '${CUST}'`) === "suspended", "Suspend: OK in the box saves (customer suspended)");
    // 2026-12-17: the box used to close at the first tap, and the second tap of a double tap then hit the bottom
    // menu under it and opened another page. The box now stays, switched off, until the save has ended.
    await box(p).waitFor({ state: "hidden", timeout: 10000 });
    ok(new URL(p.url()).pathname === `/staff/customers/${CUST}`, `Suspend: after a double tap on OK the person is still on the customer's page (${new URL(p.url()).pathname})`);

    step = "2 reject pending customer";
    await openExact(p, `/staff/customers/${PEND}`);
    await button(p, "reject").click();
    await box(p).waitFor({ timeout: 10000 });
    await p.keyboard.press("Escape");
    await box(p).waitFor({ state: "hidden", timeout: 10000 });
    ok(db(`select status from app.customers where id = '${PEND}'`) === "pending", "Reject: Escape closes the box and changes nothing");

    step = "3 archive voucher";
    await openExact(p, `/staff/vouchers/${VOUCH}`);
    await button(p, "archive").click();
    await clickSave(p, box(p).locator("[data-confirm-ok]"));
    ok(db(`select archived_at is not null from app.vouchers where id = '${VOUCH}'`) === "t", "Archive voucher: OK in the box saves");
    await clickSave(p, button(p, "archive"));   // now "Unarchive": no question, saves at once
    ok(db(`select archived_at is null from app.vouchers where id = '${VOUCH}'`) === "t", "Unarchive voucher: saves at once, no question");

    step = "4 deactivate staff login";
    await openExact(p, `/staff/settings/users/${OFFICE}`);
    await button(p, "deactivate").click();
    await box(p).waitFor({ timeout: 10000 });
    await box(p).locator("[data-confirm-cancel]").click();
    await box(p).waitFor({ state: "hidden", timeout: 10000 });
    ok(db(`select active from app.profiles where id = '${OFFICE}'`) === "t", "Deactivate: Cancel changes nothing (test office login still active)");
  } catch (e) {
    ok(false, `t32 stopped at step ${step || "?"}: ${e.message.split("\n")[0]}`);
  } finally {
    ok(browserBoxes === 0, `The browser's own yes/no box never opened (${browserBoxes})`);
    ok(errors.length === 0, `No page errors${errors.length ? ": " + errors.join(" | ") : ""}`);
    await browser.close();
    console.log(failures() ? `${failures()} FAILED` : "ALL PASS");
    process.exit(failures() ? 1 : 0);
  }
})();
