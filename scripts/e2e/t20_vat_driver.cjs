// v0.5.0 click-through on the test address at 360 px (boss request 2026-12-03).
// Usage: SF_E2E_DIR=... node scripts/e2e/t20_vat_driver.cjs <part> [orderId] [productId]
//   P = product VAT buttons + preview + save (then puts it back)
//   A = office: dispatch blocked, assign a hired driver, button unlocks
//   S = office: send out
//   C0 = customer sees NO driver before send-out
//   C = customer sees the driver card (test customer must be linked to the order's customer)
//   R = receipt + deliveries list show the driver
// Read the saved rows back in the database between parts (rule: query the real table).
const path = require("path");
const { chromium, OUT, newContext, login, openExact, clickSave, fits360, ok, failures } = require("./lib.cjs");
const [part = "P", ORDER, PRODUCT] = process.argv.slice(2);
const PLATE_TYPED = "nbc 1234";

(async () => {
  const browser = await chromium.launch();
  const errors = [];
  const page = async (role, area) => {
    const c = await newContext(browser); const p = await c.newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    await login(p, role, area); return p;
  };
  try {
    if (part === "P") {
      const p = await page("owner", "/staff");
      await openExact(p, `/staff/products/${PRODUCT}`);
      const btn = (k) => p.locator('button[aria-pressed]').nth(k);   // 0 = With VAT, 1 = No VAT
      ok(await btn(0).getAttribute("aria-pressed") === "true", "product starts as With VAT");
      const preview = p.locator("p.bg-cream-light");
      const before = await preview.innerText();
      ok(/₱/.test(before), `preview shows a peso amount: "${before}"`);
      await btn(1).click();
      ok(await btn(1).getAttribute("aria-pressed") === "true", "No VAT is now chosen");
      const after = await preview.innerText();
      ok(after !== before, `preview changed: "${after}"`);
      ok(await fits360(p), "product page fits 360 px");
      await btn(0).scrollIntoViewIfNeeded();
      await p.screenshot({ path: path.join(OUT, "t20_product_novat.png") });
      await clickSave(p, p.locator("form > div > button.btn-primary"));
      console.log("SAVED product as No VAT – check the row now, then run part P2");
    }
    if (part === "P2") {   // put the product back to With VAT
      const p = await page("owner", "/staff");
      await openExact(p, `/staff/products/${PRODUCT}`);
      ok(await p.locator('button[aria-pressed]').nth(1).getAttribute("aria-pressed") === "true", "reopened product shows No VAT (saved)");
      await p.locator('button[aria-pressed]').nth(0).click();
      await clickSave(p, p.locator("form > div > button.btn-primary"));
      console.log("SAVED product back to With VAT");
    }
    if (part === "A") {
      const p = await page("office", "/staff");
      await openExact(p, `/staff/orders/${ORDER}`);
      const send = p.locator("main button.btn-primary", { hasText: "🚚" });
      ok(await send.isDisabled(), "send-out button is locked before driver details");
      await p.screenshot({ path: path.join(OUT, "t20_order_locked.png"), fullPage: true });
      const form = p.locator("main div.bg-cream-light", { has: p.locator("select") });
      await form.locator("select").selectOption("");
      const box = form.locator("input.input");
      await box.nth(0).fill("Mario Santos (TEST)");
      await box.nth(1).fill("0917 555 0101");
      await box.nth(2).fill("White L300 van");
      await box.nth(3).fill(PLATE_TYPED);
      ok(await fits360(p), "assign form fits 360 px");
      await p.screenshot({ path: path.join(OUT, "t20_assign_filled.png"), fullPage: true });
      await clickSave(p, form.locator("button.btn-secondary"));
      await openExact(p, `/staff/orders/${ORDER}`);
      ok(await send.isEnabled(), "send-out button unlocks after saving the driver");
      ok((await p.locator("main").innerText()).includes("NBC 1234"), "order page shows the plate in capitals");
      await p.screenshot({ path: path.join(OUT, "t20_order_ready.png"), fullPage: true });
    }
    if (part === "S") {
      const p = await page("office", "/staff");
      await openExact(p, `/staff/orders/${ORDER}`);
      await clickSave(p, p.locator("main button.btn-primary", { hasText: "🚚" }));
      console.log("CLICKED send out – check the order status now");
    }
    if (part === "C0") {   // before send-out the customer must NOT see the driver
      const p = await page("customer", "/portal");
      const api = p.waitForResponse((r) => r.url().includes(`/api/portal/orders/${ORDER}`), { timeout: 30000 });
      await openExact(p, `/portal/orders/${ORDER}`);
      const data = await (await api).json();
      ok(data.driver == null || !data.driver.name, "server sends the customer no driver details before send-out");
      ok(!(await p.locator("main").innerText()).includes("NBC 1234"), "customer page shows no plate before send-out");
    }
    if (part === "C") {
      const p = await page("customer", "/portal");
      await openExact(p, `/portal/orders/${ORDER}`);
      const tel = p.locator('main a[href^="tel:"]');
      await tel.first().waitFor({ timeout: 20000 });
      ok(await tel.first().getAttribute("href") === "tel:09175550101", "customer gets a tap-to-call link for the driver");
      const text = await p.locator("main").innerText();
      ok(text.includes("Mario Santos (TEST)") && text.includes("NBC 1234") && text.includes("White L300 van"), "customer sees name, car and plate");
      ok(await fits360(p), "customer order page fits 360 px");
      await p.screenshot({ path: path.join(OUT, "t20_customer_driver.png"), fullPage: true });
    }
    if (part === "R") {
      const p = await page("office", "/staff");
      await openExact(p, `/staff/orders/${ORDER}/receipt`);
      ok((await p.locator("main").innerText()).includes("NBC 1234"), "delivery receipt shows the driver and plate");
      ok(await fits360(p), "receipt fits 360 px");
      await p.screenshot({ path: path.join(OUT, "t20_receipt.png"), fullPage: true });
      await openExact(p, "/staff/deliveries");
      ok((await p.locator("main").innerText()).includes("NBC 1234"), "deliveries list shows the driver's plate");
      await p.screenshot({ path: path.join(OUT, "t20_deliveries.png"), fullPage: true });
    }
  } catch (e) { ok(false, e.message); }
  ok(errors.length === 0, `no page errors ${errors.length ? JSON.stringify(errors) : ""}`);
  await browser.close();
  process.exit(failures() ? 1 : 0);
})();
