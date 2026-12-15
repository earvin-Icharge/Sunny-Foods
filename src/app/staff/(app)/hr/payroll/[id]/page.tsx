import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { requirePerm } from "@/lib/auth";
import { readAs } from "@/lib/actions";
import { date, dateTime, peso, todayManila } from "@/lib/format";
import { PageHeader, Stat } from "@/components/ui/PageHeader";
import { HrTabs } from "../../HrTabs";
import { ymd, type Row } from "../../kinds";
import { PayLineForm, PayRunActions } from "../PayForms";
import { PayStatus } from "../PayStatus";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("hrPayRun") };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const n = (v: unknown) => Number(v ?? 0);

// One salary list: each employee's amounts and the totals; HR types the days of per-day staff; the boss approves or sends back.
export default async function PayRunPage({ params }: PageProps<"/staff/hr/payroll/[id]">) {
  const user = await requirePerm("internal", "hr");
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const t = await getTranslations("hr");
  const locale = await getLocale();
  const level = user.perms.modules.hr?.level ?? 0;
  const isBoss = user.roleKey === "owner" && !user.viewAs;
  const d = await readAs(user, async (tx) => {
    const [run] = await tx`select r.*, sp.full_name as sent_by_name, dp.full_name as decided_by_name
      from app.hr_pay_runs r left join app.profiles sp on sp.id = r.sent_by left join app.profiles dp on dp.id = r.decided_by
      where r.id = ${id} and r.deleted_at is null`;
    // the database leaves out the HR person's own line (boss only)
    const lines = run ? await tx`select l.id, l.employee_id, e.full_name, e.position, l.pay_basis, l.rate, l.days, l.amount, l.allowances,
        l.gov_ee, l.gov_er, l.tax, l.has_gov
      from app.hr_pay_lines l join app.hr_employees e on e.id = l.employee_id
      where l.run_id = ${id} and l.deleted_at is null order by e.full_name` : [];
    return { run: run as Row | undefined, lines: lines as Row[] };
  });
  if (!d.run) notFound();
  const r = d.run;
  const status = String(r.status);
  const preparing = status === "draft" || status === "returned";
  const sum = (k: string) => d.lines.reduce((a, l) => a + n(l[k]), 0);
  const total = sum("amount") + sum("allowances");
  const missing = d.lines.filter((l) => l.pay_basis === "daily" && l.days === null).length;
  const none = <span className="text-brown/50">—</span>;
  return (
    <>
      <PageHeader title={t("payPeriod", { from: date(ymd(r.period_start), locale), to: date(ymd(r.period_end), locale) })}
        subtitle={t(`payKind_${r.kind}`)} actions={<PayStatus status={status} />} />
      <HrTabs active="payroll" />
      <Link href="/staff/hr/payroll" className="no-print mb-3 inline-block text-sm font-semibold text-sunny">← {t("payBackToList")}</Link>

      <div className="card mb-4 grid gap-2 text-sm" data-pay-state={status}>
        {r.sent_at ? <p>{t("paySentBy", { name: String(r.sent_by_name ?? "—"), when: dateTime(r.sent_at as Date, locale) })}</p> : null}
        {r.boss_note ? <p className={status === "returned" ? "font-semibold text-st-problem" : ""} data-boss-note>{t("payBossNote")}: {String(r.boss_note)}</p> : null}
        {(status === "approved" || status === "released") && r.decided_at ? <p>{t("payApprovedBy", { name: String(r.decided_by_name ?? "—"), when: dateTime(r.decided_at as Date, locale) })}</p> : null}
        {status === "released" ? <p className="font-semibold text-st-ok">{t("payReleasedOn", { date: date(ymd(r.released_on), locale) })}</p> : null}
        {status === "sent" ? <p className="text-brown/70">{isBoss ? t("payBossHint") : t("payLockedSent")}</p> : null}
        {status === "approved" || status === "released" ? <p className="text-brown/70">{t("payLockedHint")}</p> : null}
        {preparing ? <p className="text-brown/70">{t("payDailyHint")}</p> : null}
        {preparing && missing > 0 ? <p className="font-semibold text-st-packing" data-days-missing={missing}>{t("payDaysMissing", { n: missing })}</p> : null}
        <PayRunActions runId={id} status={status} canPrepare={level >= 2} canRemove={level >= 4} isBoss={isBoss} today={todayManila()} />
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4" data-section="pay-totals">
        <Stat label={t("payPeopleLabel")} value={d.lines.length} />
        <Stat label={t("payTotal")} value={<span data-pay-total>{peso(total)}</span>} />
        <Stat label={t("totalEmployeeShare")} value={peso(sum("gov_ee"))} />
        <Stat label={t("totalTax")} value={peso(sum("tax"))} />
      </div>

      <ul className="grid gap-3 md:grid-cols-2">
        {d.lines.map((l) => {
          const daily = l.pay_basis === "daily";
          return (
            <li key={String(l.id)} data-pay-line={String(l.full_name)} className="card grid content-start gap-2">
              <div className="min-w-0">
                <Link href={`/staff/hr/${l.employee_id}`} className="font-bold text-sunny">{String(l.full_name)}</Link>
                <div className="text-sm text-brown/70">{String(l.position || "—")} · {t(`basis_${l.pay_basis}`)}</div>
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                {daily && <>
                  <dt className="text-brown/60">{t("payRate")}</dt>
                  <dd className="text-right">{peso(l.rate as number)} {t("per_daily")}</dd>
                  <dt className="text-brown/60">{t("payDays")}</dt>
                  <dd className="text-right" data-v="days">{l.days === null ? <span className="font-semibold text-st-packing">{t("payDaysNotYet")}</span> : String(Number(l.days))}</dd>
                </>}
                <dt className="text-brown/60">{t("payAmount")}</dt>
                <dd className="text-right" data-v="amount"><b>{peso(l.amount as number)}</b>{daily && l.days !== null ? <span className="text-brown/60"> ({peso(l.rate as number)} × {Number(l.days)})</span> : null}</dd>
                <dt className="text-brown/60">{t("allowances")}</dt>
                <dd className="text-right">{peso(l.allowances as number)}</dd>
                {!daily && <>
                  <dt className="text-brown/60">{t("payGovEe")}</dt>
                  <dd className="text-right">{l.has_gov ? peso(l.gov_ee as number) : none}</dd>
                  <dt className="text-brown/60">{t("payGovEr")}</dt>
                  <dd className="text-right">{l.has_gov ? peso(l.gov_er as number) : none}</dd>
                  <dt className="text-brown/60">{t("tax")}</dt>
                  <dd className="text-right">{l.has_gov ? peso(l.tax as number) : none}</dd>
                </>}
              </dl>
              {!daily && !l.has_gov && <p className="text-xs text-brown/60">{t("payNoGov")}</p>}
              {daily && preparing && level >= 2 && (
                <PayLineForm lineId={String(l.id)} days={l.days === null ? "" : String(Number(l.days))} allowances={String(Number(l.allowances))} />
              )}
            </li>
          );
        })}
      </ul>
      {d.lines.length === 0 && <p className="card text-center text-brown/60">{t("payNoLines")}</p>}
    </>
  );
}
