import Link from "next/link";
import { getTranslations } from "next-intl/server";

export const HR_TABS = [
  { key: "employees", href: "/staff/hr" },
  { key: "attendance", href: "/staff/hr/attendance" },
  { key: "leaves", href: "/staff/hr/leaves" },
  { key: "discipline", href: "/staff/hr/discipline" },
  { key: "pay", href: "/staff/hr/pay" },
  { key: "payroll", href: "/staff/hr/payroll" },
  { key: "agentCheckins", href: "/staff/hr/agent-checkins" },
] as const;
export type HrTab = (typeof HR_TABS)[number]["key"];

/** The parts of HR on top of every HR page, on phones only; on computers they are in the left menu (Earvin, 2026-12-15). */
export async function HrTabs({ active }: { active: HrTab }) {
  const t = await getTranslations("hr");
  return (
    <nav className="no-print mb-4 flex flex-wrap gap-2 md:hidden" data-hr-tabs>
      {HR_TABS.map((x) => (
        <Link key={x.key} href={x.href} data-tab={x.key}
          className={`rounded-full px-4 py-2 text-sm font-semibold ${active === x.key ? "bg-sunny text-white" : "bg-white ring-1 ring-brown/10"}`}>{t(`tab_${x.key}`)}</Link>
      ))}
    </nav>
  );
}
