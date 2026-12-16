// Guard (Earvin, 2026-12-15: "i choose mandarin but it is still in english"): every message the app or the database
// can show a person (UserError, raise exception, error: "...") must be in messages/<language>/errors/server.json for
// every language other than English, with the same number of "%" values. Runs in npm run lint.
import fs from "node:fs";
import path from "node:path";

const LANGS = ["zh-Hans", "zh-Hant", "tl"];
const walk = (dir, ext) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
  d.isDirectory() ? walk(path.join(dir, d.name), ext) : ext.some((e) => d.name.endsWith(e)) ? [path.join(dir, d.name)] : []);

const found = new Map(); // message -> first place
const add = (m, where) => { if (/[A-Za-z]{3}/.test(m) && !/^[A-Za-z_]+$/.test(m) && !found.has(m)) found.set(m, where); };
for (const f of walk("supabase/migrations", [".sql"])) {
  for (const m of fs.readFileSync(f, "utf8").matchAll(/raise exception '((?:[^']|'')+)'/g)) add(m[1].replace(/''/g, "'"), f);
}
// src/app/api/apps and src/app/api/cron answer the GitHub build and the scheduled jobs only, never a person
for (const f of walk("src", [".ts", ".tsx"]).filter((x) => !/src[\\/]app[\\/]api[\\/](apps|cron)[\\/]/.test(x))) {
  const s = fs.readFileSync(f, "utf8");
  for (const m of s.matchAll(/(?:UserError\(|myErrorText\(|error: )\s*(`(?:[^`\\]|\\.)*`|"(?:[^"\\]|\\.)*")(\s*\+)?/g)) {
    let t = m[1].slice(1, -1).replace(/\$\{[^}]*\}/g, "%");
    if (m[2]) t += "%";   // "Could not create login: " + detail
    add(t, f);
  }
}

const matches = (table, msg) => {
  if (msg in table) return table[msg];
  for (const [en, to] of Object.entries(table)) {
    if (!en.includes("%")) continue;
    const re = new RegExp(`^${en.split("%").map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("[\\s\\S]*?")}$`);
    if (re.test(msg)) return to;
  }
  return null;
};
let bad = 0;
for (const lang of LANGS) {
  const file = `messages/${lang}/errors/server.json`;
  const table = JSON.parse(fs.readFileSync(file, "utf8"));
  for (const [en, to] of Object.entries(table)) {
    if ((en.match(/%/g) ?? []).length !== (to.match(/%/g) ?? []).length) { console.error(`${file}: "${en}" and its text have a different number of %`); bad++; }
  }
  for (const [msg, where] of found) {
    if (matches(table, msg) === null) { console.error(`${file}: no text for "${msg}" (${where})`); bad++; }
  }
}
// Earvin, 2026-12-16: English says "access", not "role". A message that says "role" needs its English wording.
const enTable = JSON.parse(fs.readFileSync("messages/en/errors/server.json", "utf8"));
for (const [msg, where] of found) {
  if (!/\broles?\b/i.test(msg)) continue;
  const to = matches(enTable, msg);
  if (to === null || /\broles?\b/i.test(to)) { console.error(`messages/en/errors/server.json: no wording without "role" for "${msg}" (${where})`); bad++; }
}
if (bad) { console.error(`check-error-texts: ${bad} problem(s). Add the message to messages/<language>/errors/server.json.`); process.exit(1); }
console.log(`Error texts OK (${found.size} messages, ${LANGS.length} languages).`);
