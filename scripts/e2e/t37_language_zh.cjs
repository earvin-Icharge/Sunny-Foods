// Every screen in Chinese (Earvin, 2026-12-15: "a lot of stuff in the app are not translating. i choose mandarin but
// it is still in english"). For each test login: set the profile's language to Chinese, log in, open every page the
// menus and pages link to (2 of each kind of detail page), and list the English words a person can see.
// Names and codes typed into the data (products, customers, people, order numbers) are not counted.
// LOCAL TEST COPY ONLY. Usage: SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/t37_language_zh.cjs [role ...]
// Writes the full list to <SF_E2E_DIR>/shots/t37_english_left.txt
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { chromium, BASE, OUT, newContext, login, ok, failures } = require("./lib.cjs");
if (!/^http:\/\/(localhost|127\.0\.0\.1):/.test(BASE)) throw new Error("t37 changes test data: run it on the local test copy only.");
const db = (sql) => execFileSync("psql", ["-h", "/var/lib/postgresql/sf", "-p", "54329", "-U", "postgres", "-d", "sf_e2e", "-At", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8", maxBuffer: 64 << 20 }).trim();
const LANG = process.env.T37_LANG || "zh-Hans";
const ROLES = process.argv.slice(2).length ? process.argv.slice(2)
  : ["owner", "admin", "office", "warehouse", "driver", "hr", "customer", "agent"];
const HOME = { customer: "/portal", agent: "/agent" };
const MAX_PAGES = Number(process.env.T37_MAX || 120);

// words that stay as they are in every language: the brand, payment and government names, file and unit marks
const KEEP = new Set(("Sunny Foods SunnyFoods GCash Maya SSS PhilHealth Pag-IBIG PhilHealth BIR TIN HR PDF JPG PNG WEBP APK " +
  "OK ID QR VAT kg g pcs PHP Android iPhone Google Facebook Chrome Edge Wi-Fi GPS SMS OTP Owner " +
  // the language names in the switcher, short marks used in the Philippines (cash on delivery, stock code, leave and HR form names),
  // delivery companies, the program name Excel, and the language marks on the product form
  "English Tagalog COD SKU SIL NTE Excel Lalamove Grab Transportify EN TL HOLIDAY " +
  // the factory town (place name), and the build mark "dev" that only a local copy shows as its version
  "Carmona dev").split(/\s+/));
// whole sentences that must stay in English by law or by name: the privacy law's name and the BIR line on a receipt
const KEEP_PHRASES = new Set(["Data Privacy Act", "This document is not valid for claim of input tax"]);
// text typed into the database by people (names, codes, addresses): every word in it is data, not app text
const DATA_WORDS = new Set();
const cols = db(`select format('select %I::text from app.%I', column_name, table_name) from information_schema.columns
  where table_schema = 'app' and data_type in ('text','character varying') and table_name in (select table_name from information_schema.tables where table_schema='app' and table_type='BASE TABLE')
    and column_name ~ '(name|code|position|label|address|contact|plate|vehicle|note|details|decision|reason|email|title|body|sku|unit|description|city|barangay|tin|number|ref|remarks|instruction|code)'`).split("\n").filter(Boolean);
for (const q of cols) {
  for (const v of db(`select distinct v from (${q}) x(v) where v ~ '[A-Za-z]' limit 5000`).split("\n")) {
    // split the same ways the screen text is split (with and without dashes), so a code like T31-MAT counts as data
    for (const w of [...v.split(/[^A-Za-z'’-]+/), ...v.split(/[^A-Za-z]+/)]) if (w) DATA_WORDS.add(w.toLowerCase());
  }
}
const isAppEnglish = (phrase) => phrase.split(/[^A-Za-z'’-]+/).filter((w) => w.length > 1)
  .some((w) => !KEEP.has(w) && !DATA_WORDS.has(w.toLowerCase()) && !/^(SF|AG|PO|INV|SET|CNT)-?/i.test(w));

const shape = (p) => p.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ":id").replace(/\/\d+(?=\/|$)/g, "/:n");

(async () => {
  const browser = await chromium.launch();
  const report = [];
  const seenPhrase = new Map(); // phrase -> pages
  try {
    for (const role of ROLES) {
      const email = `test+${role}@`;
      const who = db(`select id from app.profiles where email like '${email}%'`);
      if (!who) { ok(false, `No test login for ${role}`); continue; }
      db(`update app.profiles set language = '${LANG}' where id = '${who}'`);
      const area = HOME[role] || "/staff";
      const page = await (await newContext(browser, { width: 1280, height: 900 })).newPage();
      await login(page, role, area);
      const queue = [area]; const done = new Set(); const shapes = new Map();
      while (queue.length && done.size < MAX_PAGES) {
        const url = queue.shift();
        if (done.has(url)) continue;
        done.add(url);
        const res = await page.goto(`${BASE}${url}`, { waitUntil: "domcontentloaded" }).catch(() => null);
        if (!res || res.status() >= 400) continue;
        await page.locator("body").waitFor({ timeout: 15000 });
        await page.waitForLoadState("load").catch(() => {});
        if (new URL(page.url()).pathname !== url.split("?")[0]) continue;   // sent elsewhere (no access)
        const text = await page.evaluate(() => {
          const out = [];
          const walk = (el) => {
            for (const n of el.childNodes) {
              if (n.nodeType === 3) {
                const p = n.parentElement;
                // [data-english-notes]: the "What's new" notes, written in English only (Earvin decides if they get translated)
                if (p && p.offsetParent !== null && getComputedStyle(p).visibility !== "hidden" && !p.closest("[data-english-notes]")) out.push(n.textContent);
              } else if (n.nodeType === 1 && !["SCRIPT", "STYLE", "NOSCRIPT"].includes(n.nodeName)) walk(n);
            }
          };
          walk(document.body);
          for (const el of document.querySelectorAll("input[placeholder]:not([type=hidden]), textarea[placeholder]")) if (el.offsetParent !== null) out.push(el.getAttribute("placeholder"));
          for (const el of document.querySelectorAll("[aria-label], [title]")) if (el.offsetParent !== null) out.push(el.getAttribute("aria-label") || el.getAttribute("title"));
          for (const el of document.querySelectorAll("option")) out.push(el.textContent);
          out.push(document.title);
          return out;
        });
        const phrases = new Set();
        for (const t of text) for (const m of (t || "").replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, " ").matchAll(/[A-Za-z][A-Za-z'’-]*(?:[ ,.:/&()+-]+[A-Za-z][A-Za-z'’-]*)*/g)) {
          const ph = m[0].trim();
          if (ph.length > 1 && !KEEP_PHRASES.has(ph) && !/@|https?:/.test(t) && isAppEnglish(ph)) phrases.add(ph);
        }
        if (phrases.size) {
          report.push(`${role}  ${url}\n   ${[...phrases].join(" | ")}`);
          for (const ph of phrases) seenPhrase.set(ph, (seenPhrase.get(ph) || new Set()).add(`${role} ${shape(url)}`));
        }
        const links = await page.evaluate((a) => [...document.querySelectorAll(`a[href^='${a}']`)].map((x) => x.getAttribute("href")), area);
        for (const raw of links) {
          const href = raw.split("#")[0];
          if (!href || done.has(href) || queue.includes(href) || /\/api\/|\/logout|download|\.pdf|\.apk/.test(href)) continue;
          const s = shape(href.split("?")[0]) + (href.includes("?") ? "?" : "");
          const n = shapes.get(s) || 0;
          if (n >= 2) continue;
          shapes.set(s, n + 1);
          queue.push(href);
        }
      }
      console.log(`${role}: ${done.size} pages opened`);
      db(`update app.profiles set language = 'en' where id = '${who}'`);
    }
    const lines = [...seenPhrase.entries()].sort((a, b) => b[1].size - a[1].size)
      .map(([ph, pages]) => `${pages.size}\t${ph}\t${[...pages].slice(0, 4).join(", ")}`);
    fs.writeFileSync(path.join(OUT, "t37_english_left.txt"), `${lines.join("\n")}\n\n--- by page ---\n${report.join("\n")}\n`);
    console.log(`English phrases left: ${seenPhrase.size} (list: ${path.join(OUT, "t37_english_left.txt")})`);
    ok(seenPhrase.size === 0, `No English left on any screen in ${LANG} (${seenPhrase.size} phrases)`);
  } catch (e) {
    ok(false, `t37 stopped: ${e.message.split("\n")[0]}`);
  } finally {
    await browser.close();
  }
  console.log(failures() ? `t37: ${failures()} failed` : "t37: all passed");
  process.exit(failures() ? 1 : 0);
})();
