"use server";
import { randomUUID } from "node:crypto";
import { runAction, UserError } from "@/lib/actions";
import { keyedAction } from "@/lib/save-key";
import { asSystem, type Tx } from "@/lib/db";
import { PRIVATE_BUCKET, removePrivateFiles, signedUploadUrl } from "@/lib/storage";
import { EMP_STATUSES, HR_TABLES, LEAVE_TYPES, LOAN_KINDS, MAX_SIGNED_COPY_MB, PAY_BASES, RECORD_TYPES, SIGNED_COPY_TYPES } from "./kinds";

// HR part (migration 0028). Every save runs as the logged-in user, so the database rules decide:
// only people with HR access and the boss; the HR person's own salary and disciplinary records are boss only.
const HR = { area: "internal" as const, module: "hr" as const };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function str(fd: FormData, k: string) { const v = fd.get(k); return v === null || String(v).trim() === "" ? null : String(v).trim(); }
function uuid(v: string | null, label: string): string {
  if (!v || !UUID.test(v)) throw new UserError(`Choose ${label}.`);
  return v;
}
function oneOf<T extends string>(v: string | null, list: readonly T[], label: string): T {
  if (!v || !(list as readonly string[]).includes(v)) throw new UserError(`Choose ${label}.`);
  return v as T;
}
function isoDate(v: string | null, label: string): string | null {
  if (v === null) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) throw new UserError(`${label}: enter a date.`);
  return v;
}
function needDate(v: string | null, label: string): string {
  const d = isoDate(v, label);
  if (!d) throw new UserError(`${label} is required.`);
  return d;
}
/** Peso amount, 2 decimals. Empty = 0 unless required. */
function money(fd: FormData, k: string, label: string, required = false): number {
  const v = str(fd, k);
  if (v === null) { if (required) throw new UserError(`${label} is required.`); return 0; }
  const n = Number(v.replace(/,/g, ""));
  if (!Number.isFinite(n) || n < 0) throw new UserError(`${label}: enter an amount (0 or more).`);
  return Math.round(n * 100) / 100;
}
function clock(v: string | null, label: string): string | null {
  if (v === null) return null;
  if (!/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(v)) throw new UserError(`${label}: enter a time like 08:00.`);
  return v.slice(0, 5);
}
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000) + 1;

// ---------------------------------------------------------------- employees
export const saveEmployee = keyedAction(async function saveEmployee(id: string | null, fd: FormData) {
  return runAction({ ...HR, level: id ? 3 : 2, audit: { table: "hr_employees", id: (d: string) => d } }, async (tx) => {
    const row = {
      full_name: str(fd, "full_name"), position: str(fd, "position") ?? "",
      status: oneOf(str(fd, "status") ?? "probationary", EMP_STATUSES, "a status"),
      date_hired: isoDate(str(fd, "date_hired"), "Start date"), date_ended: isoDate(str(fd, "date_ended"), "End date"),
      sss_no: str(fd, "sss_no") ?? "", philhealth_no: str(fd, "philhealth_no") ?? "", pagibig_no: str(fd, "pagibig_no") ?? "", tin: str(fd, "tin") ?? "",
      profile_id: str(fd, "profile_id"),
    };
    if (!row.full_name) throw new UserError("Name is required.");
    if (row.date_hired && row.date_ended && row.date_ended < row.date_hired) throw new UserError("The end date is before the start date.");
    if (row.profile_id) {
      uuid(row.profile_id, "a staff account");
      const [p] = await tx`select 1 from app.profiles p join app.roles r on r.key = p.role_key where p.id = ${row.profile_id} and r.area = 'internal' and p.deleted_at is null`;
      if (!p) throw new UserError("Choose a staff account.");
      const [taken] = await tx`select full_name from app.hr_employees where profile_id = ${row.profile_id} and deleted_at is null and id is distinct from ${id}`;
      if (taken) throw new UserError(`That staff account is already linked to ${taken.full_name}.`);
    }
    if (id) {
      const r = await tx`update app.hr_employees set ${tx(row)} where id = ${id} and deleted_at is null returning id`;
      if (!r.length) throw new UserError("Employee not found.");
      return id;
    }
    const [r] = await tx`insert into app.hr_employees ${tx(row)} returning id`;
    return String(r.id);
  });
});

