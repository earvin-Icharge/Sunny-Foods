// v0.13.2 website check (Earvin, 2026-12-18: "dont have phone to check need website check").
// Opens the REAL shop before login (/portal/browse) on the test address, as a visitor: no login, no key, nothing
// saved, no cart, no order. Checks that every product sold in more than one size has ONE card ("N sizes", the sizes
// listed, no prices for a visitor), that its window opens on the smallest size and switches to the next one, in
// English and in Chinese, on a phone (360 px) and on a computer. Pictures go to $SF_E2E_DIR/shots/live_sizes_*.png.
// Not in run-all.sh (it reads the real product list, which the local copy does not have).
// Usage: SF_E2E_VISITOR=1 SF_E2E_DIR=<folder for pictures> node scripts/e2e/live_shop_sizes.cjs
const path = require("path");
const { chromium, BASE, OUT, newContext, openExact, fits360, ok, failures } = require("./lib.cjs");
if (process.env.SF_E2E_VISITOR !== "1") throw new Error("Run this check as a visitor only: SF_E2E_VISITOR=1.");
const seen = (s) => s.replace(/\s+/g, " ").trim();

async function check(browser, lang, width) {
  const tag = `${lang}${width > 400 ? " computer" : ""}`;
  const c = await newContext(browser, { width, height: width > 400 ? 900 : 780, deviceScaleFactor: 2 });
  await c.addCookies([{ name: "NEXT_LOCALE", value: lang, url: BASE }]);
  const p = await c.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  await openExact(p, "/portal/browse");
  await p.locator("main button.card:visible").first().waitFor({ timeout: 30000 });
  ok(await p.evaluate(() => document.documentElement.lang) === lang, `${tag}: the page is in ${lang}`);
  const cards = p.locator("[data-product-sizes]:visible");
  const n = await cards.count();
  ok(n >= 1, `${tag}: ${n} card(s) hold more than one size`);
  for (let i = 0; i < n; i++) {
    const card = cards.nth(i);
    const skus = await card.getAttribute("data-product-sizes");   // product codes joined by one space (a code may hold spaces itself)
    const text = seen(await card.innerText());
    ok(!/₱/.test(text), `${tag}: card "${text}" shows no price to a visitor`);
    ok(/\//.test(text), `${tag}: the card lists its sizes`);
    if (i === 0 && width < 400) {
      await card.scrollIntoViewIfNeeded();
      await p.screenshot({ path: path.join(OUT, `live_sizes_${lang}_1_card.png`) });
    }
    await card.click();
    const choices = p.locator("[data-size-choices]:visible");
    await choices.waitFor({ timeout: 20000 });
    const buttons = choices.locator("[data-size-choice]");
    const count = await buttons.count();
    ok(count >= 2, `${tag}: the window offers ${count} sizes`);
    ok(await buttons.nth(0).getAttribute("aria-pressed") === "true", `${tag}: the window opens on the smallest size ("${seen(await buttons.nth(0).innerText())}")`);
    if (i === 0) {
      await p.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"), null, { timeout: 10000 });
      await p.screenshot({ path: path.join(OUT, `live_sizes_${lang}${width > 400 ? "_computer" : ""}_2_smallest.png`) });
    }
    const title = p.locator("div.max-w-lg:visible p.text-sm").first();
    const before = seen(await title.innerText());
    await buttons.nth(1).click();
    await p.waitForFunction((el) => el.getAttribute("aria-pressed") === "true", await buttons.nth(1).elementHandle(), { timeout: 10000 });
    const after = seen(await title.innerText());
    ok(after !== before, `${tag}: tapping the next size changes the window ("${before}" → "${after}")`);
    if (i === 0 && width < 400) {
      await p.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"), null, { timeout: 10000 });
      await p.screenshot({ path: path.join(OUT, `live_sizes_${lang}_3_next.png`) });
    }
    const inWindow = (await buttons.evaluateAll((els) => els.map((e) => e.getAttribute("data-size-choice")))).join(" ");
    ok(inWindow === skus, `${tag}: the card and the window have the same ${count} sizes`);
    await p.locator("div.max-w-lg:visible button.btn-ghost").last().click();
    await choices.waitFor({ state: "detached", timeout: 10000 });
  }
  if (width < 400) ok(await fits360(p), `${tag}: the shop fits a 360 px phone`);
  ok(errors.length === 0, errors.length ? `${tag}: page errors: ${errors.join(" | ")}` : `${tag}: no page errors`);
  await c.close();
}

(async () => {
  const browser = await chromium.launch();
  try {
    await check(browser, "en", 360);
    await check(browser, "zh-Hans", 360);
    await check(browser, "en", 1280);
  } catch (e) {
    ok(false, `live_shop_sizes stopped: ${e.message.split("\n")[0]}`);
  } finally {
    await browser.close();
  }
  console.log(failures() ? `${failures()} FAILED` : "ALL PASS");
  process.exit(failures() ? 1 : 0);
})();
