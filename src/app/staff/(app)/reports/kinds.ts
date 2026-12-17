// Report kinds (Spec 7.8) — shared by the reports screen and the Excel export.
import { nameWithWeight } from "@/lib/format";
export const REPORT_KINDS = [
  "sales_by_period", "sales_by_product", "sales_by_customer", "sales_by_agent", "discounts",
  "employee_purchases", "commissions", "unpaid", "stock", "spoilage",
] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

export const MONEY_COLUMNS = new Set([
  "subtotal", "discounts", "delivery_fees", "vat", "total", "net", "cost", "margin", "unpaid", "sales", "amount",
  "salary_deduction", "pending", "earned", "approved", "paid", "voided", "paid_amount", "balance", "stock_value", "value",
]);

export function isReportKind(v: unknown): v is ReportKind {
  return typeof v === "string" && (REPORT_KINDS as readonly string[]).includes(v);
}

const NAME_COLUMNS = ["product", "name", "item"] as const;
/**
 * A report row that names a product comes with its pack weight in grams (pack_weight_g, migration 0041).
 * The screen and the Excel file show it beside the name ("Rib Eye Steak · 1 kg"), not as a column of its own.
 */
export function withReportWeights(rows: Record<string, unknown>[]): Record<string, unknown>[] {
  return rows.map((r) => {
    if (!("pack_weight_g" in r)) return r;
    const { pack_weight_g: grams, ...rest } = r;
    const col = NAME_COLUMNS.find((c) => typeof rest[c] === "string");
    return col ? { ...rest, [col]: nameWithWeight(rest[col] as string, grams as number | string | null) } : rest;
  });
}
