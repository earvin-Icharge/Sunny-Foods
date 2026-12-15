import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requirePerm } from "@/lib/auth";
import { readAs } from "@/lib/actions";
import { date, peso, todayManila } from "@/lib/format";
import { PageHeader, Empty } from "@/components/ui/PageHeader";
import { HrTabs } from "../HrTabs";
import { ymd, type Row } from "../kinds";
import { NewPayRunForm } from "./PayForms";
import { PayStatus } from "./PayStatus";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("hrPayroll") };
}

/** Monday of the week of a "YYYY-MM-DD" day. */
function mondayOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

// Salary approval (migration 0032): HR sends each salary list to the boss; after his approval it is locked and HR marks it released.
export default async function PayrollPage() {
  const user = await requirePerm("internal", "hr");
  const t = await getTranslations("hr");
  const locale = await getLocale();
  const level = user.perms.modules.hr?.level ?? 0;
  const isBoss = user.roleKey === "owner" && !user.viewAs;
  const today = todayManila();
  const rows = (await readAs(user, (tx) => tx`
    select r.id, r.kind, r.period_start, r.period_end, r.status, r.boss_note, r.released_on,
      count(l.id)::int as people, coalesce(sum(l.amount + l.allowances), 0) as total
    from app.hr_pay_runs r left join app.hr_pay_lines l on l.run_id = r.id and l.deleted_at is null
    where r.deleted_at is null
    group by r.id
    order by (r.status = 'sent') desc, r.period_start desc, r.kind
    limit 200`)) as Row[];
  const waiting = rows.filter((r) => r.status === "sent").length;
  return (
    <>
      <PageHeader title={t("tab_payroll")} subtitle={t("payrollSubtitle")} />
      <HrTabs active="payroll" />
      {isBoss && waiting > 0 && (
        <p className="card mb-4 border-l-4 border-st-packing font-semibold" data-pay-waiting={waiting}>{t("payWaiting", { n: waiting })}</p>
      )}
      {level >= 2 && (
        <section className="card mb-4 grid gap-3">
          <h2 className="font-bold">{t("payNew")}</h2>
          <NewPayRunForm thisMonth={today.slice(0, 7)} monday={mondayOf(today)} />
          <p className="text-xs text-brown/60">{t("payDailyHint")}</p>
        </section>
      )}
      {rows.length === 0 ? <Empty>{t("payNone")}</Empty> : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((r) => (
            <li key={String(r.id)} data-pay-run={String(r.kind)} data-pay-status={String(r.status)}>
              <Link href={`/staff/hr/payroll/${r.id}`} className="card grid h-full content-start gap-2 hover:ring-2 hover:ring-sunny/40">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-sunny">{t("payPeriod", { from: date(ymd(r.period_start), locale), to: date(ymd(r.period_end), locale) })}</div>
                    <div className="text-sm text-brown/70">{t(`payKind_${r.kind}`)}</div>
                  </div>
                  <PayStatus status={String(r.status)} />
                </div>
                <div className="flex flex-wrap justify-between gap-2 text-sm">
                  <span>{t("payPeople", { n: Number(r.people) })}</span>
                  <b>{peso(r.total as number)}</b>
                </div>
                {r.status === "returned" && r.boss_note ? <p className="text-sm text-st-problem">{t("payBossNote")}: {String(r.boss_note)}</p> : null}
                {r.status === "released" && r.released_on ? <p className="text-sm text-st-ok">{t("payReleasedOn", { date: date(ymd(r.released_on), locale) })}</p> : null}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
