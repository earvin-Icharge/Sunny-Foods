import "server-only";
import { createTranslator } from "next-intl";
import { loadMessages } from "@/i18n/messages";
import { isLocale, DEFAULT_LOCALE } from "@/i18n/config";
import { date, dateTime } from "./format";

type Values = Record<string, unknown>;
type Part = { k: string; v?: Values };
type NotifyData = { tk?: string; v?: Values; b?: Part[] };
// the key comes from the database, so the translator is asked with plain text keys
type Translate = { (key: string, values?: Record<string, string>): string; has(key: string): boolean };

/**
 * Title and body of a notification in the reader's own language (migration 0031).
 * The database saves a text key (data.tk), its values (data.v) and body parts (data.b); the words are in
 * messages/<language>/notify.json. A notification saved without a key keeps the text it was saved with.
 */
export function notifyText(lang: string | null | undefined, n: { title: string; body: string | null; data: unknown }) {
  const d = (n.data ?? {}) as NotifyData;
  if (!d.tk) return { title: n.title, body: n.body };
  const locale = isLocale(lang) ? lang : DEFAULT_LOCALE;
  const messages = loadMessages(locale);
  const t = createTranslator({ locale, messages, namespace: "notify" }) as unknown as Translate;
  const status = createTranslator({ locale, messages, namespace: "status" }) as unknown as Translate;
  const values = (v: Values | undefined) => Object.fromEntries(Object.entries(v ?? {}).map(([k, x]) => {
    const s = x == null ? "" : String(x);
    if (k === "status") return [k, status.has(s) ? status(s) : s];
    if (k === "placed") return [k, dateTime(s, locale)];
    if (k === "date" || k === "from" || k === "to") return [k, date(s, locale)];
    return [k, s];
  }));
  if (!t.has(d.tk)) throw new Error(`notify.json has no text "${d.tk}" (npm run lint checks this)`);
  const title = t(d.tk, values(d.v));
  const body = d.b?.length ? d.b.map((p) => t(p.k, values(p.v))).join(" ") : n.body;
  return { title, body };
}
