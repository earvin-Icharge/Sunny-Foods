import { getTranslations } from "next-intl/server";
import { LOCALE_LABELS, type Locale } from "@/i18n/config";

/** Words for the change-history lists in the person's language: field names, yes/no, status words, language names. */
export async function auditText(max = 80) {
  const tf = await getTranslations("fields");
  const ts = await getTranslations("status");
  const label = (f: string) => (tf.has(f) ? tf(f) : f);
  const value = (v: unknown, field = ""): string => {
    if (v === null || v === undefined || v === "") return "—";
    if (typeof v === "boolean") return v ? tf("_yes") : tf("_no");
    if (typeof v === "string" && field === "language" && v in LOCALE_LABELS) return LOCALE_LABELS[v as Locale];
    if (typeof v === "string" && /(^|_)status$/.test(field) && ts.has(v)) return ts(v);
    if (typeof v === "object") return tf("_details"); // a data block (e.g. the price calculation): raw text is unreadable in any language
    return String(v).slice(0, max);
  };
  return { label, value, system: tf("_system") };
}
