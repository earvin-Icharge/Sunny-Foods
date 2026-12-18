#!/usr/bin/env node
// Guard: a product is never shown without its pack weight (lesson L-051, repeat 3; Earvin, 2026-12-17:
// "Show the weight wherever it should be seen ... don't miss it any more").
//
// Two rules, both checked on every file in src/ (npm run lint runs this):
//  1. A query that reads a product's name (from the products or order-line tables) also reads pack_weight_g.
//  2. A file that reads products (tables, or a database function that gives out products) puts the weight on
//     the screen through the one formatter in src/lib/format.ts (packWeight / nameWithWeight / withWeight,
//     or packLabel / withReportWeights which use it).
// A place that truly needs no weight says why: a comment "weight-ok: <reason>" in the 3 lines above the
// query (rule 1), or a line in NO_WEIGHT_FILES below (rule 2). No reason, no pass.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const SRC = join(ROOT, "src");

/** Files that read products but show no product name to a person. Each needs its reason. */
const NO_WEIGHT_FILES = {
  "src/lib/format.ts": "the formatter itself",
  "src/app/agent/(app)/orders/page.tsx": "hands the order lines to AgentOrderCard, which shows the weight",
  "src/app/agent/(app)/orders/[id]/page.tsx": "hands the order lines to AgentOrderCard, which shows the weight",
  "src/app/api/portal/orders/[id]/route.ts": "sends pack_weight_g to OrderDetailView, which shows the weight",
  "src/app/staff/(app)/orders/actions.ts": "asks the order price for the form; OrderForm and ErrorList show the names",
  "src/app/staff/(app)/agents/actions.ts": "saves commission rules; shows no product",
  "src/app/staff/(app)/customers/actions.ts": "saves special prices and employee limits; shows no product",
  "src/app/staff/(app)/pricing/actions.ts": "saves tier prices; shows no product",
  "src/app/staff/(app)/products/actions.ts": "saves a product; shows no product",
  "src/app/staff/(app)/customers/page.tsx": "counts discussed prices that wait; names no product",
  "src/app/staff/(app)/pricing/page.tsx": "counts fixed prices per tier; names no product",
  "src/app/staff/(app)/products/categories/page.tsx": "counts the products of a category; names no product",
  "src/app/staff/(app)/products/raw/page.tsx": "counts the products cut from each raw item; names no product",
};

const PRODUCT_TABLES = /\bapp\.(products|v_products|order_items|v_order_items)\b/;
const PRODUCT_SOURCES = new RegExp([
  PRODUCT_TABLES.source,
  String.raw`\bapp\.(portal_catalog|public_catalog|sauce_products|dashboard|report|agent_orders|quote_order|trash_list|v_batch_stock|stock_count_lines|stock_movements|commission_rules|employee_limits|customer_prices|customer_price_requests|tier_prices|cart_items)\b`,
  String.raw`\bproduct_name\b`,
].join("|"));
const SHOWS_WEIGHT = /\b(packWeight|nameWithWeight|withWeight|packLabel|withReportWeights)\b/;
const READS_NAME = /\b(product_name|[a-z]{1,3}\.name|name)\b/;

function files(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
  });
}

const problems = [];
for (const file of files(SRC)) {
  const rel = relative(ROOT, file);
  const text = readFileSync(file, "utf8");
  // rule 1: each query on its own
  for (const m of text.matchAll(/`([^`]*)`/g)) {
    const q = m[1];
    if (!/\bselect\b/i.test(q) || !PRODUCT_TABLES.test(q)) continue;
    const reads = q.replace(/\bname_(zh_hans|zh_hant|tl)\b/g, "");
    const namesProduct = /\bproduct_name\b/.test(reads) || /\b(p|pr|pm|i)\.name\b/.test(reads) || /select\s+id,\s*name\b/i.test(reads) || /\b(p|pr|i)\.\*/.test(reads) || /select \*/i.test(reads);
    if (!namesProduct || /pack_weight_g|\.\*|select \*/.test(q)) continue;
    const line = text.slice(0, m.index).split("\n").length;
    const above = text.split("\n").slice(Math.max(0, line - 4), line).join("\n");
    if (/weight-ok:\s*\S+/.test(above)) continue;
    problems.push(`${rel}:${line}  this query reads a product's name without pack_weight_g`);
  }
  // rule 2: the file as a whole
  if (PRODUCT_SOURCES.test(text) && !SHOWS_WEIGHT.test(text) && !(rel in NO_WEIGHT_FILES) && READS_NAME.test(text)) {
    problems.push(`${rel}  reads products but never uses the weight formatter (nameWithWeight / withWeight / packWeight)`);
  }
}
for (const f of Object.keys(NO_WEIGHT_FILES)) {
  try { statSync(join(ROOT, f)); } catch { problems.push(`${f}  is on the no-weight list but does not exist: remove it from scripts/check-product-weight.mjs`); }
}
if (problems.length) {
  console.error("check-product-weight: a product is shown without its pack weight, or the reason is missing:\n  " + problems.join("\n  "));
  console.error('\nFix: read pack_weight_g and show the name with nameWithWeight() from src/lib/format.ts.\nIf no person sees a product name there, write the reason ("weight-ok: ..." above the query, or NO_WEIGHT_FILES).');
  process.exit(1);
}
console.log("check-product-weight: OK (every place that reads a product shows its pack weight, or says why not)");