/** Remove = the line is kept, marked as removed (never a real delete). Needs HR level 4+; Undo works right after. */
export const removeRecord = keyedAction(async function removeRecord(table: string, id: string) {
  return runAction({ ...HR, level: 4, audit: { table, id: () => id } }, async (tx) => {
    if (!(HR_TABLES as readonly string[]).includes(table) || !UUID.test(id)) throw new UserError("Not allowed.");
    if (table === "hr_employees") {
      const [has] = await tx`select (exists (select 1 from app.hr_attendance where employee_id = ${id} and deleted_at is null)
        or exists (select 1 from app.hr_leaves where employee_id = ${id} and deleted_at is null)
        or exists (select 1 from app.hr_discipline where employee_id = ${id} and deleted_at is null)
        or exists (select 1 from app.hr_salaries where employee_id = ${id} and deleted_at is null)
        or exists (select 1 from app.hr_contributions where employee_id = ${id} and deleted_at is null)
        or exists (select 1 from app.hr_loans where employee_id = ${id} and deleted_at is null)
        or exists (select 1 from app.hr_thirteenth where employee_id = ${id} and deleted_at is null)) as yes`;
      if (has.yes) throw new UserError("This employee has records. Set the status to Resigned instead.");
    }
    const r = await tx`update app.${tx(table)} set deleted_at = now() where id = ${id} and deleted_at is null returning id`;
    if (!r.length) throw new UserError("Record not found.");
    return id;
  });
});

// ---------------------------------------------------------------- attendance (one day, all employees)
export const saveAttendanceDay = keyedAction(async function saveAttendanceDay(dayRaw: string, fd: FormData) {
  return runAction({ ...HR, level: 2 }, async (tx) => {
    const day = needDate(dayRaw, "Date");
    const ids = fd.getAll("emp").map(String).filter((x) => UUID.test(x));
    if (!ids.length) throw new UserError("No employees to save.");
    const old = await tx`select id, employee_id, time_in::text as time_in, time_out::text as time_out, note
      from app.hr_attendance where day = ${day} and deleted_at is null and employee_id = any(${ids}::uuid[])`;
    const byEmp = new Map(old.map((r) => [String(r.employee_id), r]));
    let saved = 0;
    for (const id of ids) {
      const line = { time_in: clock(str(fd, `in_${id}`), "Time in"), time_out: clock(str(fd, `out_${id}`), "Time out"), note: str(fd, `note_${id}`) ?? "" };
      const empty = !line.time_in && !line.time_out && !line.note;
      const ex = byEmp.get(id);
      if (ex) {
        const same = (ex.time_in as string | null)?.slice(0, 5) === (line.time_in ?? undefined) && (ex.time_out as string | null)?.slice(0, 5) === (line.time_out ?? undefined)
          && String(ex.note) === line.note;
        if (same) continue;
        if (empty) await tx`update app.hr_attendance set deleted_at = now() where id = ${ex.id as string}`;
        else await tx`update app.hr_attendance set ${tx(line)} where id = ${ex.id as string}`;
        saved++;
      } else if (!empty) {
        await tx`insert into app.hr_attendance ${tx({ employee_id: id, day, ...line })}`;
        saved++;
      }
    }
    return { saved };
  });
});

// ---------------------------------------------------------------- leaves
export const saveLeave = keyedAction(async function saveLeave(id: string | null, fd: FormData) {
  return runAction({ ...HR, level: id ? 3 : 2, audit: { table: "hr_leaves", id: (d: string) => d } }, async (tx) => {
    const half = fd.get("half_day") === "on";
    const start = needDate(str(fd, "start_date"), "First day");
    const end = half ? start : needDate(str(fd, "end_date") ?? start, "Last day");
    if (end < start) throw new UserError("The last day is before the first day.");
    const typed = str(fd, "days");
    const days = half ? 0.5 : typed === null ? daysBetween(start, end) : Number(typed);
    if (!Number.isFinite(days) || days <= 0) throw new UserError("Days: enter a number above 0.");
    const row = {
      employee_id: uuid(str(fd, "employee_id"), "an employee"), leave_type: oneOf(str(fd, "leave_type"), LEAVE_TYPES, "a leave type"),
      start_date: start, end_date: end, half_day: half, days, reason: str(fd, "reason") ?? "",
    };
    return saveRow(tx, "hr_leaves", id, row);
  });
});

