"use client";
import { createContext, useContext, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ActionResult } from "@/lib/actions";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { useAction } from "@/components/ui/useAction";
import { useToast } from "@/components/ui/Toast";
import {
  attachSignedCopy, copyContributions, removeRecord, saveAttendanceDay, saveContribution, saveDiscipline, saveEmployee,
  saveLeave, saveLoan, saveSalary, saveThirteenth, startSignedCopy,
} from "./actions";
import { EMP_STATUSES, LEAVE_TYPES, LOAN_KINDS, MAX_SIGNED_COPY_MB, PAY_BASES, RECORD_TYPES, ymd, type HrTable, type Opt, type Row } from "./kinds";
import { send } from "@/lib/send";

// ---------------------------------------------------------------- small building blocks
const CloseCtx = createContext<() => void>(() => {});

/** A button that opens a form in place ("+ Add", "Edit"). The form closes itself after a good save. */
export function Toggle({ label, children, primary, name }: { label: ReactNode; children: ReactNode; primary?: boolean; name?: string }) {
  const [open, setOpen] = useState(false);
  const tc = useTranslations("common");
  if (!open) return <button type="button" data-open={name} className={primary ? "btn-primary" : "btn-secondary btn-sm"} onClick={() => setOpen(true)}>{label}</button>;
  return (
    <CloseCtx.Provider value={() => setOpen(false)}>
      <div className="w-full basis-full rounded-xl bg-cream-light p-3">
        {children}
        <button type="button" className="btn-ghost btn-sm mt-2" onClick={() => setOpen(false)}>{tc("cancel")}</button>
      </div>
    </CloseCtx.Provider>
  );
}

/** Submit without the browser clearing the boxes: what was typed stays when the server refuses the save. */
type Stop = { ok: false; error: string };
function useSubmit<T>(action: (fd: FormData) => Promise<ActionResult<T>>, opts: { undo?: boolean; onDone?: (d: T) => void; check?: (fd: FormData) => string | null; before?: (fd: FormData) => Promise<Stop | null> } = {}) {
  const { run, pending } = useAction();
  const close = useContext(CloseCtx);
  const toast = useToast();
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const problem = opts.check?.(fd);
    if (problem) { toast.show(problem, "error"); return; }
    run(async () => (await opts.before?.(fd)) ?? action(fd), { undo: opts.undo, onDone: (d) => { form.reset(); close(); opts.onDone?.(d); } });
  }
  return { onSubmit, pending };
}

function SaveButton({ pending }: { pending: boolean }) {
  const tc = useTranslations("common");
  return <div className="flex justify-end sm:col-span-2"><button className="btn-primary" disabled={pending}>{tc("save")}</button></div>;
}

function EmployeePick({ employees, employeeId }: { employees?: Opt[]; employeeId?: string }) {
  const t = useTranslations("hr");
  if (employeeId) return <input type="hidden" name="employee_id" value={employeeId} />;
  return (
    <Field label={t("employee")} className="sm:col-span-2">
      <Select name="employee_id" required defaultValue=""><option value="" disabled>—</option>{(employees ?? []).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</Select>
    </Field>
  );
}

const money = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const fileTooBig = (fd: FormData, message: string) => {
  const f = fd.get("signed_copy");
  return f instanceof File && f.size > MAX_SIGNED_COPY_MB * 1024 * 1024 ? message : null;
};
/**
 * Sends the chosen signed copy straight to private file storage with a one-time link from the server, then puts
 * only its place into the form. The file itself never goes through the app server (which takes 4.5 MB at most).
 */
async function sendSignedCopy(fd: FormData, recordId: string | null, failed: string): Promise<Stop | null> {
  const f = fd.get("signed_copy");
  fd.delete("signed_copy");
  if (!(f instanceof File) || f.size === 0) return null;
  const start = await send(startSignedCopy, recordId, recordId ? null : String(fd.get("employee_id") ?? ""), { type: f.type, size: f.size });
  if (!start.ok) return start;
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 120_000); // a slow phone line: give up with a message, never hang
  try {
    const r = await fetch(start.data.url, { method: "PUT", headers: { "content-type": f.type }, body: f, signal: stop.signal });
    if (!r.ok) return { ok: false, error: `${failed} (${r.status})` };
  } catch {
    return { ok: false, error: failed };
  } finally {
    clearTimeout(timer);
  }
  fd.set("copy_path", start.data.path);
  fd.set("copy_name", f.name);
  if (!recordId) fd.set("new_id", start.data.id);
  return null;
}

