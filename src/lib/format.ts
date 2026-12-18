// Display helpers. All dates shown in Philippine time.
const TZ = "Asia/Manila";

export function peso(n: number | string | null | undefined): string {
  if (n === null || n === undefined || n === "") return "—";
  const v = typeof n === "string" ? Number(n) : n;
  return "₱" + v.toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function qty(n: number | string | null | undefined): string {
  if (n === null || n === undefined) return "—";
  const v = Number(n);
  return Number.isInteger(v) ? String(v) : v.toLocaleString("en-PH", { maximumFractionDigits: 3 });
}

const LOCALE_MAP: Record<string, string> = { en: "en-PH", "zh-Hans": "zh-CN", "zh-Hant": "zh-TW", tl: "fil-PH" };

export function date(d: string | Date | null | undefined, locale = "en"): string {
  if (!d) return "—";
  const v = typeof d === "string" ? new Date(d.length === 10 ? d + "T00:00:00+08:00" : d) : d;
  return v.toLocaleDateString(LOCALE_MAP[locale] ?? "en-PH", { timeZone: TZ, year: "numeric", month: "short", day: "numeric" });
}

export function dateTime(d: string | Date | null | undefined, locale = "en"): string {
  if (!d) return "—";
  const v = typeof d === "string" ? new Date(d) : d;
  return v.toLocaleString(LOCALE_MAP[locale] ?? "en-PH", { timeZone: TZ, month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** Clock time only, in the person's language (6:05 PM; Simplified Chinese 18:05; Traditional Chinese 下午6:05). */
export function timeOf(d: string | Date, locale = "en"): string {
  const v = typeof d === "string" ? new Date(d) : d;
  return v.toLocaleTimeString(LOCALE_MAP[locale] ?? "en-PH", { timeZone: TZ, hour: "numeric", minute: "2-digit" });
}

export function todayManila(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: TZ });
}

/** A pack weight (saved in grams) for people: "500 g", "1 kg", "1.5 kg". Null when no weight is saved. */
export function packWeight(grams: number | string | null | undefined): string | null {
  if (grams === null || grams === undefined || grams === "") return null;
  const g = Number(grams);
  if (!Number.isFinite(g) || g <= 0) return null;
  return g >= 1000 ? `${Number((g / 1000).toFixed(3))} kg` : `${Number(g.toFixed(2))} g`;
}

/** Products with the same name (capitals and extra spaces aside) are one product in several sizes (Earvin, 2026-12-18).
 *  The database uses the same rule: lower(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g')). */
export function productNameKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/** Sizes from small to large; a product without a weight last. */
export function bySizeThenSku<T extends { pack_weight_g?: unknown; sku?: unknown }>(a: T, b: T): number {
  const w = (x: T) => (x.pack_weight_g === null || x.pack_weight_g === undefined || x.pack_weight_g === "" ? Infinity : Number(x.pack_weight_g));
  return w(a) - w(b) || String(a.sku ?? "").localeCompare(String(b.sku ?? ""));
}

/** A product name with its pack weight, so the same product in two weights can be told apart: "Wagyu-Style Cubes · 1 kg". */
export function nameWithWeight(name: string, grams: number | string | null | undefined): string {
  return withWeight(name, packWeight(grams));
}

/** A name followed by a weight that is already written out ("1 kg"); the name alone when there is none.
 *  The number and its unit are joined by a no-break space, so a narrow phone never splits "1 kg" over two lines. */
export function withWeight(name: string, weight: string | null | undefined): string {
  return weight ? `${name} · ${weight.replace(" ", "\u00A0")}` : name;
}

/** Pick the product/category name in the user's language (fallback English). */
export function localName(row: Record<string, unknown> | null | undefined, locale: string, base = "name"): string {
  if (!row) return "";
  const key = locale === "zh-Hans" ? `${base}_zh_hans` : locale === "zh-Hant" ? `${base}_zh_hant` : locale === "tl" ? `${base}_tl` : base;
  return String((row[key] as string) || (row[base] as string) || "");
}
