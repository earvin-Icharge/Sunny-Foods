import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requirePerm } from "@/lib/auth";
import { readAs } from "@/lib/actions";
import { todayManila } from "@/lib/format";
import { PageHeader, Empty } from "@/components/ui/PageHeader";
import { HrTabs } from "../HrTabs";
import { LeaveForm, Toggle } from "../HrForms";
import { LeaveItem } from "../Items";
import { employeeOptions } from "../load";
import { SIL_DAYS, type Row } from "../kinds";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("hrLeaves") };
}

// Leaves: HR records every leave. Service incentive leave has a yearly balance.
export default async function LeavesPage({ searchParams }: PageProps<"/staff/hr/leaves">) {
  const user = await requirePerm("internal", "hr");
  const t = await getTranslations("hr");
  const sp = await searchParams;
  const thisYear = Number(todayManila().slice(0, 4));
  const years = [thisYear + 1, thisYear, thisYear - 1, thisYear - 2];
  const year = years.includes(Number(sp.year)) ? Number(sp.year) : thisYear;
  const level = user.perms.modules.hr?.level ?? 0;
  const d = await readAs(user, async (tx) => ({
    employees: await employeeOptions(tx),
    balances: await tx`select e.id, e.full_name, b.entitled, b.used, b.remaining
      from app.hr_employees e cross join lateral app.hr_leave_balance(e.id, ${year}) b
      where e.deleted_at is null and e.status = 'regular' order by e.full_name`,
    leaves: await tx`select l.id, l.employee_id, e.full_name, l.leave_type, l.start_date::text as start_date, l.end_date::text as end_date, l.half_day, l.days, l.reason
      from app.hr_leaves l join app.hr_employees e on e.id = l.employee_id
      where l.deleted_at is null and extract(year from l.start_date) = ${year}
      order by l.start_date desc, e.full_name`,
  }));
  const rights = { canEdit: level >= 3, canRemove: level >= 4 };
  return (
    <>
      <PageHeader title={t("tab_leaves")} subtitle={t("leavesSubtitle", { days: SIL_DAYS })} />
      <HrTabs active="leaves" />
      {level >= 2 && <div className="mb-4 flex flex-wrap"><Toggle name="add-leave" primary label={`+ ${t("addLeave")}`}><LeaveForm employees={d.employees} /></Toggle></div>}
      <div className="mb-4 flex flex-wrap gap-2">
        {years.map((y) => <Link key={y} href={`?year=${y}`} data-year={y} className={`rounded-full px-4 py-2 text-sm font-semibold ${year === y ? "bg-brown text-white" : "bg-white"}`}>{y}</Link>)}
      </div>

      <section className="card mb-4" data-section="balances">
        <h2 className="mb-2 text-lg font-bold">{t("balances", { year })}</h2>
        {d.balances.length === 0 ? <p className="text-sm text-brown/60">{t("noRegular")}</p> : (
          <ul className="grid gap-1 text-sm">
            {(d.balances as Row[]).map((b) => (
              <li key={String(b.id)} data-balance-of={String(b.full_name)} className="flex flex-wrap items-center justify-between gap-2 border-b border-brown/5 py-1">
                <Link href={`/staff/hr/${b.id}`} className="font-semibold text-sunny">{String(b.full_name)}</Link>
                <span>{t("usedOf", { used: Number(b.used), entitled: Number(b.entitled) })} · <b className={Number(b.remaining) <= 0 ? "text-st-problem" : "text-st-ok"}>{t("daysLeft", { n: Number(b.remaining) })}</b></span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {d.leaves.length === 0 ? <Empty>{t("noLeaves")}</Empty> : (
        <ul className="grid gap-2 md:grid-cols-2">{(d.leaves as Row[]).map((l) => <LeaveItem key={String(l.id)} row={l} showName rights={rights} />)}</ul>
      )}
    </>
  );
}
