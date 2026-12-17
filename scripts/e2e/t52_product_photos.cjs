// v0.11.0 (Earvin, 2026-12-17): "Cooked Yakiniku pictures and slabs are in. Use these pictures instead but don't delete
// the old one just save it cause the boss might want to use the raw one instead. There should be options in the
// product page to choose pictures."
// A product keeps every photo it has shown; the product page shows them all and one is "In use". This test, on one product:
//   boss:      adds photo A, then photo B (6 MB): B is in use, A stays saved; the staff list shows B; "Use this photo"
//              goes back to A; Undo goes back to B; wrong kind of file and a file above 10 MB are refused; a file that
//              never arrived and a file that is not a photo are refused (the not-a-photo file is removed from storage);
//              the edit form has no single photo box any more, the new-product form still has one
//   office:    chooses a photo
//   warehouse: sees the saved photos, has no button
//   customer:  the shop shows the photo that is in use
//   Chinese:   the new part has no English left
// and no save sends more than 1 MB through the app server (lesson L-031: files go straight to file storage).
// The product's photo is put back at the end; the test's saved photos go to the Trash state (nothing is hard-deleted).
// LOCAL TEST COPY ONLY (scripts/e2e/local/start.sh).
// Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t52_product_photos.cjs
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const { chromium, BASE, newContext, login, openExact, fits360, localDb, preview, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t52 adds photos to a product: run it on the local test copy only.");
const { sql: db } = localDb();
const FILES = path.join(process.env.SF_E2E_DIR, "files", "product-photos");

const OWNER = "00000000-0000-0000-0000-0000000000a1", OFFICE = "00000000-0000-0000-0000-0000000000a3", WAREHOUSE = "00000000-0000-0000-0000-0000000000a4";
const SKU = "ST-RIBEYE";
const PID = db(`select id from app.products where sku = '${SKU}' and deleted_at is null and active and archived_at is null`);
if (!/^[0-9a-f-]{36}$/.test(PID)) throw new Error(`Product ${SKU} is missing on this local copy.`);
const OTHER = db(`select id from app.products where sku <> '${SKU}' and deleted_at is null order by sku limit 1`);
// set-up check (lesson L-047): the access levels this test relies on, read from this copy
const level = (who) => db(`select coalesce(max(rp.level), 0) from app.profiles p join app.role_permissions rp on rp.role_key = p.role_key where p.id = '${who}' and rp.module = 'products'`);
if (!(Number(level(OFFICE)) >= 3) || Number(level(WAREHOUSE)) !== 1) throw new Error(`t52 expects Office at level 3+ and Warehouse at level 1 on products (found ${level(OFFICE)} and ${level(WAREHOUSE)}).`);

/** A real PNG picture of one colour. level 0 = not compressed, so 1500 x 1400 makes a 6 MB file. */
function png(w, h, [r, g, b], level = 9) {
  const row = Buffer.alloc(1 + w * 3);
  for (let x = 0; x < w; x++) { row[1 + x * 3] = r; row[2 + x * 3] = g; row[3 + x * 3] = b; }
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", zlib.deflateSync(raw, { level })), chunk("IEND", Buffer.alloc(0))]);
}
const A = { name: "t52-raw.png", mimeType: "image/png", buffer: png(320, 320, [150, 40, 40]) };
const B = { name: "t52-cooked.png", mimeType: "image/png", buffer: png(1500, 1400, [120, 80, 30], 0) };
const C = { name: "t52-third.png", mimeType: "image/png", buffer: png(320, 320, [40, 120, 60]) };
if (B.buffer.length < 6 * 1024 * 1024) throw new Error("t52: the big test photo is not above 6 MB.");

const shown = () => db(`select coalesce(photo_path, 'none') from app.products where id = '${PID}'`);
const saved = () => db(`select coalesce(string_agg(path, ',' order by created_at, id), '') from app.product_photos where product_id = '${PID}' and deleted_at is null`).split(",").filter(Boolean);
const historyLines = () => Number(db(`select count(*) from app.audit_log where table_name = 'products' and record_id = '${PID}'`));
const before = { shown: shown(), saved: saved(), history: historyLines(), other: db(`select count(*) from app.product_photos where product_id = '${OTHER}' and deleted_at is null`) };
const languages = db(`select string_agg(id::text || '=' || coalesce(language, 'en'), ',') from app.profiles where id in ('${OWNER}', '${OFFICE}', '${WAREHOUSE}')`);
const fileOf = (p) => path.join(FILES, p.replace(/^public:/, ""));
const section = (page) => page.locator("[data-product-photos]:visible");
const inUse = (page, p) => section(page).locator(`[data-photo][data-in-use="yes"] img[src*="${p.replace(/^public:/, "")}"]`);
const errorToast = (page) => page.locator('[data-toast="error"]:visible');

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  let biggestPost = 0, sentToStorage = 0;
  const open = async (role, area = "/staff") => {
    const page = await (await newContext(browser)).newPage();
    page.on("pageerror", (e) => errors.push(`${role}: ${e.message}`));
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().startsWith(BASE)) biggestPost = Math.max(biggestPost, Number(r.headers()["content-length"] ?? r.postDataBuffer()?.length ?? 0));
      if (r.method() === "PUT" && r.url().includes("/storage/v1/object/upload/sign/")) sentToStorage++;
    });
    await login(page, role, area);
    return page;
  };
  /** Chooses a file in "+ Add a photo" and waits until the product has one more saved photo on the screen. */
  const add = async (page, file) => {
    const n = await section(page).locator("[data-photo]").count();
    await section(page).locator("[data-add-photo]").setInputFiles(file);
    await section(page).locator("[data-photo]").nth(n).waitFor({ timeout: 60000 });
    return shown();
  };
  /** Chooses a file that must be refused; answers the message. Nothing may change. */
  const refused = async (page, file) => {
    const was = `${shown()}|${saved().length}`;
    await section(page).locator("[data-add-photo]").setInputFiles(file);
    await errorToast(page).first().waitFor({ timeout: 30000 });
    const text = (await errorToast(page).first().innerText()).trim();
    await errorToast(page).first().waitFor({ state: "detached", timeout: 15000 });
    return { text, same: `${shown()}|${saved().length}` === was };
  };
  try {
    db(`update app.profiles set language = 'en' where id in ('${OWNER}', '${OFFICE}', '${WAREHOUSE}')`);

    // ---------------- A. boss: add two photos, the earlier one stays saved ----------------
    const boss = await open("owner");
    await openExact(boss, `/staff/products/${PID}`);
    await section(boss).waitFor({ timeout: 20000 });
    ok(await section(boss).locator("[data-photo]").count() === before.saved.length, `The product page lists the saved photos (${before.saved.length} before the test)`);
    ok(await boss.locator('form input[name="photo"]').count() === 0 && await boss.locator('form input[name="packing_photo"]').count() === 1, "The edit form has no single photo box any more (the packing reference photo box is still there)");
    const a = await add(boss, A);
    ok(/^public:products\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.png$/.test(a) && a.includes(PID), "Photo A is saved in the product's own folder and is the one in use");
    await inUse(boss, a).waitFor({ timeout: 20000 });
    ok(fs.existsSync(fileOf(a)) && fs.statSync(fileOf(a)).size === A.buffer.length, "Photo A is in file storage, complete");
    const b = await add(boss, B);
    await inUse(boss, b).waitFor({ timeout: 20000 });
    ok(b !== a && shown() === b, "Photo B (6 MB) is now the one in use");
    ok(fs.existsSync(fileOf(b)) && fs.statSync(fileOf(b)).size === B.buffer.length, "Photo B is in file storage, complete (6 MB)");
    ok(saved().length === before.saved.length + 2 && saved().includes(a) && fs.existsSync(fileOf(a)), "Photo A was not deleted: it is still saved for the product");
    ok(await section(boss).locator('[data-photo][data-in-use="yes"]').count() === 1 && await section(boss).locator("[data-use-photo]").count() === saved().length - 1, 'One photo says "In use"; every other one has a "Use this photo" button');
    ok(await fits360(boss), "Product page with its photos fits 360 px");
    await preview(boss, boss.locator("h2:visible").first(), "t52_photos.png", 700);

    await openExact(boss, "/staff/products");
    const listSrc = decodeURIComponent(await boss.locator(`[data-product-row="${SKU}"] img`).first().getAttribute("src") ?? "");
    ok(listSrc.includes(b.replace(/^public:/, "")), "The staff product list shows photo B");

    // ---------------- B. go back to the earlier photo, then Undo ----------------
    await openExact(boss, `/staff/products/${PID}`);
    await section(boss).locator(`[data-photo]:has(img[src*="${a.replace(/^public:/, "")}"]) [data-use-photo]`).click();
    await inUse(boss, a).waitFor({ timeout: 20000 });
    ok(shown() === a && saved().length === before.saved.length + 2, '"Use this photo" on A: A is in use again, both photos stay saved (no new line)');
    await boss.locator('[data-toast="ok"]:visible button').first().click();
    await inUse(boss, b).waitFor({ timeout: 20000 });
    ok(shown() === b && saved().includes(a), "Undo: B is in use again, A is still saved");
    const history = historyLines() - before.history;   // counted before and after (other tests also change this product)
    ok(history === 4, `Each photo change is in the product's change history (A, B, back to A, Undo: 4 new lines, found ${history})`);

    // ---------------- C. refused files ----------------
    let r = await refused(boss, { name: "t52.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4 not a photo") });
    ok(r.text === "Use a JPG, PNG or WebP photo." && r.same, `A PDF is refused, nothing changes: "${r.text}"`);
    const putsBefore = sentToStorage;
    r = await refused(boss, { name: "t52-huge.jpg", mimeType: "image/jpeg", buffer: Buffer.alloc(11 * 1024 * 1024, 1) });
    ok(r.text === "The file is too big (max 10 MB)." && r.same && sentToStorage === putsBefore, `An 11 MB file is refused before anything is sent: "${r.text}"`);

    const cors = { "access-control-allow-origin": "*" };
    await boss.route("**/storage/v1/object/upload/sign/**", (route) => route.request().method() === "PUT"
      ? route.fulfill({ status: 200, headers: cors, json: { Key: "t52" } })     // the browser is told "sent", but the file never reaches storage
      : route.continue());
    r = await refused(boss, C);
    ok(r.text === "The file did not arrive. Please try again." && r.same, `A file that never arrived is refused: "${r.text}"`);
    await boss.unroute("**/storage/v1/object/upload/sign/**");

    let swapped = "";
    await boss.route("**/storage/v1/object/upload/sign/**", async (route) => {
      if (route.request().method() !== "PUT") return route.continue();
      swapped = decodeURIComponent(new URL(route.request().url()).pathname.split("/upload/sign/product-photos/")[1] ?? "");
      const sent = await fetch(route.request().url(), { method: "PUT", headers: { "content-type": "text/plain" }, body: "not a photo" });   // a text file under a photo's name
      return route.fulfill({ status: sent.status, headers: cors, json: { Key: "t52" } });
    });
    r = await refused(boss, C);
    ok(r.text === "The photo must be a JPG, PNG or WebP file, up to 10 MB." && r.same, `A file that is not a photo is refused by the server's own look at storage: "${r.text}"`);
    ok(swapped.startsWith(`products/${PID}/`) && !fs.existsSync(path.join(FILES, swapped)) && db(`select count(*) from storage.objects where bucket_id = 'product-photos' and name = '${swapped}'`) === "0", "The refused file was removed from file storage");
    await boss.unroute("**/storage/v1/object/upload/sign/**");

    await openExact(boss, "/staff/products/new");
    ok(await boss.locator('form input[name="photo"]').count() === 1, "The new-product form still has its photo box");

    // ---------------- D. office chooses, warehouse only looks ----------------
    const office = await open("office");
    await openExact(office, `/staff/products/${PID}`);
    await section(office).locator(`[data-photo]:has(img[src*="${a.replace(/^public:/, "")}"]) [data-use-photo]`).click();
    await inUse(office, a).waitFor({ timeout: 20000 });
    ok(shown() === a, "Office can choose a photo");
    ok(await section(office).locator("[data-add-photo]").count() === 1, 'Office has the "+ Add a photo" button');

    const warehouse = await open("warehouse");
    await openExact(warehouse, `/staff/products/${PID}`);
    await section(warehouse).locator("[data-photo]").first().waitFor({ timeout: 20000 });
    ok(await section(warehouse).locator("[data-photo]").count() === saved().length, "Warehouse sees the saved photos");
    ok(await section(warehouse).locator("[data-use-photo]").count() === 0 && await section(warehouse).locator("[data-add-photo]").count() === 0, "Warehouse has no button to choose or add a photo");

    // ---------------- E. customer: the shop shows the photo in use ----------------
    const customer = await open("customer", "/portal");
    await openExact(customer, "/portal");
    await customer.locator(`[data-product-tile="${SKU}"]:visible img[src*="${a.replace(/^public:/, "")}"]`).waitFor({ timeout: 20000 })
      .then(() => ok(true, "The shop shows the photo that is in use (A)"), () => ok(false, "The shop does not show the photo that is in use"));

    // ---------------- F. Chinese: no English left in the new part ----------------
    db(`update app.profiles set language = 'zh-Hans' where id = '${OWNER}'`);
    const zh = await open("owner");
    await openExact(zh, `/staff/products/${PID}`);
    await section(zh).waitFor({ timeout: 20000 });
    const words = [await zh.locator("h2:visible").first().innerText(), await zh.locator("h2:visible + p").first().innerText(), await section(zh).innerText()].join(" ");
    const english = (words.match(/[A-Za-z]{2,}/g) ?? []).filter((w) => !["JPG", "PNG", "WebP", "MB"].includes(w));
    ok(/使用中/.test(words) && english.length === 0, `Chinese: the photo part has no English left${english.length ? ` (found: ${english.join(", ")})` : ""}`);

    ok(db(`select count(*) from app.product_photos where product_id = '${OTHER}' and deleted_at is null`) === before.other, "Another product's saved photos did not change");
    ok(biggestPost > 0 && biggestPost < 1024 * 1024, `No save sent more than 1 MB through the app server (biggest: ${biggestPost} bytes); the 6 MB photo went straight to file storage`);
  } catch (e) {
    ok(false, `t52 stopped: ${e.message}`);
  } finally {
    // put the product back; the test's saved photos go to the Trash state (business tables are never hard-deleted)
    db(`update app.products set photo_path = ${before.shown === "none" ? "null" : `'${before.shown}'`} where id = '${PID}'`);
    const mine = saved().filter((p) => !before.saved.includes(p));
    for (const p of mine) db(`update app.product_photos set deleted_at = now() where product_id = '${PID}' and path = '${p}' and deleted_at is null`);
    for (const part of languages.split(",")) { const [who, lang] = part.split("="); db(`update app.profiles set language = '${lang}' where id = '${who}'`); }
    ok(shown() === before.shown && saved().join() === before.saved.join(), "The product's photo and saved photos are put back as they were");
    ok(errors.length === 0, errors.length ? `Page errors: ${errors.join(" | ")}` : "No page errors");
    await browser.close();
  }
  console.log(failures() ? `${failures()} FAILED` : "ALL PASS");
  process.exit(failures() ? 1 : 0);
})();
