#!/usr/bin/env node
// Guard: every button and form that saves is switched off while it saves (rule #67/#85 "saves are safe
// against double taps"; Earvin, 2026-12-17: "nothing checks every form against a double tap ... verify this").
//
// What it reads: every "use client" file in src/. What counts as "starts a save":
//   - a Server Action (a function imported from a "use server" file), called directly or through send(action, ...),
//   - run(...) / submit(...) of useAction(),
//   - a write to the app's own API (postJson(...), api(... method ...), fetch(... method ...)),
//   - a login/code/upload call of the login service (supabaseBrowser().auth..., uploadToSignedUrl),
//   - or a function in the same file that does one of these.
// Rules (npm run lint runs this):
//   1. A button (or any element with a handler) that starts a save has disabled={...} naming the screen's
//      "saving" flag (pending, busy, saving, sending, placing, checking, undoing, uploading, working).
//   2. A form that starts a save has every submit button switched off the same way (a submit button that is
//      switched off also stops the Enter key from sending the form again).
//   3. Sent through <ConfirmButton>: its disabled={...} names the saving flag (the box's own OK button uses it).
// A place where a second tap is right or harmless says why: a comment "double-tap-ok: <reason>" on the
// element's line or in the 2 lines above it. No reason, no pass.
// `--list` prints every element that starts a save (the list for the build notes).
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, dirname, normalize } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const SRC = join(ROOT, "src");
const LIST = process.argv.includes("--list");
const FLAG = /\b(pending|busy|saving|sending|placing|checking|undoing|uploading|working)\b/;
/** Server Actions that only open or close a view (no row is added or changed twice by a second tap). */
const VIEW_ONLY = { signOut: "logs out; a second tap finds nobody logged in", startViewAs: "opens the app as that person; a second tap opens the same view", stopViewAs: "closes that view" };