// ---------------------------------------------------------------- disciplinary records + signed copy
// The signed copy goes from the browser straight to private file storage with a one-time link (the app server takes
// 4.5 MB at most per save, less than many phone photos). Step 1 gives the link, the save (step 2) checks what arrived.
const MAX_COPY_BYTES = MAX_SIGNED_COPY_MB * 1024 * 1024;
const COPY_PATH = /^hr\/discipline\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/;

/** Step 1: checks the right to save for this employee, then gives a one-time link into the record's own private folder. */
export const startSignedCopy = keyedAction(async function startSignedCopy(recordId: string | null, employeeId: string | null, file: { type: string; size: number }) {
  return runAction({ ...HR, level: recordId ? 3 : 2, noKey: "only hands out a one-time upload link, which must not be stored; it saves no row" }, async (tx) => {
    const ext = SIGNED_COPY_TYPES[String(file?.type)];
    if (!ext) throw new UserError("Use a photo (JPG or PNG) or a PDF for the signed copy.");
    if (!(Number(file.size) > 0) || Number(file.size) > MAX_COPY_BYTES) throw new UserError(`The file is too big (max ${MAX_SIGNED_COPY_MB} MB).`);
    if (recordId) {
      const [cur] = await tx`select id from app.hr_discipline where id = ${uuid(recordId, "a record")} and deleted_at is null and app.hr_can_private(employee_id, 3::smallint)`;
      if (!cur) throw new UserError("Record not found.");
    } else {
      const [ok] = await tx`select app.hr_can_private(${uuid(employeeId, "an employee")}::uuid, 2::smallint) as ok`;
      if (!ok.ok) throw new UserError("You are not allowed to save a record for this employee.");
    }
    const id = recordId ?? randomUUID();
    const path = `hr/discipline/${id}/${randomUUID()}.${ext}`;
    let url: string;
    try { url = await signedUploadUrl(path); } catch (e) { throw new UserError((e as Error).message); }
    return { id, path, url };
  });
});

/** Step 2 (inside the save): the file named by the browser must be in this record's folder, must have arrived, and must keep the rules. */
async function takeSignedCopy(recordId: string, fd: FormData, userId: string) {
  const path = str(fd, "copy_path");
  if (!path) return null;
  if (!COPY_PATH.test(path) || !path.startsWith(`hr/discipline/${recordId}/`)) throw new UserError("The signed copy does not belong to this record. Please choose the file again.");
  // read from the storage's own list of files (never trust what the browser says about the file)
  const [o] = await asSystem((sys) => sys`select (metadata->>'size')::bigint as size, metadata->>'mimetype' as type
    from storage.objects where bucket_id = ${PRIVATE_BUCKET} and name = ${path}`);
  if (!o) throw new UserError("The file did not arrive. Please try again.");
  if (Number(o.size) > MAX_COPY_BYTES || !SIGNED_COPY_TYPES[String(o.type)]) {
    await removePrivateFiles([path]);
    throw new UserError(`The signed copy must be a photo (JPG or PNG) or a PDF, up to ${MAX_SIGNED_COPY_MB} MB.`);
  }
  return { signed_copy_path: path, signed_copy_name: (str(fd, "copy_name") ?? "signed copy").slice(0, 120), signed_copy_at: new Date(), signed_copy_by: userId };
}

