// Guards for lesson L-037 (gaps G12 and G13). Runs with `npm run lint`.
//
// 1. G12: React empties a <form> when a function given to `action` finishes, also after a REFUSED save,
//    so the person had to type everything again. Forms with typed input must use
//    onSubmit={submit(...)} from useAction() (it empties the form only after a save that worked).
//    Allowed in `action`: a server action by name or with .bind(...) (sign out, view as: nothing typed).
// 2. G13: a login made by staff must set a new password first. Pages use requireArea(), saves use runAction(),
//    data routes use getReadySession(). getSession() itself (it also answers while the new password is
//    still to be set) may be used only in the files listed below.
// 3. G14 (rule #119): the browser's own yes/no and message boxes (confirm, alert, prompt) can fail inside the
//    Android app. Ask with the app's own box: <ConfirmButton> from src/components/ui/ConfirmButton.tsx.
// 4. L-030 (repeat 4): a browser test that stops part-way must report FAIL, never "all passed". Every
//    scripts/e2e/t*.cjs counts a stop as a failure: ok(false, ...) in its catch, or its summary says "(stopped early)".
// 5. L-048: words a person reads come from messages/<language>, also the browser tab title and the words a
//    screen reader says. A page title is made with generateMetadata() + getTranslations("titles"), never a fixed
//    `metadata = { title: "..." }`; aria-label, title and placeholder hold no fixed English sentence; no fixed "← Back".
// 6. L-048 (role names, 2026-12-16): a role's name in app.roles is English. A file that reads it (r.name as role…,
//    roleName, "select key, name … from app.roles") must show it through roleLabeler() from src/lib/role-label.ts.
// 7. Earvin, 2026-12-16: in Chinese the word for role is 权限 / 權限 ("access not role anymore"), never 角色.
// 8. Earvin, 2026-12-16: "in english should be access but still role is showing": no English text a person reads
//    (messages/en, CHANGELOG.md) says "role"; database messages that say it are re-worded in messages/en/errors/server.json.
// 9. L-042 (repeat 5, 2026-12-17): the packing screen of one order opens in three ways (start button, items,
//    "already packed"). A browser test opens it with openPacking() from scripts/e2e/lib.cjs, never by its address alone.
// 10. L-047 (repeated 2026-12-17): a browser test proves "this step made N rows" by counting the same rows before
//    and after the step, never by counting rows of the last minutes (other tests make rows in the same minutes).
import fs from "node:fs";
import path from "node:path";

const SESSION_ALLOWED = new Set([
  "src/lib/auth.ts", // defines it
  "src/lib/actions.ts", // runAction: refuses with a clear message while the password is pending
  "src/app/actions/account.ts", // clearMustChangePassword: must work while pending
  "src/app/actions/common.ts", // language choice: allowed on the "set a new password" page
]);

