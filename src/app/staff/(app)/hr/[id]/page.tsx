import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { requirePerm } from "@/lib/auth";
import { readAs } from "@/lib/actions";
import { date, peso, todayManila } from "@/lib/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { AuditHistory } from "@/components/ui/AuditHistory";
import { HrTabs } from "../HrTabs";
import { ContributionForm, DisciplineForm, EmployeeForm, LeaveForm, LoanForm, RemoveButton, SalaryForm, ThirteenthForm, Toggle } from "../HrForms";
import { DisciplineItem, LeaveItem } from "../Items";
import { profileOptions } from "../load";
import { hhmm, monthLabel, type Row } from "../kinds";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// One employee: details, salary, government amounts, leaves, disciplinary records, last attendance lines.
export default async function EmployeePage({ params }: PageProps<"/staff/hr/[id]">) {
  const { id } = await params;
  const user = await requirePerm("internal", "hr");
  if (!UUID.test(id)) notFound();
  const t = await getTranslations("hr");
  const tc = await getTranslations("common");
  const locale = await getLocale();
  const level = user.perms.modules.hr?.level ?? 0;
  const today = todayManila();
  const year = Number(today.slice(0, 4));
  const d = await readAs(user, async (tx) => {
    const [e] = await tx`select id, full_name, position, status, date_hired::text as date_hired, date_ended::text as date_ended,
        sss_no, philhealth_no, pagibig_no, tin, profile_id
      from app.hr_employees where id = ${id} and deleted_at is null`;
    if (!e) return null;
    // the person's own record: salary, government amounts and disciplinary records are for the boss only (the database hides them)
    const [o] = await tx`select app.hr_own(${id}::uuid) and not app.is_owner() as own`;
    const [bal] = await tx`select * from app.hr_leave_balance(${id}::uuid, ${year})`;
    return {
      e, own: Boolean(o.own), bal,
      profiles: await profileOptions(tx, id),
      salaries: await tx`select id, employee_id, effective_from::text as effective_from, pay_basis, basic_salary, allowances, note
        from app.hr_salaries where employee_id = ${id} and deleted_at is null order by effective_from desc`,
      contributions: await tx`select id, employee_id, month::text as month, sss_ee, sss_er, philhealth_ee, philhealth_er, pagibig_ee, pagibig_er, tax
        from app.hr_contributions where employee_id = ${id} and deleted_at is null order by month desc limit 24`,
      loans: await tx`select id, employee_id, kind, label, amount, monthly_payment, balance, start_date::text as start_date
        from app.hr_loans where employee_id = ${id} and deleted_at is null order by created_at desc`,
      thirteenth: await tx`select id, employee_id, year, amount, paid_on::text as paid_on
        from app.hr_thirteenth where employee_id = ${id} and deleted_at is null order by year desc`,
      leaves: await tx`select id, employee_id, leave_type, start_date::text as start_date, end_date::text as end_date, half_day, days, reason
        from app.hr_leaves where employee_id = ${id} and deleted_at is null order by start_date desc limit 50`,
      discipline: await tx`select id, employee_id, record_type, case_date::text as case_date, details, decision,
          signed_copy_path is not null as has_copy, signed_copy_name, signed_copy_at
        from app.hr_discipline where employee_id = ${id} and deleted_at is null order by case_date desc, created_at desc`,
      attendance: await tx`select id, day::text as day, time_in::text as time_in, time_out::text as time_out, note
        from app.hr_attendance where employee_id = ${id} and deleted_at is null order by day desc limit 10`,
    };
  });
  if (!d) notFound();
  const { e, own } = d;
  const canAdd = level >= 2, canEdit = level >= 3, canRemove = level >= 4;
  const rights = { canEdit, canRemove };
  const current = (d.salaries as Row[]).find((s) => String(s.effective_from) <= today);
  const add = `+ ${tc("add")}`;
  const head = "mb-3 flex flex-wrap items-center justify-between gap-2";
  const line = "flex flex-wrap items-center justify-between gap-2 rounded-xl bg-cream-light p-3";
  return (
    <>
      <PageHeader title={String(e.full_name)} subtitle={`${e.position || "—"} · ${t(`status_${e.status}`)}`} back="/staff/hr"
        actions={canRemove && !own && <RemoveButton table="hr_employees" id={id} backTo="/staff/hr" />} />
      <HrTabs active="employees" />
      {own && <p data-own-note className="card mb-4 border-l-4 border-gold text-sm">{t("ownRecordNote")}</p>}

      <EmployeeForm employee={e} profiles={d.profiles} canEdit={canEdit && !own} />

      {!own && (
        <section className="card mt-4" data-section="salary">
          <div className={head}>
            <h2 className="text-lg font-bold">💵 {t("salary")}</h2>
            {canAdd && <Toggle name="add-salary" label={add}><SalaryForm employeeId={id} today={today} /></Toggle>}
          </div>
          <p className="mb-3" data-current-salary>
            {current
              ? <><span className="text-2xl font-bold">{peso(current.basic_salary as number)}</span> <span className="text-sm text-brown/70">{t(`per_${current.pay_basis}`)} · {t("allowances")} {peso(current.allowances as number)}</span></>
              : <span className="text-brown/60">{t("noSalaryYet")}</span>}
          </p>
          {d.salaries.length > 0 && (
            <ul className="grid gap-2">
              {(d.salaries as Row[]).map((s) => (
                <li key={String(s.id)} data-salary={String(s.id)} className={line}>
                  <div className="min-w-0">
                    <div className="font-semibold">{peso(s.basic_salary as number)} <span className="text-sm font-normal text-brown/70">{t(`per_${s.pay_basis}`)}</span>{s === current && <span className="ml-2 rounded bg-st-ok/15 px-2 text-xs font-bold text-st-ok">{t("currentTag")}</span>}</div>
                    <div className="text-sm text-brown/70">{t("fromDate", { date: date(s.effective_from as string, locale) })} · {t("allowances")} {peso(s.allowances as number)}</div>
                    {s.note ? <div className="text-sm text-brown/60">{String(s.note)}</div> : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {canEdit && <Toggle name="edit-salary" label={tc("edit")}><SalaryForm row={s} employeeId={id} today={today} /></Toggle>}
                    {canRemove && <RemoveButton table="hr_salaries" id={String(s.id)} />}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {!own && (
        <section className="card mt-4" data-section="government">
          <div className={head}>
            <h2 className="text-lg font-bold">🏛️ {t("government")}</h2>
            {canAdd && <Toggle name="add-contribution" label={`+ ${t("addMonth")}`}><ContributionForm employeeId={id} month={today.slice(0, 7)} /></Toggle>}
          </div>
          {d.contributions.length === 0 ? <p className="text-sm text-brown/60">{t("noContributions")}</p> : (
            <ul className="grid gap-2">
              {(d.contributions as Row[]).map((c) => (
                <li key={String(c.id)} data-contribution={String(c.month).slice(0, 7)} className={line}>
                  <div className="min-w-0 text-sm">
                    <div className="text-base font-semibold">{monthLabel(String(c.month), locale)}</div>
                    <div>{t("sss")}: {peso(c.sss_ee as number)} + {peso(c.sss_er as number)}</div>
                    <div>{t("philhealth")}: {peso(c.philhealth_ee as number)} + {peso(c.philhealth_er as number)}</div>
                    <div>{t("pagibig")}: {peso(c.pagibig_ee as number)} + {peso(c.pagibig_er as number)}</div>
                    <div>{t("tax")}: {peso(c.tax as number)}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {canEdit && <Toggle name="edit-contribution" label={tc("edit")}><ContributionForm row={c} employeeId={id} month={String(c.month).slice(0, 7)} /></Toggle>}
                    {canRemove && <RemoveButton table="hr_contributions" id={String(c.id)} />}
                  </div>
                </li>
              ))}
            </ul>
          )}
          {d.contributions.length > 0 && <p className="mt-2 text-xs text-brown/60">{t("sharesHint")}</p>}

          <div className={`${head} mt-5`}>
            <h3 className="font-bold">{t("loans")}</h3>
            {canAdd && <Toggle name="add-loan" label={add}><LoanForm employeeId={id} /></Toggle>}
          </div>
          {d.loans.length === 0 ? <p className="text-sm text-brown/60">{t("noLoans")}</p> : (
            <ul className="grid gap-2">
              {(d.loans as Row[]).map((l) => (
                <li key={String(l.id)} data-loan={String(l.id)} className={line}>
                  <div className="min-w-0 text-sm">
                    <div className="text-base font-semibold">{t(String(l.kind))}{l.label ? ` · ${l.label}` : ""}</div>
                    <div>{t("loanAmount")}: {peso(l.amount as number)} · {t("monthlyPayment")}: {peso(l.monthly_payment as number)}</div>
                    <div>{t("balance")}: <b>{peso(l.balance as number)}</b>{l.start_date ? ` · ${t("fromDate", { date: date(l.start_date as string, locale) })}` : ""}</div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1">
                    {canEdit && <Toggle name="edit-loan" label={tc("edit")}><LoanForm row={l} employeeId={id} /></Toggle>}
                    {canRemove && <RemoveButton table="hr_loans" id={String(l.id)} />}
                  </div>
                </li>
              ))}
            </ul>
          )}

          <div className={`${head} mt-5`}>
            <h3 className="font-bold">{t("thirteenth")}</h3>
            {canAdd && <Toggle name="add-thirteenth" label={add}><ThirteenthForm employeeId={id} year={year} /></Toggle>}
          </div>
          {d.thirteenth.length === 0 ? <p className="text-sm text-brown/60">{t("noThirteenth")}</p> : (
            <ul className="grid gap-2">
              {(d.thirteenth as Row[]).map((x) => (
                <li key={String(x.id)} data-thirteenth={String(x.year)} className={line}>
                  <div className="min-w-0"><b>{String(x.year)}</b> · {peso(x.amount as number)}
                    <span className="ml-2 text-sm text-brown/70">{x.paid_on ? t("paidOnDate", { date: date(x.paid_on as string, locale) }) : t("notPaidYet")}</span></div>
                  <div className="flex flex-wrap items-center gap-1">
                    {canEdit && <Toggle name="edit-thirteenth" label={tc("edit")}><ThirteenthForm row={x} employeeId={id} year={year} /></Toggle>}
                    {canRemove && <RemoveButton table="hr_thirteenth" id={String(x.id)} />}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <section className="card mt-4" data-section="leaves">
        <div className={head}>
          <h2 className="text-lg font-bold">🌴 {t("tab_leaves")}</h2>
          {canAdd && <Toggle name="add-leave" label={add}><LeaveForm employeeId={id} /></Toggle>}
        </div>
        <p className="mb-3 text-sm" data-balance>{t("silBalance", { year, used: Number(d.bal.used), entitled: Number(d.bal.entitled), left: Number(d.bal.remaining) })}</p>
        {d.leaves.length === 0 ? <p className="text-sm text-brown/60">{t("noLeaves")}</p> : (
          <ul className="grid gap-2">{(d.leaves as Row[]).map((l) => <LeaveItem key={String(l.id)} row={l} rights={rights} />)}</ul>
        )}
      </section>

      {!own && (
        <section className="card mt-4" data-section="discipline">
          <div className={head}>
            <h2 className="text-lg font-bold">📄 {t("tab_discipline")}</h2>
            {canAdd && <Toggle name="add-discipline" label={add}><DisciplineForm employeeId={id} today={today} /></Toggle>}
          </div>
          {d.discipline.length === 0 ? <p className="text-sm text-brown/60">{t("noDiscipline")}</p> : (
            <ul className="grid gap-2">{(d.discipline as Row[]).map((r) => <DisciplineItem key={String(r.id)} row={r} rights={rights} today={today} />)}</ul>
          )}
        </section>
      )}

      <section className="card mt-4" data-section="attendance">
        <div className={head}>
          <h2 className="text-lg font-bold">🕒 {t("tab_attendance")}</h2>
          <Link className="btn-secondary btn-sm" href={`/staff/hr/attendance?day=${today}`}>{t("openAttendance")}</Link>
        </div>
        {d.attendance.length === 0 ? <p className="text-sm text-brown/60">{t("noAttendance")}</p> : (
          <ul className="grid gap-1 text-sm">
            {(d.attendance as Row[]).map((a) => (
              <li key={String(a.id)} className="flex flex-wrap justify-between gap-2 border-b border-brown/5 py-1">
                <Link href={`/staff/hr/attendance?day=${a.day}`} className="font-semibold text-sunny">{date(a.day as string, locale)}</Link>
                <span>{hhmm(a.time_in)} – {hhmm(a.time_out)}{a.note ? ` · ${a.note}` : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <AuditHistory user={user} table="hr_employees" id={id} />
    </>
  );
}
