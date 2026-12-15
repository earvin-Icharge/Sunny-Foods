// Guard (lesson L-032): shows WHERE the settings file points, without ever printing a key or password.
// Usage: node scripts/env-hosts.mjs [file]     (default .env.local)
import fs from "node:fs";
const file = process.argv[2] ?? ".env.local";
if (!fs.existsSync(file)) { console.log(`${file}: not found`); process.exit(1); }
for (const line of fs.readFileSync(file, "utf8").split("\n")) {
  const at = line.indexOf("=");
  if (at < 1 || line.trim().startsWith("#")) continue;
  const name = line.slice(0, at).trim(), value = line.slice(at + 1).trim().replace(/^["']|["']$/g, "");
  let shown = value ? "set" : "not set";
  if (/^(https?|postgres(ql)?):\/\//.test(value)) { try { shown = `points to ${new URL(value).host}`; } catch { shown = "set (not a readable address)"; } }
  console.log(`${name}: ${shown}`);
}
