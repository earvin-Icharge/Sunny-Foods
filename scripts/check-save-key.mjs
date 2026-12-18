#!/usr/bin/env node
// Guard: one key per save (rule #67/#85 "use a unique key"; Earvin, 2026-12-18: "Build unique key").
//
// How it works in the app: a screen calls a saving Server Action through send(action, ...values)
// (src/lib/send.ts). send() gives the save a key of its own and hands it to the action as one extra last value;
// keyedAction() (src/lib/save-key.ts), which every saving action is defined through, takes it off again; the
// server (runAction in src/lib/actions.ts) writes the key in the same database step as the save, so the same save
// arriving twice is saved once.
// A saving action that is not defined through keyedAction(), or that a screen calls without send(), has NO key,
// and nothing would notice. This guard notices.
//
// What counts as a saving action: an exported function of a "use server" file that saves through runAction().
// Rules (npm run lint runs this):
//   1. A saving action is defined as   export const NAME = keyedAction(async function NAME(...) { ... });
//   2. Outside "use server" files, a saving action is only ever used as the first value of send(...):
//          run(() => send(saveCustomer, id, fd))
//      Any other use (called directly, handed on as a value) fails, unless a comment "save-key-ok: <reason>"
//      stands on its line or in the 2 lines above it.
//   3. A save that is left out of the keys on the server (runAction / apiWrite with noKey) gives its reason as a
//      written text of 20 letters or more.
//   4. The parts are in place: the server writes and reads app.save_keys inside runAction, keyedAction() takes the
//      key off the values, send() hands it over, the order app's api() sends the "Idempotency-Key" header and
//      apiWrite reads it.
//   5. No screen writes to the app's own API with a bare fetch() (it would carry no key): use api() / postJson().
// `--list` prints every saving action and the places it is sent from (the list for the build notes).
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, dirname, normalize } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const SRC = join(ROOT, "src");
const LIST = process.argv.includes("--list");

