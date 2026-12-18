"use server";
import { runAction, UserError } from "@/lib/actions";
import { keyedAction } from "@/lib/save-key";

// Salary approval (migration 0032). Every step runs as the logged-in user; the database functions decide who may
// do it (HR prepares, sends and marks released; only the boss approves, sends back or reopens).
const HR = { area: "internal" as const, module: "hr" as const };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function id(v: string): string {
  if (!UUID.test(v)) throw new UserError("Salary list not found.");
  return v;
}
function text(fd: FormData, k: string) { return String(fd.get(k) ?? "").trim(); }
function day(v: string, label: string): string {
  if (!DAY.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) throw new UserError(`${label}: enter a date.`);
  return v;
}
function amount(v: string, label: string): number {
  if (v === "") return 0;
  const n = Number(v.replace(/,/g, ""));
  if (!Number.isFinite(n) || n < 0) throw new UserError(`${label}: enter an amount (0 or more).`);
  return Math.round(n * 100) / 100;
}

/** New list: monthly (start = the month "YYYY-MM") or weekly per-day staff (start = first day of the week). */
export const createPayRun = keyedAction(async function createPayRun(fd: FormData) {
  return runAction({ ...HR, level: 2 }, async (tx) => {
    const kind = text(fd, "kind");
    if (kind !== "monthly" && kind !== "weekly") throw new UserError("Choose monthly or weekly.");
    const raw = kind === "monthly" ? text(fd, "month") : text(fd, "start");
    const start = kind === "monthly" ? day(/^\d{4}-\d{2}$/.test(raw) ? `${raw}-01` : "", "Month") : day(raw, "First day");
    const [r] = await tx`select app.hr_pay_run_create(${kind}, ${start}::date) as id`;
    return String(r.id);
  });
});

export const refreshPayRun = keyedAction(async function refreshPayRun(runId: string) {
  return runAction({ ...HR, level: 2 }, async (tx) => { await tx`select app.hr_pay_run_refresh(${id(runId)})`; return null; });
});

/** Days worked (0 to 7, half days as .5) and allowances of one per-day employee. */
export const setPayLine = keyedAction(async function setPayLine(lineId: string, fd: FormData) {
  return runAction({ ...HR, level: 2 }, async (tx) => {
    const v = text(fd, "days");
    if (v === "") throw new UserError("Days worked: enter 0 to 7 (half days as .5).");
    const days = Number(v);
    if (!Number.isFinite(days)) throw new UserError("Days worked: enter 0 to 7 (half days as .5).");
    await tx`select app.hr_pay_line_set(${id(lineId)}, ${days}, ${amount(text(fd, "allowances"), "Allowances")})`;
    return null;
  });
});

export const sendPayRun = keyedAction(async function sendPayRun(runId: string) {
  return runAction({ ...HR, level: 2 }, async (tx) => { await tx`select app.hr_pay_run_send(${id(runId)})`; return null; });
});

/** The boss: approve (note optional) or send back (note required). */
export const decidePayRun = keyedAction(async function decidePayRun(runId: string, approve: boolean, fd: FormData) {
  return runAction({ ...HR, level: 1 }, async (tx) => {
    await tx`select app.hr_pay_run_decide(${id(runId)}, ${approve}, ${text(fd, "note")})`;
    return null;
  });
});

export const reopenPayRun = keyedAction(async function reopenPayRun(runId: string, fd: FormData) {
  return runAction({ ...HR, level: 1 }, async (tx) => { await tx`select app.hr_pay_run_reopen(${id(runId)}, ${text(fd, "note")})`; return null; });
});

export const releasePayRun = keyedAction(async function releasePayRun(runId: string, fd: FormData) {
  return runAction({ ...HR, level: 2 }, async (tx) => {
    await tx`select app.hr_pay_run_release(${id(runId)}, ${day(text(fd, "released_on"), "Release date")}::date)`;
    return null;
  });
});

export const removePayRun = keyedAction(async function removePayRun(runId: string) {
  return runAction({ ...HR, level: 4 }, async (tx) => { await tx`select app.hr_pay_run_remove(${id(runId)})`; return null; });
});
