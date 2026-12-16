import "server-only";
import fs from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { DEFAULT_LOCALE, isLocale } from "@/i18n/config";

// Error messages in the reader's language (Earvin, 2026-12-15: "i choose mandarin but it is still in english").
// The app and the database write their messages in English; messages/<language>/errors/server.json gives each
// message in each language (English included, for re-worded messages), keyed by the English text. "%" stands for a value (a number, a name), which is
// kept as it is. Every message the code can show must be in these files (npm run lint: check-error-texts.mjs).
type Table = { exact: Map<string, string>; patterns: { re: RegExp; to: string }[] };
const cache = new Map<string, Table>();

function table(locale: string): Table {
  const hit = process.env.NODE_ENV === "production" ? cache.get(locale) : undefined;
  if (hit) return hit;
  const file = path.join(process.cwd(), "messages", locale, "errors", "server.json");
  const t: Table = { exact: new Map(), patterns: [] };
  if (fs.existsSync(file)) {
    for (const [en, to] of Object.entries(JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, string>)) {
      if (en.includes("%")) {
        const re = new RegExp(`^${en.split("%").map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("([\\s\\S]*?)")}$`);
        t.patterns.push({ re, to });
      } else t.exact.set(en, to);
    }
  }
  cache.set(locale, t);
  return t;
}

/** One English message in the given language; a message with no entry stays as it is. English has a file too
 *  (messages/en/errors/server.json) for messages whose wording changed after the database wrote them
 *  (Earvin, 2026-12-16: say "access", not "role"). No language chosen = English. */
export function errorText(locale: string | null | undefined, message: string): string {
  if (!message) return message;
  const t = table(isLocale(locale) ? locale : DEFAULT_LOCALE);
  const exact = t.exact.get(message);
  if (exact) return exact;
  for (const p of t.patterns) {
    const m = message.match(p.re);
    if (m) { let i = 1; return p.to.replace(/%/g, () => m[i++] ?? ""); }
  }
  return message;
}

/** The same, in the language of the person making this request (the NEXT_LOCALE cookie, set at login). */
export async function myErrorText(message: string): Promise<string> {
  return errorText((await cookies()).get("NEXT_LOCALE")?.value, message);
}