export const saveDiscipline = keyedAction(async function saveDiscipline(id: string | null, fd: FormData) {
  return runAction({ ...HR, level: id ? 3 : 2, audit: { table: "hr_discipline", id: (d: string) => d } }, async (tx, u) => {
    const row = {
      employee_id: uuid(str(fd, "employee_id"), "an employee"), record_type: oneOf(str(fd, "record_type"), RECORD_TYPES, "a record type"),
      case_date: needDate(str(fd, "case_date"), "Date"), details: str(fd, "details"), decision: str(fd, "decision") ?? "",
    };
    if (!row.details) throw new UserError("Details are required.");
    const [ok] = await tx`select app.hr_can_private(${row.employee_id}::uuid, ${id ? 3 : 2}::smallint) as ok`;
    if (!ok.ok) throw new UserError("You are not allowed to save a record for this employee.");
    if (id) {
      const [cur] = await tx`select id from app.hr_discipline where id = ${id} and deleted_at is null`;
      if (!cur) throw new UserError("Record not found.");
      const copy = await takeSignedCopy(id, fd, u.id);
      await tx`update app.hr_discipline set ${tx({ ...row, ...(copy ?? {}) })} where id = ${id}`;
      return id;
    }
    // a new record that comes with a signed copy uses the id step 1 made (the file is already in that record's folder)
    const newId = str(fd, "copy_path") ? uuid(str(fd, "new_id"), "the file again") : randomUUID();
    const copy = await takeSignedCopy(newId, fd, u.id);
    await tx`insert into app.hr_discipline ${tx({ id: newId, ...row, ...(copy ?? {}) })}`;
    return newId;
  });
});

export const attachSignedCopy = keyedAction(async function attachSignedCopy(id: string, fd: FormData) {
  return runAction({ ...HR, level: 3, audit: { table: "hr_discipline", id: () => id } }, async (tx, u) => {
    const [cur] = await tx`select id from app.hr_discipline where id = ${uuid(id, "a record")} and deleted_at is null and app.hr_can_private(employee_id, 3::smallint)`;
    if (!cur) throw new UserError("Record not found.");
    const copy = await takeSignedCopy(id, fd, u.id);
    if (!copy) throw new UserError("Choose the signed copy (photo or PDF).");
    await tx`update app.hr_discipline set ${tx(copy)} where id = ${id}`;
    return id;
  });
});

// ---------------------------------------------------------------- salary + government amounts
export const saveSalary = keyedAction(async function saveSalary(id: string | null, fd: FormData) {
  return runAction({ ...HR, level: id ? 3 : 2, audit: { table: "hr_salaries", id: (d: string) => d } }, async (tx) => {
    const row = {
      employee_id: uuid(str(fd, "employee_id"), "an employee"), effective_from: needDate(str(fd, "effective_from"), "Starts on"),
      pay_basis: oneOf(str(fd, "pay_basis") ?? "monthly", PAY_BASES, "per month or per day"),
      basic_salary: money(fd, "basic_salary", "Basic salary", true), allowances: money(fd, "allowances", "Allowances"), note: str(fd, "note") ?? "",
    };
    const [dup] = await tx`select 1 from app.hr_salaries where employee_id = ${row.employee_id} and effective_from = ${row.effective_from}
      and deleted_at is null and id is distinct from ${id}`;
    if (dup) throw new UserError("There is already a salary line starting on that date. Change that line instead.");
    return saveRow(tx, "hr_salaries", id, row);
  });
});

function monthStart(v: string | null): string {
  if (!v || !/^\d{4}-(0[1-9]|1[0-2])$/.test(v.slice(0, 7))) throw new UserError("Month: enter it like 2026-11.");
  return `${v.slice(0, 7)}-01`;
}

export const saveContribution = keyedAction(async function saveContribution(id: string | null, fd: FormData) {
  return runAction({ ...HR, level: id ? 3 : 2, audit: { table: "hr_contributions", id: (d: string) => d } }, async (tx) => {
    const row = {
      employee_id: uuid(str(fd, "employee_id"), "an employee"), month: monthStart(str(fd, "month")),
      sss_ee: money(fd, "sss_ee", "SSS employee share"), sss_er: money(fd, "sss_er", "SSS company share"),
      philhealth_ee: money(fd, "philhealth_ee", "PhilHealth employee share"), philhealth_er: money(fd, "philhealth_er", "PhilHealth company share"),
      pagibig_ee: money(fd, "pagibig_ee", "Pag-IBIG employee share"), pagibig_er: money(fd, "pagibig_er", "Pag-IBIG company share"),
      tax: money(fd, "tax", "Withholding tax"),
    };
    const [dup] = await tx`select 1 from app.hr_contributions where employee_id = ${row.employee_id} and month = ${row.month}
      and deleted_at is null and id is distinct from ${id}`;
    if (dup) throw new UserError("That month already has a line for this employee. Change that line instead.");
    return saveRow(tx, "hr_contributions", id, row);
  });
});

