// v0.9.5 (Earvin, 2026-12-16): "fix the notification bell". The bell (and the staff orders list) joined the live
// connection while the page was still opening, before the person's login was loaded into it. The join was then
// anonymous, and the database refuses an anonymous request for notifications ("invalid column for filter user_id",
// 67 times a day in the real database log), so new notifications only showed at the next 30-second check and the
// new-order sound did not play.
// This test stands in for the live server: it reads what the page SENDS when it joins, and then answers like the
// live server does, to see a new notification reach the bell at once.
// LOCAL TEST COPY ONLY. Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t43_live_bell.cjs
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium, BASE, OUT, newContext, login, openExact, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t43 changes test data: run it on the local test copy only.");
const db = (sql) => execFileSync("psql", ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", "sf_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8" }).trim();
const OWNER = db("select id from app.profiles where email like 'test+owner@%'");
if (!/^[0-9a-f-]{36}$/.test(OWNER)) throw new Error("The boss test login was not found on this local copy.");
const FILTER = `user_id=eq.${OWNER}`;

// One message of the live connection, in either of its two formats: [join_ref, ref, topic, event, payload] or an object.
const read = (raw) => {
  try {
    const m = JSON.parse(String(raw));
    return Array.isArray(m) ? { join_ref: m[0], ref: m[1], topic: m[2], event: m[3], payload: m[4], list: true } : { ...m, list: false };
  } catch { return null; }
};
const write = (like, m) => JSON.stringify(like.list ? [m.join_ref ?? null, m.ref ?? null, m.topic, m.event, m.payload] : m);
const claims = (jwt) => { try { return JSON.parse(Buffer.from(String(jwt).split(".")[1], "base64url").toString()); } catch { return null; } };

/** Stands in for the live server on this page: keeps every join, answers it, and can push a new row to a topic. */
async function standIn(page) {
  const joins = [];   // { topic, payload, send, like }
  await page.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => {
    ws.onMessage((raw) => {
      const m = read(raw);
      if (!m) return;
      if (m.event === "phx_join") {
        joins.push({ topic: m.topic, payload: m.payload, like: m, send: (x) => ws.send(x) });
        const wanted = m.payload?.config?.postgres_changes ?? [];
        ws.send(write(m, { join_ref: m.join_ref, ref: m.ref, topic: m.topic, event: "phx_reply",
          payload: { status: "ok", response: { postgres_changes: wanted.map((w, i) => ({ ...w, id: 1000 + i })) } } }));
      } else if (m.event === "heartbeat" || m.event === "access_token" || m.event === "phx_leave") {
        ws.send(write(m, { join_ref: m.join_ref, ref: m.ref, topic: m.topic, event: "phx_reply", payload: { status: "ok", response: {} } }));
      }
    });
  });
  return joins;
}
const waitJoin = async (page, joins, topic) => {
  for (let i = 0; i < 100 && !joins.some((j) => j.topic === topic); i++) await page.waitForTimeout(200);   // up to 20 s, ends as soon as the join is seen
  return joins.find((j) => j.topic === topic);
};
const judgeJoin = (j, what) => {
  ok(Boolean(j), `${what}: the page joins the live connection`);
  if (!j) return;
  const c = claims(j.payload?.access_token);
  ok(c?.sub === OWNER && c?.role === "authenticated",
    `${what}: the join carries the person's login${c ? "" : ` (it carried ${j.payload?.access_token ? "something that is not a login" : "no login: anonymous"})`}`);
  const f = j.payload?.config?.postgres_changes ?? [];
  ok(f.length === 1 && f[0].schema === "app" && f[0].table === "notifications" && f[0].filter === FILTER && f[0].event === "INSERT",
    `${what}: it asks for this person's new notifications only`);
};

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    db(`update app.profiles set language = 'zh-Hans' where id = '${OWNER}'`);   // the reader's language is not the stored one
    db(`delete from app.notifications where user_id = '${OWNER}'`);
    const page = await (await newContext(browser)).newPage();
    page.on("pageerror", (e) => errors.push(`${e}`));
    page.on("console", (m) => { if (m.type() === "error" && /Live (notifications|orders)/.test(m.text())) errors.push(m.text()); });
    const joins = await standIn(page);
    await login(page, "owner", "/staff");

    // ---------------- A. the bell, on a page opened fresh ----------------
    await openExact(page, "/staff/settings");
    const bellJoin = await waitJoin(page, joins, `realtime:notif-${OWNER}`);
    judgeJoin(bellJoin, "Bell (page opened fresh)");

    // ---------------- B. a new notification reaches the bell at once (no 30-second wait), in the reader's language ----------------
    const badge = page.locator("header [data-unread]:visible");
    const unread = async () => (await badge.count()) ? Number(await badge.first().getAttribute("data-unread")) : 0;
    const before = await unread();
    ok(before === 0, `Bell starts with no unread notification (shows ${before})`);
    if (bellJoin) {
      // the row is saved first (as the database does), then the live server tells the page about it
      db(`select app.notify(p_user => '${OWNER}', p_kind => 'order_status', p_title => 'Order SF-T43: Packed', p_link => '/orders',
        p_data => jsonb_build_object('tk', 'order_status', 'v', jsonb_build_object('no', 'SF-T43', 'status', 'packed')))`);
      const row = JSON.parse(db(`select to_jsonb(n) from app.notifications n where user_id = '${OWNER}' and kind = 'order_status' order by created_at desc limit 1`));
      ok(row.title === "Order SF-T43: Packed", "The saved row holds the stored (English) text");
      bellJoin.send(write(bellJoin.like, { join_ref: null, ref: null, topic: bellJoin.topic, event: "postgres_changes",
        payload: { ids: [1000], data: { type: "INSERT", schema: "app", table: "notifications", commit_timestamp: row.created_at, errors: null,
          columns: Object.keys(row).map((name) => ({ name, type: name === "data" ? "jsonb" : "text" })), record: row } } }));
      await badge.first().waitFor({ timeout: 8000 }).catch(() => {});   // well under the 30-second check
      ok(await unread() === 1, `A new notification shows on the bell at once (unread: ${await unread()})`);
      await page.locator("header [data-bell]:visible").click();
      const item = page.locator('[data-notification="order_status"]:visible').first();
      await item.waitFor({ timeout: 8000 }).catch(() => {});
      const text = (await item.count()) ? await item.innerText() : "";
      ok(text.includes("订单 SF-T43：") && !text.includes("Packed"), `It shows in the reader's language, not as stored (got: ${text.split("\n")[0] || "nothing"})`);
      await page.screenshot({ path: path.join(OUT, "t43_live_bell.png"), fullPage: false });
      await page.locator("header [data-bell]:visible").click();
    }

    // ---------------- C. the staff orders list (it refreshes itself when a new order arrives) ----------------
    await openExact(page, "/staff/orders");
    judgeJoin(await waitJoin(page, joins, `realtime:orders-live-${OWNER}`), "Orders list");
    const again = joins.filter((j) => j.topic === `realtime:notif-${OWNER}`).pop();
    judgeJoin(again, "Bell (after opening another page)");

    ok(errors.length === 0, `No page errors${errors.length ? `: ${errors.join(" | ")}` : ""}`);
  } catch (e) {
    ok(false, `t43 stopped: ${e.message}`);
  } finally {
    db(`update app.profiles set language = 'en' where id = '${OWNER}'`);
    await browser.close();
  }
  console.log(failures() ? `t43: ${failures()} FAILED` : "t43: all passed");
  process.exit(failures() ? 1 : 0);
})();
