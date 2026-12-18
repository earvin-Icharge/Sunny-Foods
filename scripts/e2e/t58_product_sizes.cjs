// v0.13.2 (Earvin, 2026-12-18): "For duplicate product but difference weight only should be combined and choice of whether
// 500 grams or 1 kg should be in the same window since the picture is the same."
// Answers: products with the same name are one product in several sizes; on every shop screen (customer shop, the shop
// before login, the agent's New order and Products pages); the smallest size is chosen when the window opens.
// Each size stays its own product (price, stock, code, cart line); only the shop card is shared.
// What is checked: one card for the two sizes (none of its own for the larger size), "2 sizes", "500 g / 1 kg" and
// "From ₱300.00" on the card; the window opens on 500 g, shows its price and "Out of stock" (only the 1 kg is stocked);
// tapping 1 kg shows ₱580.00 and Add to cart puts exactly one 1 kg pack in the cart (a double tap saves once), and no
// 500 g; a product with one size keeps its own card; the agent's Products and New order pages and the shop before login
// show one card; the boss's Products page (staff app) shows one card with a line per size, and the product page
// switches between the sizes; phone width; Chinese. The two test products are put in Trash at the end.
// LOCAL TEST COPY ONLY. Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t58_product_sizes.cjs
const { chromium, BASE, newContext, login, loginInLanguage, openExact, clickTo, clickSave, fits360, localDb, preview, testAccount, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t58 adds products: run it on the local test copy only.");
const { sql: db, sqlAs } = localDb();

const RUNID = Date.now().toString(36).toUpperCase();   // codes of this run only, so a second run on the same copy is its own
const SMALL = `T58-500-${RUNID}`, BIG = `T58-1K-${RUNID}`, NAME = `T58 Beef Tapa ${RUNID}`;
const seen = (s) => s.replace(/\s+/g, " ").trim();
const idOf = (sku) => db(`select id from app.products where sku = '${sku}' and deleted_at is null`);
const owner = db(`select id from app.profiles where email = '${testAccount("owner").email}'`);
const customerProfile = db(`select id from app.profiles where email = '${testAccount("customer").email}'`);
if (!/^[0-9a-f-]{36}$/.test(owner) || !/^[0-9a-f-]{36}$/.test(customerProfile)) throw new Error("The TEST owner or customer login is missing on this local copy.");

// two sizes of one product, the same picture and category as Rib Eye; only the 1 kg is stocked
db(`insert into app.products (sku, name, name_zh_hans, name_zh_hant, name_tl, category_id, photo_path, unit, pack_weight_g, default_price, storage, vat_type, active)
  select v.sku, '${NAME}', '测试牛肉片', '測試牛肉片', '${NAME}', p.category_id, p.photo_path, p.unit, v.w, v.price, p.storage, p.vat_type, true
  from app.products p, (values ('${SMALL}', 500, 300.00), ('${BIG}', 1000, 580.00)) as v(sku, w, price)
  where p.sku = 'ST-RIBEYE' and p.deleted_at is null`);
const S_ID = idOf(SMALL), B_ID = idOf(BIG);
if (!/^[0-9a-f-]{36}$/.test(S_ID) || !/^[0-9a-f-]{36}$/.test(B_ID)) throw new Error("The two test products were not made.");
const inCart = (pid) => Number(db(`select coalesce(sum(qty), 0) from app.cart_items where profile_id = '${customerProfile}' and product_id = '${pid}' and deleted_at is null`));

async function oneCard(page, who) {
  const card = page.locator(`[data-product-tile="${SMALL}"]:visible`);
  await card.waitFor({ timeout: 20000 });
  ok(await card.count() === 1 && await card.getAttribute("data-product-sizes") === `${SMALL} ${BIG}`, `${who}: one card for both sizes`);
  ok(await page.locator(`[data-product-tile="${BIG}"]`).count() === 0, `${who}: no card of its own for the 1 kg`);
  ok(await page.locator('[data-product-tile="ST-RIBEYE"]:visible').count() === 1 && await page.locator('[data-product-tile="ST-RIBEYE"]').getAttribute("data-product-sizes") === null,
    `${who}: a product with one size keeps its own card`);
  return card;
}

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  try {
    // set-up: only the 1 kg is stocked (the database answers quantities as "6.000": compare numbers, not text)
    const expiry = db(`select ((now() at time zone 'Asia/Manila')::date + 60)::text`);
    sqlAs(owner, `select app.stock_in('product', '${B_ID}', 'T58-B-${RUNID}', null, '${expiry}', null, 6)`);
    if (Number(db(`select coalesce(sum(qty), 0) from app.v_batch_stock where product_id = '${B_ID}'`)) !== 6) throw new Error("The 1 kg test stock did not come in.");

    // ---------------- A. the customer's shop ----------------
    const cu = await (await newContext(browser)).newPage();
    cu.on("pageerror", (e) => errors.push(`customer: ${e}`));
    await login(cu, "customer", "/portal");
    await openExact(cu, "/portal");
    const card = await oneCard(cu, "Customer's shop");
    const text = seen(await card.innerText());
    ok(/2 sizes/.test(text), `Card says "2 sizes" ("${text}")`);
    ok(/500 g \/ 1 kg/.test(text), "Card lists the sizes 500 g / 1 kg");
    ok(/From ₱300\.00/.test(text), "Card shows the lowest price as From ₱300.00");
    ok(await fits360(cu), "Customer's shop fits a 360 px phone");
    await preview(cu, card, "t58_p1_card_360.png");

    await card.click();
    const sheet = cu.locator("[data-size-choices]:visible");
    await sheet.waitFor({ timeout: 20000 });
    const pressed = async (sku) => (await cu.locator(`[data-size-choice="${sku}"]`).getAttribute("aria-pressed")) === "true";
    ok(await pressed(SMALL) && !(await pressed(BIG)), "The window opens on the smallest size (500 g)");
    const win = cu.locator("div.max-w-lg:visible");
    ok(/₱300\.00/.test(seen(await win.locator("span.text-2xl").first().innerText())), "500 g: its own price ₱300.00");
    const add = cu.locator("[data-add-to-cart]:visible");
    ok(await add.isDisabled(), "500 g has no stock: Add to cart is switched off");
    const s0 = inCart(S_ID), b0 = inCart(B_ID);
    await cu.locator(`[data-size-choice="${BIG}"]`).click();
    await cu.waitForFunction((sku) => document.querySelector(`[data-size-choice="${sku}"]`)?.getAttribute("aria-pressed") === "true", BIG, { timeout: 10000 });
    ok(/₱580\.00/.test(seen(await win.locator("span.text-2xl").first().innerText())), "1 kg: its own price ₱580.00");
    ok(!(await add.isDisabled()), "1 kg has stock: Add to cart can be tapped");
    await cu.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"), null, { timeout: 10000 });
    await preview(cu, win, "t58_p2_window_360.png");
    await clickSave(cu, add, { path: "/api/portal/cart" });
    await cu.locator("[data-size-choices]").waitFor({ state: "detached", timeout: 20000 });
    ok(inCart(B_ID) === b0 + 1, "Add to cart: exactly one 1 kg pack in the cart (a double tap saves once)");
    ok(inCart(S_ID) === s0, "Add to cart: no 500 g pack in the cart");
    ok(/^1$/.test(seen(await card.locator("span.bg-sunny").innerText())), "The card shows 1 in the cart");

    // ---------------- B. the shop before login ----------------
    const pub = await (await newContext(browser)).newPage();
    pub.on("pageerror", (e) => errors.push(`visitor: ${e}`));
    await openExact(pub, "/portal/browse");
    const pc = await oneCard(pub, "Shop before login");
    ok(!/₱/.test(await pc.innerText()), "Shop before login: no prices on the card");

    // ---------------- C. the agent's Products and New order pages ----------------
    const ag = await (await newContext(browser)).newPage();
    ag.on("pageerror", (e) => errors.push(`agent: ${e}`));
    await login(ag, "agent", "/agent");
    await openExact(ag, "/agent/products");
    const ac = await oneCard(ag, "Agent's Products page");
    ok(await ac.locator("[data-facts-size]").count() === 2, "Agent's Products page: stock of each size on the card");
    ok(Number(await ac.locator('[data-facts-size="1 kg"] [data-stock-qty]').getAttribute("data-stock-qty")) === 6, "Agent's Products page: 1 kg shows its 6 packs");
    await openExact(ag, "/agent/new-order");
    const pick = ag.locator('a[href^="/agent/new-order/"]:visible').first();
    await pick.waitFor({ timeout: 20000 });
    await clickTo(ag, pick, await pick.getAttribute("href"));
    await oneCard(ag, "Agent's New order");

    // ---------------- E. the boss's Products page (staff app) ----------------
    // Earvin, 2026-12-18 ("not reflecting on my computer" — the staff app Products page): one card, a line per size,
    // and on the product page a "Sizes" switch between the sizes.
    const boss = await (await newContext(browser)).newPage();
    boss.on("pageerror", (e) => errors.push(`boss: ${e}`));
    await login(boss, "owner", "/staff");
    await openExact(boss, "/staff/products");
    const group = boss.locator(`[data-product-group="${SMALL} ${BIG}"]:visible`);
    await group.waitFor({ timeout: 20000 });
    ok(await group.count() === 1, "Products page: one card for both sizes");
    ok(await boss.locator(`[data-product-row="${SMALL}"]`).count() === 1 && await boss.locator(`[data-product-row="${BIG}"]`).count() === 1
      && await group.locator("[data-product-row]").count() === 2, "Products page: one line per size, inside that card");
    const gText = seen(await group.innerText());
    ok(/2 sizes/.test(gText) && /500 g/.test(gText) && /1 kg/.test(gText) && /₱300\.00/.test(gText) && /₱580\.00/.test(gText), `Products page: the card shows each size with its price ("${gText}")`);
    ok(await boss.locator('[data-product-row="ST-RIBEYE"]:visible').evaluate((el) => el.tagName === "A" && !el.closest("[data-product-group]")),
      "Products page: a product with one size keeps its own card");
    ok(await fits360(boss), "Products page fits a 360 px phone");
    await preview(boss, group, "t58_p3_products_360.png");
    await clickTo(boss, group.locator(`[data-product-row="${BIG}"]`), `/staff/products/${B_ID}`);
    const links = boss.locator("[data-size-links]:visible");
    await links.waitFor({ timeout: 20000 });
    ok(await links.locator(`[data-size-link="${BIG}"]`).getAttribute("aria-current") === "page", "Product page: the 1 kg is marked as the open size");
    await preview(boss, links, "t58_p4_product_sizes_360.png");
    await clickTo(boss, links.locator(`[data-size-link="${SMALL}"]`), `/staff/products/${S_ID}`);
    await boss.locator("[data-size-links]:visible").waitFor({ timeout: 20000 });
    ok(await boss.locator(`[data-size-link="${SMALL}"]`).getAttribute("aria-current") === "page", "Product page: Sizes switches to the 500 g in the same window");
    const rib = idOf("ST-RIBEYE");
    await openExact(boss, `/staff/products/${rib}`);
    await boss.locator("main h2:visible").first().waitFor({ timeout: 20000 });
    ok(await boss.locator("[data-size-links]").count() === 0, "Product page: a product with one size has no Sizes switch");

    // ---------------- D. Chinese ----------------
    const setLang = (role, lang) => db(`update app.profiles set language = '${lang}' where email like 'test+${role}@%'`);
    const lang0 = db(`select language from app.profiles where email like 'test+customer@%'`);
    try {
      const zh = await loginInLanguage(browser, "customer", "/portal", "zh-Hans", setLang);
      zh.on("pageerror", (e) => errors.push(`customer (Chinese): ${e}`));
      await openExact(zh, "/portal");
      const zc = zh.locator(`[data-product-tile="${SMALL}"]:visible`);
      await zc.waitFor({ timeout: 20000 });
      ok(/2 种规格/.test(seen(await zc.innerText())), "Chinese: the card says 2 种规格");
      await zc.click();
      await zh.locator("[data-size-choices]:visible").waitFor({ timeout: 20000 });
      ok(/选择规格/.test(seen(await zh.locator("[data-size-choices]").innerText())), "Chinese: the window says 选择规格");
    } finally {
      setLang("customer", lang0);
    }
  } catch (e) {
    ok(false, `t58 stopped: ${e.message}`);
  } finally {
    db(`update app.products set deleted_at = now(), deleted_by = '${owner}' where sku in ('${SMALL}', '${BIG}') and deleted_at is null`);
    db(`update app.cart_items set deleted_at = now() where product_id in ('${S_ID}', '${B_ID}') and deleted_at is null`);
    ok(db(`select count(*) from app.products where sku in ('${SMALL}', '${BIG}') and deleted_at is null`) === "0", "The two test products are in Trash");
    ok(errors.length === 0, errors.length ? `Page errors: ${errors.join(" | ")}` : "No page errors");
    await browser.close();
  }
  console.log(failures() ? `${failures()} FAILED` : "ALL PASS");
  process.exit(failures() ? 1 : 0);
})();