/** Copies last month's amounts for every employee who has no line yet in this month (amounts are usually the same). */
export const copyContributions = keyedAction(async function copyContributions(monthRaw: string) {
  return runAction({ ...HR, level: 2 }, async (tx) => {
    const month = monthStart(monthRaw);
    const r = await tx`insert into app.hr_contributions (employee_id, month, sss_ee, sss_er, philhealth_ee, philhealth_er, pagibig_ee, pagibig_er, tax)
      select c.employee_id, ${month}::date, c.sss_ee, c.sss_er, c.philhealth_ee, c.philhealth_er, c.pagibig_ee, c.pagibig_er, c.tax
      from app.hr_contributions c join app.hr_employees e on e.id = c.employee_id
      where c.month = (${month}::date - interval '1 month')::date and c.deleted_at is null and e.deleted_at is null and e.status <> 'resigned'
        and not exists (select 1 from app.hr_contributions x where x.employee_id = c.employee_id and x.month = ${month}::date and x.deleted_at is null)
      returning id`;
    return { copied: r.length };
  });
});

export const saveLoan = keyedAction(async function saveLoan(id: string | null, fd: FormData) {
  return runAction({ ...HR, level: id ? 3 : 2, audit: { table: "hr_loans", id: (d: string) => d } }, async (tx) => {
    const row = {
      employee_id: uuid(str(fd, "employee_id"), "an employee"), kind: oneOf(str(fd, "kind"), LOAN_KINDS, "SSS or Pag-IBIG"), label: str(fd, "label") ?? "",
      amount: money(fd, "amount", "Loan amount", true), monthly_payment: money(fd, "monthly_payment", "Monthly payment"),
      balance: money(fd, "balance", "Balance", true), start_date: isoDate(str(fd, "start_date"), "Start date"),
    };
    if (row.amount <= 0) throw new UserError("Loan amount must be above 0.");
    if (row.balance > row.amount) throw new UserError("The balance cannot be more than the loan amount.");
    return saveRow(tx, "hr_loans", id, row);
  });
});

export const saveThirteenth = keyedAction(async function saveThirteenth(id: string | null, fd: FormData) {
  return runAction({ ...HR, level: id ? 3 : 2, audit: { table: "hr_thirteenth", id: (d: string) => d } }, async (tx) => {
    const year = Number(str(fd, "year"));
    if (!Number.isInteger(year) || year < 2000 || year > 2100) throw new UserError("Year: enter it like 2026.");
    const row = { employee_id: uuid(str(fd, "employee_id"), "an employee"), year, amount: money(fd, "amount", "Amount", true), paid_on: isoDate(str(fd, "paid_on"), "Paid on") };
    const [dup] = await tx`select 1 from app.hr_thirteenth where employee_id = ${row.employee_id} and year = ${year} and deleted_at is null and id is distinct from ${id}`;
    if (dup) throw new UserError("That year already has a line for this employee. Change that line instead.");
    return saveRow(tx, "hr_thirteenth", id, row);
  });
});

/** Insert, or update one visible line. The database rules (RLS) decide who may; a hidden line reads as "not found". */
async function saveRow(tx: Tx, table: "hr_leaves" | "hr_salaries" | "hr_contributions" | "hr_loans" | "hr_thirteenth", id: string | null, row: Record<string, unknown>): Promise<string> {
  if (id) {
    const r = await tx`update app.${tx(table)} set ${tx(row)} where id = ${id} and deleted_at is null returning id`;
    if (!r.length) throw new UserError("Record not found.");
    return id;
  }
  const [r] = await tx`insert into app.${tx(table)} ${tx(row)} returning id`;
  return String(r.id);
}
