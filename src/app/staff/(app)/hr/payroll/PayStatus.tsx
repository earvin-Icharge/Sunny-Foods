import { getTranslations } from "next-intl/server";

const COLORS: Record<string, string> = {
  draft: "bg-brown/10 text-brown",
  sent: "bg-st-packing/15 text-st-packing",
  returned: "bg-st-problem/15 text-st-problem",
  approved: "bg-st-confirmed/15 text-st-confirmed",
  released: "bg-st-ok/15 text-st-ok",
};

/** Where a salary list is: being prepared, waiting for the boss, sent back, approved, released. */
export async function PayStatus({ status }: { status: string }) {
  const t = await getTranslations("hr");
  return <span data-pay-badge={status} className={`rounded-full px-3 py-1 text-xs font-bold ${COLORS[status] ?? COLORS.draft}`}>{t(`payst_${status}`)}</span>;
}