/** Remove with an in-app question (never the browser's confirm box). The line is kept, marked removed; Undo shows right after. */
export function RemoveButton({ table, id, backTo }: { table: HrTable; id: string; backTo?: string }) {
  const t = useTranslations("hr");
  const tc = useTranslations("common");
  const router = useRouter();
  const { run, pending } = useAction();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" data-remove={table} className="btn-ghost btn-sm text-st-problem" onClick={() => setOpen(true)}>{tc("remove")}</button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={() => setOpen(false)}>
          <div className="card w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold">{t("removeTitle")}</h3>
            <p className="mt-2 text-sm text-brown/70">{t("removeHelp")}</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>{tc("cancel")}</button>
              <button type="button" data-confirm-remove className="btn-danger" disabled={pending}
                onClick={() => run(() => send(removeRecord, table, id), { success: t("removed"), undo: true, onDone: () => { setOpen(false); if (backTo) router.push(backTo); } })}>{tc("remove")}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------- employee
export function EmployeeForm({ employee, profiles, canEdit }: { employee: Row | null; profiles: Opt[]; canEdit: boolean }) {
  const t = useTranslations("hr");
  const tc = useTranslations("common");
  const router = useRouter();
  const id = (employee?.id as string) ?? null;
  const { onSubmit, pending } = useSubmit((fd) => send(saveEmployee, id, fd), { undo: Boolean(id), onDone: (newId) => { if (!id) router.push(`/staff/hr/${newId}`); } });
  const v = (k: string) => String(employee?.[k] ?? "");
  return (
    <form data-form="employee" className="grid gap-4" onSubmit={onSubmit}>
      <fieldset disabled={!canEdit} className="card grid gap-4 sm:grid-cols-2">
        <Field label={t("fullName")}><Input name="full_name" required defaultValue={v("full_name")} /></Field>
        <Field label={t("position")}><Input name="position" defaultValue={v("position")} /></Field>
        <Field label={tc("status")}>
          <Select name="status" defaultValue={v("status") || "probationary"}>{EMP_STATUSES.map((s) => <option key={s} value={s}>{t(`status_${s}`)}</option>)}</Select>
        </Field>
        <Field label={t("staffAccount")} hint={t("staffAccountHint")}>
          <Select name="profile_id" defaultValue={v("profile_id")}><option value="">{t("noAccount")}</option>{profiles.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select>
        </Field>
        <Field label={t("dateHired")}><Input name="date_hired" type="date" defaultValue={ymd(employee?.date_hired)} /></Field>
        <Field label={t("dateEnded")} hint={tc("optional")}><Input name="date_ended" type="date" defaultValue={ymd(employee?.date_ended)} /></Field>
        <Field label={t("sssNo")}><Input name="sss_no" defaultValue={v("sss_no")} inputMode="numeric" /></Field>
        <Field label={t("philhealthNo")}><Input name="philhealth_no" defaultValue={v("philhealth_no")} inputMode="numeric" /></Field>
        <Field label={t("pagibigNo")}><Input name="pagibig_no" defaultValue={v("pagibig_no")} inputMode="numeric" /></Field>
        <Field label={t("tin")}><Input name="tin" defaultValue={v("tin")} inputMode="numeric" /></Field>
        {canEdit && <SaveButton pending={pending} />}
      </fieldset>
    </form>
  );
}

// ---------------------------------------------------------------- attendance: one day, every employee
export type DayLine = { id: string; name: string; position: string; timeIn: string; timeOut: string; note: string };

export function AttendanceDayForm({ day, lines, canEdit }: { day: string; lines: DayLine[]; canEdit: boolean }) {
  const t = useTranslations("hr");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    run(() => send(saveAttendanceDay, day, fd));
  }
  return (
    <form data-form="attendance" onSubmit={onSubmit}>
      <fieldset disabled={!canEdit} className="grid gap-3 md:grid-cols-2">
        {lines.map((l) => (
          <div key={l.id} data-emp={l.id} className="card grid gap-2">
            <input type="hidden" name="emp" value={l.id} />
            <div><b>{l.name}</b>{l.position && <span className="ml-2 text-sm text-brown/60">{l.position}</span>}</div>
            <div className="flex flex-wrap gap-2">
              <label className="min-w-[9.5rem] flex-1"><span className="label">{t("timeIn")}</span><input className="input" type="time" name={`in_${l.id}`} defaultValue={l.timeIn} /></label>
              <label className="min-w-[9.5rem] flex-1"><span className="label">{t("timeOut")}</span><input className="input" type="time" name={`out_${l.id}`} defaultValue={l.timeOut} /></label>
            </div>
            <input className="input" name={`note_${l.id}`} defaultValue={l.note} placeholder={t("attendanceNote")} maxLength={200} />
          </div>
        ))}
      </fieldset>
      {canEdit && lines.length > 0 && (
        <div className="sticky bottom-20 z-10 mt-4 flex justify-end md:bottom-4">
          <button className="btn-primary shadow-lg" disabled={pending}>{tc("save")}</button>
        </div>
      )}
    </form>
  );
}

// ---------------------------------------------------------------- leave
export function LeaveForm({ row, employees, employeeId }: { row?: Row; employees?: Opt[]; employeeId?: string }) {
  const t = useTranslations("hr");
  const tc = useTranslations("common");
  const id = (row?.id as string) ?? null;
  const [half, setHalf] = useState(Boolean(row?.half_day));
  const { onSubmit, pending } = useSubmit((fd) => send(saveLeave, id, fd), { undo: true });
  return (
    <form data-form="leave" className="grid gap-3 sm:grid-cols-2" onSubmit={onSubmit}>
      <EmployeePick employees={employees} employeeId={employeeId ?? (row?.employee_id as string | undefined)} />
      <Field label={t("leaveType")} className="sm:col-span-2">
        <Select name="leave_type" required defaultValue={String(row?.leave_type ?? "service_incentive")}>{LEAVE_TYPES.map((x) => <option key={x} value={x}>{t(`leave_${x}`)}</option>)}</Select>
      </Field>
      <Field label={t("firstDay")}><Input name="start_date" type="date" required defaultValue={ymd(row?.start_date)} /></Field>
      {!half && <Field label={t("lastDay")}><Input name="end_date" type="date" required defaultValue={ymd(row?.end_date)} /></Field>}
      <label className="flex items-center gap-2 sm:col-span-2"><input type="checkbox" name="half_day" checked={half} onChange={(e) => setHalf(e.target.checked)} className="h-5 w-5" /> {t("halfDay")}</label>
      {!half && <Field label={t("days")} hint={t("daysHint")}><Input name="days" type="number" min="1" step="1" inputMode="numeric" defaultValue={row && !row.half_day ? String(row.days) : ""} /></Field>}
      <Field label={tc("reason")} hint={tc("optional")} className="sm:col-span-2"><Input name="reason" defaultValue={String(row?.reason ?? "")} maxLength={300} /></Field>
      <SaveButton pending={pending} />
    </form>
  );
}

// ---------------------------------------------------------------- disciplinary record + signed copy
function SignedCopyInput() {
  const t = useTranslations("hr");
  return (
    <Field label={t("signedCopy")} hint={t("signedCopyHint", { mb: MAX_SIGNED_COPY_MB })} className="sm:col-span-2">
      <input className="input py-2" type="file" name="signed_copy" accept="image/jpeg,image/png,image/webp,application/pdf" />
    </Field>
  );
}

export function DisciplineForm({ row, employees, employeeId, today }: { row?: Row; employees?: Opt[]; employeeId?: string; today: string }) {
  const t = useTranslations("hr");
  const tc = useTranslations("common");
  const id = (row?.id as string) ?? null;
  const { onSubmit, pending } = useSubmit((fd) => send(saveDiscipline, id, fd), {
    undo: Boolean(id), check: (fd) => fileTooBig(fd, t("fileTooBig", { mb: MAX_SIGNED_COPY_MB })), before: (fd) => sendSignedCopy(fd, id, t("uploadFailed")),
  });
  return (
    <form data-form="discipline" className="grid gap-3 sm:grid-cols-2" onSubmit={onSubmit}>
      <EmployeePick employees={employees} employeeId={employeeId ?? (row?.employee_id as string | undefined)} />
      <Field label={t("recordType")}>
        <Select name="record_type" required defaultValue={String(row?.record_type ?? "incident_report")}>{RECORD_TYPES.map((x) => <option key={x} value={x}>{t(`record_${x}`)}</option>)}</Select>
      </Field>
      <Field label={tc("date")}><Input name="case_date" type="date" required defaultValue={ymd(row?.case_date) || today} /></Field>
      <Field label={t("details")} className="sm:col-span-2"><Textarea name="details" required defaultValue={String(row?.details ?? "")} maxLength={4000} /></Field>
      <Field label={t("decision")} hint={tc("optional")} className="sm:col-span-2"><Textarea name="decision" defaultValue={String(row?.decision ?? "")} maxLength={4000} /></Field>
      <SignedCopyInput />
      <SaveButton pending={pending} />
    </form>
  );
}

export function SignedCopyUpload({ id }: { id: string }) {
  const t = useTranslations("hr");
  const { onSubmit, pending } = useSubmit((fd) => send(attachSignedCopy, id, fd), {
    check: (fd) => fileTooBig(fd, t("fileTooBig", { mb: MAX_SIGNED_COPY_MB })), before: (fd) => sendSignedCopy(fd, id, t("uploadFailed")),
  });
  return (
    <form data-form="signed-copy" className="grid gap-3" onSubmit={onSubmit}>
      <SignedCopyInput />
      <SaveButton pending={pending} />
    </form>
  );
}

// ---------------------------------------------------------------- salary
export function SalaryForm({ row, employeeId, today }: { row?: Row; employeeId: string; today: string }) {
  const t = useTranslations("hr");
  const tc = useTranslations("common");
  const id = (row?.id as string) ?? null;
  const { onSubmit, pending } = useSubmit((fd) => send(saveSalary, id, fd), { undo: true });
  return (
    <form data-form="salary" className="grid gap-3 sm:grid-cols-2" onSubmit={onSubmit}>
      <input type="hidden" name="employee_id" value={employeeId} />
      <Field label={t("effectiveFrom")}><Input name="effective_from" type="date" required defaultValue={ymd(row?.effective_from) || today} /></Field>
      <Field label={t("payBasis")}>
        <Select name="pay_basis" defaultValue={String(row?.pay_basis ?? "monthly")}>{PAY_BASES.map((x) => <option key={x} value={x}>{t(`basis_${x}`)}</option>)}</Select>
      </Field>
      <Field label={t("basicSalary")}><Input name="basic_salary" type="number" min="0" step="0.01" inputMode="decimal" required defaultValue={money(row?.basic_salary)} /></Field>
      <Field label={t("allowances")} hint={tc("optional")}><Input name="allowances" type="number" min="0" step="0.01" inputMode="decimal" defaultValue={money(row?.allowances)} /></Field>
      <Field label={tc("notes")} hint={tc("optional")} className="sm:col-span-2"><Input name="note" defaultValue={String(row?.note ?? "")} maxLength={300} /></Field>
      <SaveButton pending={pending} />
    </form>
  );
}

// ---------------------------------------------------------------- government amounts
const SHARES = [["sss_ee", "sss_er", "sss"], ["philhealth_ee", "philhealth_er", "philhealth"], ["pagibig_ee", "pagibig_er", "pagibig"]] as const;

export function ContributionForm({ row, employeeId, month }: { row?: Row; employeeId: string; month: string }) {
  const t = useTranslations("hr");
  const id = (row?.id as string) ?? null;
  const { onSubmit, pending } = useSubmit((fd) => send(saveContribution, id, fd), { undo: true });
  return (
    <form data-form="contribution" className="grid gap-3 sm:grid-cols-2" onSubmit={onSubmit}>
      <input type="hidden" name="employee_id" value={employeeId} />
      <Field label={t("month")} className="sm:col-span-2">
        <Input name="month" type="month" required pattern="\d{4}-\d{2}" placeholder="2026-11" defaultValue={row ? ymd(row.month).slice(0, 7) : month} className="max-w-[14rem]" />
      </Field>
      {SHARES.map(([ee, er, key]) => (
        <div key={key} className="grid grid-cols-2 gap-2 sm:col-span-2">
          <Field label={`${t(key)} · ${t("employeeShare")}`}><Input name={ee} type="number" min="0" step="0.01" inputMode="decimal" defaultValue={money(row?.[ee])} placeholder="0.00" /></Field>
          <Field label={`${t(key)} · ${t("companyShare")}`}><Input name={er} type="number" min="0" step="0.01" inputMode="decimal" defaultValue={money(row?.[er])} placeholder="0.00" /></Field>
        </div>
      ))}
      <Field label={t("tax")}><Input name="tax" type="number" min="0" step="0.01" inputMode="decimal" defaultValue={money(row?.tax)} placeholder="0.00" /></Field>
      <SaveButton pending={pending} />
    </form>
  );
}

export function CopyMonthButton({ month, label }: { month: string; label: string }) {
  const t = useTranslations("hr");
  const tc = useTranslations("common");
  const toast = useToast();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState(false);
  const copy = () => start(async () => {
    const r = await send(copyContributions, month);
    if (!r.ok) { toast.show(r.error, "error"); return; }
    toast.show(t("copied", { n: r.data.copied }));
    setOpen(false);
    router.refresh();
  });
  return (
    <>
      <button type="button" data-open="copy-month" className="btn-secondary" onClick={() => setOpen(true)}>{t("copyLastMonth")}</button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={() => setOpen(false)}>
          <div className="card w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold">{t("copyLastMonth")}</h3>
            <p className="mt-2 text-sm text-brown/70">{t("copyHelp", { month: label })}</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>{tc("cancel")}</button>
              <button type="button" data-confirm-copy className="btn-primary" disabled={pending} onClick={copy}>{tc("confirm")}</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function LoanForm({ row, employeeId }: { row?: Row; employeeId: string }) {
  const t = useTranslations("hr");
  const tc = useTranslations("common");
  const id = (row?.id as string) ?? null;
  const { onSubmit, pending } = useSubmit((fd) => send(saveLoan, id, fd), { undo: true });
  return (
    <form data-form="loan" className="grid gap-3 sm:grid-cols-2" onSubmit={onSubmit}>
      <input type="hidden" name="employee_id" value={employeeId} />
      <Field label={t("loanKind")}>
        <Select name="kind" required defaultValue={String(row?.kind ?? "sss")}>{LOAN_KINDS.map((x) => <option key={x} value={x}>{t(x)}</option>)}</Select>
      </Field>
      <Field label={t("loanLabel")} hint={tc("optional")}><Input name="label" defaultValue={String(row?.label ?? "")} placeholder={t("loanLabelExample")} maxLength={80} /></Field>
      <Field label={t("loanAmount")}><Input name="amount" type="number" min="0.01" step="0.01" inputMode="decimal" required defaultValue={money(row?.amount)} /></Field>
      <Field label={t("monthlyPayment")}><Input name="monthly_payment" type="number" min="0" step="0.01" inputMode="decimal" defaultValue={money(row?.monthly_payment)} /></Field>
      <Field label={t("balance")}><Input name="balance" type="number" min="0" step="0.01" inputMode="decimal" required defaultValue={money(row?.balance)} /></Field>
      <Field label={t("loanStart")} hint={tc("optional")}><Input name="start_date" type="date" defaultValue={ymd(row?.start_date)} /></Field>
      <SaveButton pending={pending} />
    </form>
  );
}

export function ThirteenthForm({ row, employeeId, year }: { row?: Row; employeeId: string; year: number }) {
  const t = useTranslations("hr");
  const tc = useTranslations("common");
  const id = (row?.id as string) ?? null;
  const { onSubmit, pending } = useSubmit((fd) => send(saveThirteenth, id, fd), { undo: true });
  return (
    <form data-form="thirteenth" className="grid gap-3 sm:grid-cols-2" onSubmit={onSubmit}>
      <input type="hidden" name="employee_id" value={employeeId} />
      <Field label={t("year")}><Input name="year" type="number" min="2000" max="2100" step="1" inputMode="numeric" required defaultValue={String(row?.year ?? year)} /></Field>
      <Field label={tc("amount")}><Input name="amount" type="number" min="0" step="0.01" inputMode="decimal" required defaultValue={money(row?.amount)} /></Field>
      <Field label={t("paidOn")} hint={tc("optional")}><Input name="paid_on" type="date" defaultValue={ymd(row?.paid_on)} /></Field>
      <SaveButton pending={pending} />
    </form>
  );
}
