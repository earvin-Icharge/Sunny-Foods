// Guard for lesson L-017: with the postgres.js driver, `${JSON.stringify(x)}::jsonb` sends a JSON *string*,
// so the database reads nothing from it (no error!). Always pass objects with tx.json(x).
// Runs with `npm run lint`. Fails if the bad pattern appears anywhere under src/.
import fs from "node:fs";
import path from "node:path";

const bad = /\$\{\s*JSON\.stringify\([^`]*?\)\s*\}\s*::\s*jsonb?/;
const hits = [];
function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(ts|tsx|mjs)$/.test(e.name)) {
      fs.readFileSync(p, "utf8").split("\n").forEach((line, i) => { if (bad.test(line)) hits.push(`${p}:${i + 1}`); });
    }
  }
}
walk("src");
if (hits.length) {
  console.error("JSON passed to the database as a string (use tx.json(value) instead):\n  " + hits.join("\n  "));
  process.exit(1);
}
console.log("check-json-params: OK");
