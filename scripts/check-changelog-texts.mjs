// Guard (Earvin, 2026-12-15: "translate the What's new page too"): the "What's new" page shows
// messages/<language>/changelog.md to people who chose that language. Every version in /CHANGELOG.md must be
// there too, in the same order, with the same number of points, and no point may be the English text copied.
// Runs in npm run lint.
import fs from "node:fs";
import path from "node:path";

const LANGS = ["zh-Hans", "zh-Hant", "tl"];
const CJK = /[㐀-鿿]/;

/** "## 0.9.0 — 2026-12-15" -> { head, points[] }; text before the first "## " is a note for developers. */
function versions(md) {
  const out = [];
  for (const line of md.split("\n")) {
    const l = line.trimEnd();
    if (l.startsWith("## ")) out.push({ head: l.slice(3).replace(/\s*\[critical\]\s*/i, "").trim(), points: [] });
    else if (out.length && (l.startsWith("- ") || l.startsWith("* "))) out.at(-1).points.push(l.slice(2).trim());
  }
  return out;
}

const en = versions(fs.readFileSync("CHANGELOG.md", "utf8"));
if (!en.length) { console.error("check-changelog-texts: CHANGELOG.md has no versions (## lines)"); process.exit(1); }
const problems = [];
for (const lang of LANGS) {
  const file = path.join("messages", lang, "changelog.md");
  if (!fs.existsSync(file)) { problems.push(`${file} is missing`); continue; }
  const tr = versions(fs.readFileSync(file, "utf8"));
  const byHead = new Map(tr.map((v) => [v.head, v]));
  const both = en.filter((v) => byHead.has(v.head)).map((v) => v.head);
  const trOrder = tr.filter((v) => both.includes(v.head)).map((v) => v.head);
  if (both.join("|") !== trOrder.join("|")) problems.push(`${file}: the versions are not in the same order as in CHANGELOG.md`);
  en.forEach((v) => {
    const t = byHead.get(v.head);
    if (!t) { problems.push(`${file}: version "${v.head}" is missing (translate the new notes)`); return; }
    if (t.points.length !== v.points.length) problems.push(`${file}: version "${v.head}" has ${t.points.length} points, CHANGELOG.md has ${v.points.length}`);
    t.points.forEach((p, k) => {
      if (p === v.points[k]) problems.push(`${file}: version "${v.head}" point ${k + 1} is the English text`);
      if (lang.startsWith("zh") && !CJK.test(p)) problems.push(`${file}: version "${v.head}" point ${k + 1} has no Chinese`);
    });
  });
  for (const t of tr) if (!en.some((v) => v.head === t.head)) problems.push(`${file}: version "${t.head}" is not in CHANGELOG.md`);
}
if (problems.length) {
  console.error(`What's new notes not translated (${problems.length}):\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log(`What's new notes OK (${en.length} versions, ${LANGS.length} languages)`);
