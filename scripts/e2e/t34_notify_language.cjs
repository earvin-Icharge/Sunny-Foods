// Notifications in each person's own language (Earvin, 2026-12-15: "notification title is not in mandarin").
// A real database job makes the notification (low stock), the boss's language is Chinese, and the bell must show
// the Chinese title; the same notification shows in English for an English reader. Order status words are
// translated too, and a notification saved before migration 0031 (no text key) keeps its own text.
// LOCAL TEST COPY ONLY. Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t34_notify_language.cjs
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium, BASE, OUT, newContext, login, openExact, fits360, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t34 changes test data: run it on the local test copy only.");
const db = (sql) => execFileSync("psql", ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", "sf_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();
const OWNER = db("select id from app.profiles where email like 'test+owner@%'");
const PRODUCT = db("select id from app.products where active and deleted_at is null order by name limit 1");
const NAME = db(`select name from app.products where id = '${PRODUCT}'`);
if (!OWNER || !PRODUCT) throw new Error("The test boss login or a product is missing on this copy.");
const OLD_LEVEL = db(`select low_stock_level from app.products where id = '${PRODUCT}'`);
let step = "";

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    step = "set-up";
    // the job sends one alert per product per 20 hours (to all staff), so clear this product's earlier alert first
    db(`delete from app.notifications where user_id = '${OWNER}' or data->>'key' = 'p:${PRODUCT}'`);
    // a real job makes the notification: the product's alert level above any stock
    db(`update app.products set low_stock_level = 999999 where id = '${PRODUCT}'`);
    db("select app.job_stock_alerts()");
    ok(db(`select count(*) from app.notifications where user_id = '${OWNER}' and kind = 'low_stock' and data->>'tk' = 'low_stock'`) === "1",
      "The stock job saved the notification with its text key");
    // order status words come from the status texts; an old notification (no key) keeps its text
    db(`select app.notify(p_user => '${OWNER}', p_kind => 'order_status', p_title => 'Order SF-T34: Packed', p_link => '/orders',
          p_data => jsonb_build_object('tk', 'order_status', 'v', jsonb_build_object('no', 'SF-T34', 'status', 'packed')))`);
    db(`select app.notify(p_user => '${OWNER}', p_kind => 'old_kind', p_title => 'Saved before 0031', p_link => '/orders')`);
    db(`update app.profiles set language = 'zh-Hans' where id = '${OWNER}'`);

    step = "Chinese";
    const p = await (await newContext(browser)).newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    await login(p, "owner", "/staff");   // login sets the language from the profile, as for Earvin
    await openExact(p, "/staff");
    // what the bell is given (this part works on old screens too, so the test can be watched failing there)
    const list = await (await p.request.get(`${BASE}/api/notifications`)).json();
    const lowItem = (list.items || []).find((i) => i.kind === "low_stock");
    ok(Boolean(lowItem) && lowItem.title === `库存不足：${NAME}`, `The app gives the low stock title in Chinese (got: ${lowItem ? lowItem.title : "nothing"})`);
    step = "Chinese bell";
    await p.locator("header [data-bell]:visible").click();
    const low = p.locator('[data-notification="low_stock"]:visible').first();
    await low.waitFor({ timeout: 15000 });
    const lowText = await low.innerText();
    ok(lowText.includes(`库存不足：${NAME}`), "Low stock title in Chinese (库存不足)");
    ok(!lowText.includes("Low stock"), "No English left in the Chinese title");
    const st = await p.locator('[data-notification="order_status"]:visible').first().innerText();
    ok(st.includes("订单 SF-T34：") && !st.includes("Packed"), "Order status word in Chinese too");
    ok((await p.locator('[data-notification="old_kind"]:visible').first().innerText()).includes("Saved before 0031"),
      "A notification saved without a key keeps its own text");
    ok(await fits360(p), "Bell list fits a 360 px screen");
    await p.screenshot({ path: path.join(OUT, "t34_bell_chinese.png") });

    step = "English";
    db(`update app.profiles set language = 'en' where id = '${OWNER}'`);
    const e = await (await newContext(browser)).newPage();
    await login(e, "owner", "/staff");
    await openExact(e, "/staff");
    await e.locator("header [data-bell]:visible").click();
    const lowEn = e.locator('[data-notification="low_stock"]:visible').first();
    await lowEn.waitFor({ timeout: 15000 });
    ok((await lowEn.innerText()).includes(`Low stock: ${NAME}`), "The same notification in English for an English reader");
    ok((await e.locator('[data-notification="order_status"]:visible').first().innerText()).includes("Order SF-T34: Packed"), "Status in English");
    ok(errors.length === 0, `No page errors (${errors.join(" | ") || "none"})`);
  } catch (err) {
    ok(false, `stopped at step "${step}": ${err.message.split("\n")[0]}`);
  } finally {
    db(`update app.products set low_stock_level = ${OLD_LEVEL || 0} where id = '${PRODUCT}'`);
    db(`update app.profiles set language = 'en' where id = '${OWNER}'`);
    await browser.close();
    if (failures()) process.exitCode = 1;
    console.log(failures() ? `t34: ${failures()} FAILED` : "t34: all passed");
  }
})();
