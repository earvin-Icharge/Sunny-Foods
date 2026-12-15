// Guard (0031, Earvin 2026-12-15 "notification title is not in mandarin"): every text key the database gives a
// notification ('tk' for the title, 'k' for body parts) must be in messages/<language>/notify.json in all
// four languages, with the same {values} in each language. Runs in `npm run lint`.
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const LANGS = ["en", "zh-Hans", "zh-Hant", "tl"];
const used = new Set();
const dir = path.join(root, "supabase/migrations");
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql"))) {
  const sql = fs.readFileSync(path.join(dir, f), "utf8");
  for (const m of sql.matchAll(/'(?:tk|k)',\s*('([a-z_]+)'|case\b[\s\S]*?\bend\b)/g)) {
    if (m[2]) used.add(m[2]);
    else for (const c of m[1].matchAll(/\b(?:then|else)\s+'([a-z_]+)'/g)) used.add(c[1]);
  }
}
const read = (l) => JSON.parse(fs.readFileSync(path.join(root, "messages", l, "notify.json"), "utf8"));
const vals = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
const files = Object.fromEntries(LANGS.map((l) => [l, read(l)]));
const bad = [];
if (used.size < 40) bad.push(`found only ${used.size} text keys in the migrations (the search is broken)`);
for (const k of used) for (const l of LANGS) if (!(k in files[l])) bad.push(`${l}/notify.json has no "${k}"`);
for (const l of LANGS) for (const [k, v] of Object.entries(files[l])) {
  if (!(k in files.en)) bad.push(`${l}/notify.json has "${k}", English does not`);
  else if (vals(v) !== vals(files.en[k])) bad.push(`${l}/notify.json "${k}" has {${vals(v)}}, English has {${vals(files.en[k])}}`);
}
if (bad.length) { console.error("Notification texts:\n  " + bad.join("\n  ")); process.exit(1); }
console.log(`Notification texts OK (${used.size} keys, ${LANGS.length} languages).`);