const inlineAction = /\baction=\{\s*(\(|async\b|function\b)/;
const sessionCall = /\bgetSession\s*\(/;
const sessionImport = /import\s*\{[^}]*\bgetSession\b[^}]*\}\s*from\s*["']@\/lib\/auth["']/;

const browserBox = /(?<![\w.$])(?:window\.)?(confirm|alert|prompt)\(/;

const fixedTitle = /export\s+const\s+metadata\b[^;]*\btitle\s*:\s*["'`]/s;
const fixedAttr = /\b(aria-label|title)="[A-Z][a-z]+(?: [a-z]+)*"/;
const fixedBack = />\s*← Back\s*</;
const langHits = [];
const roleRead = /\bas role(_name)?\b|\.roleName\b|select key, name\b[^`]*from app\.roles/;
const ROLE_ALLOWED = new Set(["src/lib/auth.ts", "src/lib/role-label.ts"]);
const formHits = [];
const boxHits = [];
const sessionHits = [];
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name).split(path.sep).join("/");
    if (e.isDirectory()) { walk(p); continue; }
    if (!/\.(ts|tsx)$/.test(e.name)) continue;
    const text = fs.readFileSync(p, "utf8");
    if (e.name.endsWith(".tsx")) {
      text.split("\n").forEach((line, i) => { if (inlineAction.test(line)) formHits.push(`${p}:${i + 1}`); });
    }
    text.split("\n").forEach((line, i) => { if (browserBox.test(line)) boxHits.push(`${p}:${i + 1}`); });
    if (p !== "src/app/layout.tsx" && fixedTitle.test(text)) langHits.push(`${p} (fixed page title)`);
    if (e.name.endsWith(".tsx")) text.split("\n").forEach((line, i) => { if (fixedAttr.test(line) || fixedBack.test(line)) langHits.push(`${p}:${i + 1}`); });
    if (!ROLE_ALLOWED.has(p) && roleRead.test(text) && !text.includes("roleLabeler")) langHits.push(`${p} (role name shown without roleLabeler)`);
    if (!SESSION_ALLOWED.has(p) && sessionImport.test(text)) {
      text.split("\n").forEach((line, i) => { if (sessionCall.test(line)) sessionHits.push(`${p}:${i + 1}`); });
      if (!sessionCall.test(text)) sessionHits.push(`${p} (import)`);
    }
  }
}
walk("src");

let bad = false;
if (formHits.length) {
  bad = true;
  console.error("A form runs a function in `action` (it empties itself after a refused save). Use onSubmit={submit(...)} from useAction():\n  " + formHits.join("\n  "));
}
if (sessionHits.length) {
  bad = true;
  console.error("getSession() used outside the allowed files (it skips the \"set a new password first\" rule). Use requireArea(), runAction() or getReadySession():\n  " + sessionHits.join("\n  "));
}
if (boxHits.length) {
  bad = true;
  console.error("The browser's own confirm/alert/prompt box is used (it can fail inside the Android app). Use <ConfirmButton> from @/components/ui/ConfirmButton:\n  " + boxHits.join("\n  "));
}
if (langHits.length) {
  bad = true;
  console.error("English words written into a screen (they stay English when another language is chosen). Put them in messages/<language> and use t():\n  " + langHits.join("\n  "));
}
const zhRole = [];
for (const lang of ["zh-Hans", "zh-Hant"]) {
  const walkMsg = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkMsg(p);
    else if (fs.readFileSync(p, "utf8").includes("角色")) zhRole.push(p);
  } };
  walkMsg(path.join("messages", lang));
}
if (zhRole.length) {
  bad = true;
  console.error("Chinese text uses 角色 for role; Earvin asked for 权限 / 權限 (rule 7):\n  " + zhRole.join("\n  "));
}
// rule 8: values only ({role} placeholders and the English keys of errors/server.json are not shown)
const enRole = [];
const roleWord = /\broles?\b/i;
const strings = (v) => typeof v === "string" ? [v] : v && typeof v === "object" ? Object.values(v).flatMap(strings) : [];
const walkEn = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
  const p = path.join(d, e.name);
  if (e.isDirectory()) walkEn(p);
  else if (p.endsWith(".json")) for (const v of strings(JSON.parse(fs.readFileSync(p, "utf8")))) if (roleWord.test(v.replace(/\{[^}]*\}/g, ""))) enRole.push(`${p}: ${v}`);
} };
walkEn(path.join("messages", "en"));
fs.readFileSync("CHANGELOG.md", "utf8").split("\n").forEach((l, i) => { if (roleWord.test(l)) enRole.push(`CHANGELOG.md:${i + 1}: ${l}`); });
if (enRole.length) {
  bad = true;
  console.error('English text says "role"; Earvin asked for "access" (rule 8):\n  ' + enRole.join("\n  "));
}
const e2e = "scripts/e2e";
const quietStops = fs.readdirSync(e2e).filter((f) => /^t\d+.*\.cjs$/.test(f))
  .filter((f) => { const t = fs.readFileSync(path.join(e2e, f), "utf8"); return !/\bok\(false\b/.test(t) && !t.includes("(stopped early)"); });
if (quietStops.length) {
  bad = true;
  console.error("A browser test does not count a stop as a failure (it could say \"all passed\" after stopping). Call ok(false, ...) in its catch:\n  " + quietStops.join("\n  "));
}
const blindPacking = fs.readdirSync(e2e).filter((f) => /^t\d+.*\.cjs$/.test(f))
  .filter((f) => /\/staff\/packing\/\$\{/.test(fs.readFileSync(path.join(e2e, f), "utf8")));
if (blindPacking.length) {
  bad = true;
  console.error("A browser test opens the packing screen of an order by its address; use openPacking(page, orderId) from lib.cjs, the screen opens in three ways (rule 9):\n  " + blindPacking.join("\n  "));
}
// rule 10 (L-047, repeated 2026-12-17 in t51 and again in t52): rows "of the last minutes" also hold what other tests made
const timeWindows = fs.readdirSync(e2e).filter((f) => /^t\d+.*\.cjs$/.test(f))
  .filter((f) => /now\(\)\s*-\s*interval/i.test(fs.readFileSync(path.join(e2e, f), "utf8")));
if (timeWindows.length) {
  bad = true;
  console.error("A browser test counts rows of the last minutes (now() - interval); other tests make rows in the same minutes. Count the same rows before and after the step (rule 10):\n  " + timeWindows.join("\n  "));
}
if (bad) process.exit(1);
console.log("check-app-guards: OK");
