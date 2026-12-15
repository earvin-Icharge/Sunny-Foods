import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requirePerm } from "@/lib/auth";
import { readAs } from "@/lib/actions";
import { peso, todayManila } from "@/lib/format";
import { PageHeader, Empty, Stat } from "@/components/ui/PageHeader";
import { HrTabs } from "../HrTabs";
import { ContributionForm, CopyMonthButton, Toggle } from "../HrForms";
import { monthLabel, type Row } from "../kinds";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("hrPay") };
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
function shift(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}
const n = (v: unknown) => Number(v ?? 0);

// Salary & government amounts: one month, every employee. A record only: nothing is computed and no payslip is made.
export default async function PayPage({ searchParams }: PageProps<"/staff/hr/pay">) {
  const user = await requirePerm("internal", "hr");
  const t = await getTranslations("hr");
  const tc = await getTranslations("common");
  const locale = await getLocale();
  const sp = await searchParams;
  const thisMonth = todayManila().slice(0, 7);
  const month = typeof sp.month === "string" && MONTH.test(sp.month) ? sp.month : thisMonth;
  const first = `${month}-01`;
  const year = Number(month.slice(0, 4));
  const level = user.perms.modules.hr?.level ?? 0;
  const rows = (await readAs(user, (tx) => tx`
    select e.id, e.full_name, e.position, (app.hr_own(e.id) and not app.is_owner()) as own,
      s.basic_salary, s.allowances, s.pay_basis,
      c.id as c_id, c.sss_ee, c.sss_er, c.philhealth_ee, c.philhealth_er, c.pagibig_ee, c.pagibig_er, c.tax,
      (select sum(l.balance) from app.hr_loans l where l.employee_id = e.id and l.deleted_at is null) as loan_balance,
      th.amount as thirteenth, th.paid_on::text as thirteenth_paid
    from app.hr_employees e
    left join lateral (select basic_salary, allowances, pay_basis from app.hr_salaries s
      where s.employee_id = e.id and s.deleted_at is null and s.effective_from < (${first}::date + interval '1 month')
      order by s.effective_from desc limit 1) s on true
    left join app.hr_contributions c on c.employee_id = e.id and c.month = ${first}::date and c.deleted_at is null
    left join app.hr_thirteenth th on th.employee_id = e.id and th.year = ${year} and th.deleted_at is null
    where e.deleted_at is null and (e.status <> 'resigned' or c.id is not null)
    order by e.full_name`)) as Row[];
  const withLine = rows.filter((r) => r.c_id);
  const ee = withLine.reduce((a, r) => a + n(r.sss_ee) + n(r.philhealth_ee) + n(r.pagibig_ee), 0);
  const er = withLine.reduce((a, r) => a + n(r.sss_er) + n(r.philhealth_er) + n(r.pagibig_er), 0);
  const tax = withLine.reduce((a, r) => a + n(r.tax), 0);
  const visible = rows.filter((r) => !r.own);
  const label = monthLabel(month, locale);
  const months = Array.from({ length: 37 }, (_, i) => shift(thisMonth, 1 - i));
  const none = <span className="text-brown/50">—</span>;
  return (
    <>
      <PageHeader title={t("tab_pay")} subtitle={t("paySubtitle")}
        actions={level >= 2 && <CopyMonthButton month={month} label={label} />} />
      <HrTabs active="pay" />
      <div className="card mb-4 grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link className="btn-secondary btn-sm" data-month="prev" href={`?month=${shift(month, -1)}`}>←</Link>
          <b data-month-shown={month}>{label}</b>
          <Link className="btn-secondary btn-sm" data-month="next" href={`?month=${shift(month, 1)}`}>→</Link>
        </div>
        <form className="flex flex-wrap items-end gap-2">
          <label className="min-w-[9.5rem] flex-1"><span className="label">{t("month")}</span>
            <select className="input" name="month" defaultValue={months.includes(month) ? month : ""}>
              {!months.includes(month) && <option value="">{label}</option>}
              {months.map((m) => <option key={m} value={m}>{monthLabel(m, locale)}</option>)}
            </select>
          </label>
          <button className="btn-secondary shrink-0 whitespace-nowrap">{t("show")}</button>
        </form>
        <p className="text-sm text-brown/60" data-entered>{t("enteredCount", { n: withLine.length, total: visible.length })}</p>
      </div>

      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4" data-section="totals">
        <Stat label={t("totalEmployeeShare")} value={withLine.length ? peso(ee) : "—"} />
        <Stat label={t("totalCompanyShare")} value={withLine.length ? peso(er) : "—"} />
        <Stat label={t("totalTax")} value={withLine.length ? peso(tax) : "—"} />
        <Stat label={t("totalAll")} value={withLine.length ? peso(ee + er + tax) : "—"} />
      </div>

      {rows.length === 0 ? <Empty>{t("noEmployees")}</Empty> : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((r) => {
            const id = String(r.id);
            return (
              <li key={id} data-pay={String(r.full_name)} className="card grid content-start gap-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link href={`/staff/hr/${id}`} className="font-bold text-sunny">{String(r.full_name)}</Link>
                    <div className="text-sm text-brown/70">{String(r.position || "—")}</div>
                  </div>
                  {!r.own && (r.c_id
                    ? <span className="rounded-full bg-st-ok/15 px-3 py-1 text-xs font-bold text-st-ok">{t("entered")}</span>
                    : <span className="rounded-full bg-st-packing/15 px-3 py-1 text-xs font-bold text-st-packing">{t("notEntered")}</span>)}
                </div>
                {r.own ? <p className="text-sm text-brown/60">{t("ownRecordShort")}</p> : (
                  <>
                    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
                      <dt className="text-brown/60">{t("salary")}</dt>
                      <dd className="text-right" data-v="salary">{r.basic_salary === null ? none : <><b>{peso(r.basic_salary as number)}</b> {t(`per_${r.pay_basis}`)}</>}</dd>
                      <dt className="text-brown/60">{t("allowances")}</dt>
                      <dd className="text-right">{r.basic_salary === null ? none : peso(r.allowances as number)}</dd>
                      <dt className="text-brown/60">{t("sss")}</dt>
                      <dd className="text-right" data-v="sss">{r.c_id ? <>{peso(r.sss_ee as number)} + {peso(r.sss_er as number)}</> : none}</dd>
                      <dt className="text-brown/60">{t("philhealth")}</dt>
                      <dd className="text-right">{r.c_id ? <>{peso(r.philhealth_ee as number)} + {peso(r.philhealth_er as number)}</> : none}</dd>
                      <dt className="text-brown/60">{t("pagibig")}</dt>
                      <dd className="text-right">{r.c_id ? <>{peso(r.pagibig_ee as number)} + {peso(r.pagibig_er as number)}</> : none}</dd>
                      <dt className="text-brown/60">{t("tax")}</dt>
                      <dd className="text-right">{r.c_id ? peso(r.tax as number) : none}</dd>
                      <dt className="text-brown/60">{t("loanBalance")}</dt>
                      <dd className="text-right">{r.loan_balance === null ? none : peso(r.loan_balance as number)}</dd>
                      <dt className="text-brown/60">{t("thirteenthYear", { year })}</dt>
                      <dd className="text-right">{r.thirteenth === null ? none : <>{peso(r.thirteenth as number)}{r.thirteenth_paid ? " ✓" : ""}</>}</dd>
                    </dl>
                    {(r.c_id ? level >= 3 : level >= 2) && (
                      <div className="flex flex-wrap">
                        <Toggle name="month-amounts" label={r.c_id ? tc("edit") : `+ ${t("addMonth")}`}>
                          <ContributionForm employeeId={id} month={month}
                            row={r.c_id ? { id: r.c_id, month: first, sss_ee: r.sss_ee, sss_er: r.sss_er, philhealth_ee: r.philhealth_ee, philhealth_er: r.philhealth_er, pagibig_ee: r.pagibig_ee, pagibig_er: r.pagibig_er, tax: r.tax } : undefined} />
                        </Toggle>
                      </div>
                    )}
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-3 text-xs text-brown/60">{t("sharesHint")}</p>
    </>
  );
}
