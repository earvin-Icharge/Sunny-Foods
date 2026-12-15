// HR part: shared lists (safe to import in client components). The database checks the same lists (migration 0028).
export const EMP_STATUSES = ["probationary", "regular", "contractual", "project_based", "resigned"] as const;
export const LEAVE_TYPES = ["service_incentive", "maternity", "paternity", "solo_parent"] as const;
export const RECORD_TYPES = ["incident_report", "nte", "verbal_warning", "written_warning", "decision"] as const;
export const LOAN_KINDS = ["sss", "pagibig"] as const;
export const PAY_BASES = ["monthly", "daily"] as const;
export const HR_TABLES = ["hr_employees", "hr_attendance", "hr_leaves", "hr_discipline", "hr_salaries", "hr_contributions", "hr_loans", "hr_thirteenth"] as const;
export type HrTable = (typeof HR_TABLES)[number];
/** Signed copies go from the browser straight to private file storage (the app server takes 4.5 MB at most per save). */
export const MAX_SIGNED_COPY_MB = 10;
export const SIGNED_COPY_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
export const SIL_DAYS = 5;

export type Opt = { id: string; name: string };
export type Row = Record<string, unknown>;

const LOCALES: Record<string, string> = { en: "en-PH", "zh-Hans": "zh-CN", "zh-Hant": "zh-TW", tl: "fil-PH" };
/** "2026-11" or "2026-11-01" -> "Nov 2026" in the user's language. */
export function monthLabel(ym: string, locale = "en"): string {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(LOCALES[locale] ?? "en-PH", { timeZone: "UTC", year: "numeric", month: "short" });
}
/** "08:02:00" -> "08:02"; nothing -> "—". */
export const hhmm = (v: unknown): string => (v ? String(v).slice(0, 5) : "—");
/** Date from the database -> "YYYY-MM-DD" (the driver gives dates as midnight UTC). */
export function ymd(v: unknown): string {
  if (!v) return "";
  return v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);
}
