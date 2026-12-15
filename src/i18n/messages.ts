import "server-only";
import fs from "node:fs";
import path from "node:path";
import type { Locale } from "./config";

// Screen text lives in /messages/<locale>/<section>.json (one file per section).
// Missing words fall back to English.
export type Messages = Record<string, unknown>;
const cache = new Map<string, Messages>();

function readLocale(locale: string): Messages {
  if (process.env.NODE_ENV === "production" && cache.has(locale)) return cache.get(locale)!;
  const dir = path.join(process.cwd(), "messages", locale);
  const out: Messages = {};
  if (fs.existsSync(dir)) {
    for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
      out[file.replace(/\.json$/, "")] = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
    }
  }
  cache.set(locale, out);
  return out;
}

function deepMerge(base: Messages, over: Messages): Messages {
  const res: Messages = { ...base };
  for (const [k, v] of Object.entries(over)) {
    res[k] = v && typeof v === "object" && !Array.isArray(v) && typeof base[k] === "object"
      ? deepMerge(base[k] as Messages, v as Messages)
      : v;
  }
  return res;
}

/** All screen text for one language, with English for any missing word. */
export function loadMessages(locale: Locale): Messages {
  return locale === "en" ? readLocale("en") : deepMerge(readLocale("en"), readLocale(locale));
}