const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : /\.tsx?$/.test(e.name) ? [join(d, e.name)] : []);
const files = walk(SRC);
const text = Object.fromEntries(files.map((f) => [f, readFileSync(f, "utf8")]));
const isServer = (f) => /^\s*["']use server["']/m.test(text[f].slice(0, 300));
const isClient = (f) => /^\s*["']use client["']/m.test(text[f].slice(0, 300));
const serverFiles = new Set(files.filter(isServer).map((f) => f.replace(/\.tsx?$/, "")));
const resolve = (from, spec) => spec.startsWith("@/") ? join(SRC, spec.slice(2)) : normalize(join(dirname(from), spec));

/** The text of one JSX opening tag that starts at `at` (strings and {...} may hold ">"). */
function openingTag(s, at) {
  let depth = 0, quote = null, j = at;
  for (; j < s.length; j++) {
    const c = s[j];
    if (quote) { if (c === quote && s[j - 1] !== "\\") quote = null; continue; }
    if (c === '"' || c === "'" || c === "`") { quote = c; continue; }
    if (c === "{") depth++; else if (c === "}") depth--;
    else if (c === ">" && depth === 0 && s[j - 1] !== "=") break;
  }
  return s.slice(at, j + 1);
}
/** The {...} value of an attribute inside a tag text, or null. */
function attr(tag, name) {
  const m = tag.match(new RegExp(`\\b${name}=\\{`));
  if (!m) return null;
  let k = m.index + m[0].length, d = 1; const start = k;
  while (k < tag.length && d > 0) { if (tag[k] === "{") d++; else if (tag[k] === "}") d--; k++; }
  return tag.slice(start, k - 1);
}
const noStrings = (v) => v.replace(/"[^"\n]*"|'[^'\n]*'/g, '""');
const lineOf = (s, i) => s.slice(0, i).split("\n").length;
/** The same text with every comment blanked out (same length, same lines), so an example inside a comment is not read as an element. */
const noComments = (s) => s.replace(/\/\*[\s\S]*?\*\/|(^|[\s;{}()])\/\/[^\n]*/g, (c) => c.replace(/[^\n]/g, " "));
const reasonNear = (s, line) => s.split("\n").slice(Math.max(0, line - 3), line).join("\n").match(/double-tap-ok:\s*([^*}\n]+)/)?.[1]?.trim() ?? null;

const problems = [], listed = [];
let count = 0;
for (const f of files.filter(isClient)) {
  const s = text[f], rel = relative(ROOT, f);
  const actions = new Set();
  for (const m of s.matchAll(/import\s*\{([^}]+)\}\s*from\s*["']([^"']+)["']/g)) {
    const r = resolve(f, m[2]);
    if (!serverFiles.has(r) && !serverFiles.has(join(r, "index"))) continue;
    for (const n of m[1].split(",")) { const nm = n.trim().split(/\s+as\s+/).pop().trim(); if (nm && !nm.startsWith("type ") && !VIEW_ONLY[nm]) actions.add(nm); }
  }
  const usesAction = /\buseAction\(\)/.test(s);
  // a saving action is called through send(action, ...) since 0.11.2 (one key per save, scripts/check-save-key.mjs)
  const usesSend = /import\s*\{[^}]*\bsend\b[^}]*\}\s*from\s*["']@\/lib\/send["']/.test(s);
  const direct = [...actions, ...(usesAction ? ["run", "submit"] : []), ...(usesSend ? ["send"] : []), "postJson"].map((n) => `\\b${n}\\s*(?:<[^>(]*>)?\\(`)
    .concat([String.raw`method:\s*["'](?:POST|PUT|PATCH|DELETE)["']`, String.raw`\.auth\.\w+\(`, String.raw`\buploadToSignedUrl\(`, String.raw`\bformAction\b`]);
  // functions of this file that save (three rounds: a function that calls a saving function also saves)
  const saving = new Set();
  for (let round = 0; round < 3; round++) {
    const words = new RegExp([...direct, ...[...saving].map((n) => `\\b${n}\\(`)].join("|"));
    for (const m of s.matchAll(/(?:async\s+)?function\s+(\w+)\s*(?:<[^>]*>)?\s*\(|const\s+(\w+)\s*=\s*(?:useCallback\()?\s*(?:async\s*)?\(/g)) {
      const name = m[1] || m[2];
      if (!/^[a-z]/.test(name)) continue;                       // a component, not a handler
      const open = s.indexOf("{", s.indexOf(")", m.index + m[0].length));
      if (open < 0) continue;
      let j = open + 1, d = 1;
      while (j < s.length && d > 0) { if (s[j] === "{") d++; else if (s[j] === "}") d--; j++; }
      if (words.test(s.slice(open, j))) saving.add(name);
    }
  }
  const starts = new RegExp([...direct, ...[...saving].map((n) => `\\b${n}\\b`)].join("|"));

  const code = noComments(s);                             // elements are looked for in the code only; the reasons are read from the comments (s)
  for (const m of code.matchAll(/<([A-Za-z][\w.]*)\b/g)) {
    if (/[\w)\]]/.test(code[m.index - 1] ?? "")) continue;   // a type argument written straight after a name (useState<...>, postJson<...>), not an element
    const tag = openingTag(code, m.index), name = m[1], line = lineOf(s, m.index);
    const handlers = [...new Set([...tag.matchAll(/\b(on[A-Z]\w*|action)=\{/g)].map((h) => h[1]))].map((h) => [h, attr(tag, h)]).filter(([, v]) => v && starts.test(noStrings(v)));
    if (!handlers.length) continue;
    count++;
    const what = `${rel}:${line} <${name}> ${handlers.map(([h, v]) => `${h}={${v.replace(/\s+/g, " ").slice(0, 60)}}`).join(" ")}`;
    const reason = reasonNear(s, line);
    const disabled = attr(tag, "disabled");
    if (name === "form") {
      const end = code.indexOf("</form>", m.index);
      const inside = code.slice(m.index + tag.length, end < 0 ? code.length : end);
      // its submit buttons: plain <button> (not type="button"), or a shared button component that is handed the flag (<SaveButton pending={pending} />)
      const buttons = [...inside.matchAll(/<button\b/g)].map((b) => openingTag(inside, b.index)).filter((b) => !/type="button"/.test(b))
        .concat([...inside.matchAll(/<[A-Z]\w*Button\b/g)].map((b) => openingTag(inside, b.index)).filter((b) => !/\bConfirmButton\b/.test(b)));
      const open = buttons.filter((b) => !FLAG.test(attr(b, "disabled") ?? attr(b, "pending") ?? ""));
      if (LIST) listed.push(`${what} [${buttons.length} submit button(s)${reason ? `; ok: ${reason}` : ""}]`);
      if (reason) continue;
      if (!buttons.length) problems.push(`${what}\n      the form has no submit button of its own to switch off`);
      else if (open.length) problems.push(`${what}\n      ${open.length} of its ${buttons.length} submit button(s) stay on while it saves: ${open[0].replace(/\s+/g, " ").slice(0, 100)}`);
      continue;
    }
    if (LIST) listed.push(`${what} [${disabled ? `disabled={${disabled.replace(/\s+/g, " ").slice(0, 50)}}` : "no disabled"}${reason ? `; ok: ${reason}` : ""}]`);
    if (reason) continue;
    if (!disabled || !FLAG.test(disabled)) problems.push(`${what}\n      it is not switched off while saving (${disabled ? `disabled={${disabled.slice(0, 50)}}` : "no disabled"})`);
  }
}
if (LIST) { console.log(listed.join("\n")); console.log(`\n${count} places start a save.`); }
if (problems.length) {
  console.error(`Double-tap guard: ${problems.length} place(s) can be tapped again while they save.\n  ` + problems.join("\n  "));
  console.error(`\nSwitch the button off while it saves (disabled={pending}), or write why a second tap is right: {/* double-tap-ok: <reason> */} in the 2 lines above.`);
  process.exit(1);
}
console.log(`Double-tap guard OK (${count} places that save, each switched off while saving or with its reason written).`);