const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : /\.tsx?$/.test(e.name) ? [join(d, e.name)] : []);
const files = walk(SRC);
const text = Object.fromEntries(files.map((f) => [f, readFileSync(f, "utf8")]));
const rel = (f) => relative(ROOT, f);
const isServer = (f) => /^\s*["']use server["']/.test(text[f].slice(0, 300));
const resolve = (from, spec) => spec.startsWith("@/") ? join(SRC, spec.slice(2)) : normalize(join(dirname(from), spec));
const lineOf = (s, at) => s.slice(0, at).split("\n").length;

/**
 * The same text with comments blanked (same length, same lines), so a word in a comment is not read as code.
 * words: also blank what stands inside "...", '...' and the text parts of `...` (a text key such as
 * t("placeOrder") is not the action). Code inside `${...}` stays code.
 */
function noComments(s, words = false) {
  let out = "", i = 0;
  const stack = [{ mode: "code", depth: 0 }];      // code | "..." | '...' | template
  const blank = (c) => (c === "\n" ? c : " ");
  while (i < s.length) {
    const top = stack[stack.length - 1], c = s[i], d = s[i + 1];
    if (top.mode === '"' || top.mode === "'") {
      if (c === "\\") { out += words ? "  " : c + (d ?? ""); i += 2; continue; }
      if (c === top.mode || c === "\n") { stack.pop(); out += c; i++; continue; }
      out += words ? blank(c) : c; i++; continue;
    }
    if (top.mode === "template") {
      if (c === "\\") { out += words ? "  " : c + (d ?? ""); i += 2; continue; }
      if (c === "`") { stack.pop(); out += c; i++; continue; }
      if (c === "$" && d === "{") { stack.push({ mode: "code", depth: 0 }); out += "${"; i += 2; continue; }
      out += words ? blank(c) : c; i++; continue;
    }
    if (c === '"' || c === "'") { stack.push({ mode: c }); out += c; i++; continue; }
    if (c === "`") { stack.push({ mode: "template" }); out += c; i++; continue; }
    if (c === "/" && d === "/") { while (i < s.length && s[i] !== "\n") { out += " "; i++; } continue; }
    if (c === "/" && d === "*") {
      const end = s.indexOf("*/", i + 2); const stop = end < 0 ? s.length : end + 2;
      out += s.slice(i, stop).replace(/[^\n]/g, " "); i = stop; continue;
    }
    if (c === "{") top.depth++;
    if (c === "}") { if (top.depth === 0 && stack.length > 1) { stack.pop(); out += c; i++; continue; } top.depth--; }
    out += c; i++;
  }
  return out;
}

// ---- 1. the saving actions ----------------------------------------------------------------------------------
const problems = [];
const saving = new Map();        // "<file without ending>#<name>" -> { file, name, uses: [] }
const notKeyed = [];             // Server Actions that do not save through runAction (login, language, view-as ...)
for (const f of files.filter(isServer)) {
  const s = text[f], code = noComments(s);
  // defined the right way: export const NAME = keyedAction(async function NAME(...) { ... });
  for (const m of code.matchAll(/^export const (\w+) = keyedAction\(async function (\w+)\s*(?:<[^>]*>)?\(/gm)) {
    if (m[1] !== m[2]) problems.push(`${rel(f)}:${lineOf(code, m.index)}  "${m[1]}" wraps a function named "${m[2]}": give both the same name.`);
    saving.set(f.replace(/\.tsx?$/, "") + "#" + m[1], { file: f, name: m[1], uses: [] });
  }
  // a plain exported function: fine when it does not save through runAction (login, language, view-as ...)
  for (const m of code.matchAll(/^export async function (\w+)\s*(?:<[^>]*>)?\(/gm)) {
    const end = code.indexOf("\nexport ", m.index + 1);
    if (/\brunAction\(/.test(code.slice(m.index, end > 0 ? end : code.length))) {
      problems.push(`${rel(f)}:${lineOf(code, m.index)}  "${m[1]}" saves through runAction but takes no key: define it as  export const ${m[1]} = keyedAction(async function ${m[1]}(...) { ... });  (src/lib/save-key.ts).`);
    } else notKeyed.push(`${rel(f)}: ${m[1]}`);
  }
  // any other exported thing in an action file is not known to this guard
  for (const m of code.matchAll(/^export (?!const \w+ = keyedAction\(async function |async function |type |interface )[^\n]*/gm)) {
    problems.push(`${rel(f)}:${lineOf(code, m.index)}  an action file exports something this guard does not know: ${m[0].slice(0, 60)}`);
  }
}

// ---- 2. every use outside "use server" files ----------------------------------------------------------------
for (const f of files.filter((x) => !isServer(x))) {
  const raw = text[f];
  let code = noComments(raw);
  const local = new Map();       // local name -> saving action
  for (const m of code.matchAll(/import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*["']([^"']+)["']/g)) {
    const target = resolve(f, m[2]);
    for (const part of m[1].split(",").map((x) => x.trim()).filter(Boolean)) {
      const [name, as] = part.replace(/^type\s+/, "").split(/\s+as\s+/);
      const hit = saving.get(target + "#" + name);
      if (hit) local.set(as ?? name, hit);
    }
  }
  if (!local.size) continue;
  const imports = [...code.matchAll(/import\s+(?:type\s+)?\{[^}]*\}\s*from\s*["'][^"']+["'];?/g)];
  code = noComments(raw, true);
  for (const m of imports) code = code.slice(0, m.index) + m[0].replace(/[^\n]/g, " ") + code.slice(m.index + m[0].length);
  const lines = raw.split("\n");
  for (const [name, action] of local) {
    for (const m of code.matchAll(new RegExp(`(?<![\\w.$])${name}(?![\\w$])`, "g"))) {
      const line = lineOf(code, m.index);
      const viaSend = /\bsend\(\s*$/.test(code.slice(Math.max(0, m.index - 40), m.index));
      const reason = lines.slice(Math.max(0, line - 3), line).join("\n").match(/save-key-ok:\s*(\S.{8,})/);
      action.uses.push({ at: `${rel(f)}:${line}`, how: viaSend ? "send" : reason ? `reason: ${reason[1].replace(/\s*\*\/\}?\s*$/, "").trim()}` : "NO KEY" });
      if (!viaSend && !reason) problems.push(`${rel(f)}:${line}  "${name}" is used without send(): write send(${name}, ...) (src/lib/send.ts), or give the reason in a comment "save-key-ok: <reason>".`);
    }
  }
}

// ---- 3. noKey always with a reason --------------------------------------------------------------------------
const noKeys = [];
for (const f of files) {
  const code = noComments(text[f]);
  for (const m of code.matchAll(/\bnoKey\s*:\s*/g)) {
    if (/src\/lib\/actions\.ts$|_lib\/server\.ts$/.test(f) && !/["'`]/.test(code[m.index + m[0].length])) continue;   // the wrappers hand the value on
    const rest = code.slice(m.index + m[0].length, m.index + m[0].length + 400);
    const reasons = [...rest.split(/\n/)[0].matchAll(/"([^"]*)"/g)].map((x) => x[1]);
    const line = lineOf(code, m.index);
    if (!reasons.some((r) => r.replace(/[^\p{L}]/gu, "").length >= 20)) problems.push(`${rel(f)}:${line}  noKey needs its reason as a written text (20 letters or more) on the same line.`);
    else noKeys.push(`${rel(f)}:${line}  ${reasons.filter((r) => r.replace(/[^\p{L}]/gu, "").length >= 20).join(" / ")}`);
  }
}

// ---- 4. the parts are in place -------------------------------------------------------------------------------
const need = (file, pattern, what) => {
  const f = join(SRC, file);
  if (!text[f] || !pattern.test(noComments(text[f]))) problems.push(`src/${file}: ${what}`);
};
need("lib/actions.ts", /insert into app\.save_keys \(key\) values \(\$\{key\}\) on conflict \(key\) do nothing returning key/, "runAction no longer writes the save's key before the save.");
need("lib/actions.ts", /update app\.save_keys set result/, "runAction no longer stores the first answer with the key.");
need("lib/actions.ts", /saveKeyRequired\(\)/, "runAction no longer refuses a save without a key in the tests.");
need("lib/save-key.ts", /mark\[SAVE_KEY_MARK\][\s\S]*SCREEN_KEY\.test\(key\)[\s\S]*withSaveKey\(key, sha256\(id \+ "\|" \+ stableText\(args\)\)/, "keyedAction() no longer takes the key off the values and sets it for the action.");
need("lib/send.ts", /\(\.\.\.args, \{ \[SAVE_KEY_MARK\]: key \}\)/, "send() no longer hands the key to the action.");
need("lib/portal-client.ts", /headers\["Idempotency-Key"\] = saveKeyFor\(print\)/, "api() no longer sends the Idempotency-Key header with a write.");
need("app/api/portal/_lib/server.ts", /get\("idempotency-key"\)[\s\S]*withSaveKey\(key, sha256\("api\|" \+ stableText\(sent\)\), save\)/, "apiWrite no longer reads the Idempotency-Key header.");

// ---- 5. no bare fetch() write to the app's own API -----------------------------------------------------------
for (const f of files.filter((x) => !isServer(x) && !/src\/lib\/portal-client\.ts$/.test(x))) {
  const code = noComments(text[f]);
  for (const m of code.matchAll(/\bfetch\(\s*([`"'])\/api\/portal[^)]*?method\s*:/g)) {
    problems.push(`${rel(f)}:${lineOf(code, m.index)}  a write to the app's own API with a bare fetch() carries no key: use api() or postJson() (src/lib/portal-client.ts).`);
  }
}

const all = [...saving.values()].sort((a, b) => (rel(a.file) + a.name).localeCompare(rel(b.file) + b.name));
const sent = all.flatMap((a) => a.uses).filter((u) => u.how === "send").length;
const reasoned = all.flatMap((a) => a.uses).filter((u) => u.how.startsWith("reason")).length;
const unused = all.filter((a) => !a.uses.length);
if (LIST) {
  for (const a of all) console.log(`${rel(a.file).replace("src/", "")}  ${a.name}\n` + (a.uses.length ? a.uses.map((u) => `      ${u.how.padEnd(6)} ${u.at}`).join("\n") : "      (no screen uses it)"));
  console.log("\nLeft out of the keys on the server (noKey), each with its reason:\n" + noKeys.map((x) => "  " + x).join("\n"));
  console.log("\nServer Actions that do not save through runAction (they get no key):\n" + notKeyed.map((x) => "  " + x).join("\n"));
}
if (saving.size < 100) problems.push(`Only ${saving.size} saving actions were found (there were 123 on 2026-12-18): this guard no longer reads the action files right.`);
if (problems.length) {
  console.error("Save-key guard FAILED:\n" + problems.map((p) => "  " + p).join("\n"));
  process.exit(1);
}
console.log(`Save-key guard OK (${saving.size} saving actions; sent with a key from ${sent} places, ${reasoned} with a written reason, ${unused.length} not used by any screen; ${noKeys.length} left out on the server with a reason).`);
