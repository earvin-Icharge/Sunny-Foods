"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { useAction } from "@/components/ui/useAction";
import { createPayRun, decidePayRun, refreshPayRun, releasePayRun, removePayRun, reopenPayRun, sendPayRun, setPayLine } from "./actions";

import type { ActionResult } from "@/lib/actions";
import { send } from "@/lib/send";
/** New salary list: monthly staff (a month) or per-day staff (a week). Wrapping choice buttons, not a dropdown (OH-010). */
export function NewPayRunForm({ thisMonth, monday }: { thisMonth: string; monday: string }) {
  const t = useTranslations("hr");
  const router = useRouter();
  const { submit, pending } = useAction();
  const [kind, setKind] = useState<"monthly" | "weekly">("monthly");
  return (
    <form data-form="pay-new" className="grid gap-3"
      onSubmit={submit((fd) => send(createPayRun, fd), { success: t("payCreated"), refresh: false, onDone: (runId) => router.push(`/staff/hr/payroll/${runId}`) })}>
      <input type="hidden" name="kind" value={kind} />
      <div className="flex flex-wrap gap-2" role="radiogroup">
        {(["monthly", "weekly"] as const).map((k) => (
          <button key={k} type="button" role="radio" aria-checked={kind === k} data-kind={k} onClick={() => setKind(k)}
            className={`rounded-xl px-4 py-2 text-left text-sm font-semibold ${kind === k ? "bg-sunny text-white" : "bg-white ring-1 ring-brown/15"}`}>
            {t(`payKind_${k}`)}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-2">
        {kind === "monthly"
          ? <Field label={t("payMonth")} className="min-w-[9.5rem] flex-1"><Input name="month" type="month" required defaultValue={thisMonth} /></Field>
          : <Field label={t("payWeekStart")} className="min-w-[9.5rem] flex-1"><Input name="start" type="date" required defaultValue={monday} /></Field>}
        <button className="btn-primary shrink-0" disabled={pending}>{t("payCreate")}</button>
      </div>
    </form>
  );
}

/** Days worked and allowances of one per-day employee (only while HR prepares the list). */
export function PayLineForm({ lineId, days, allowances }: { lineId: string; days: string; allowances: string }) {
  const t = useTranslations("hr");
  const tc = useTranslations("common");
  const { submit, pending } = useAction();
  return (
    <form data-form="pay-line" className="flex flex-wrap items-end gap-2" onSubmit={submit((fd) => send(setPayLine, lineId, fd))}>
      <Field label={t("payDays")} className="min-w-[7rem] flex-1">
        <Input name="days" type="number" min="0" max="7" step="0.5" inputMode="decimal" required defaultValue={days} />
      </Field>
      <Field label={t("allowances")} className="min-w-[7rem] flex-1">
        <Input name="allowances" type="number" min="0" step="0.01" inputMode="decimal" defaultValue={allowances} />
      </Field>
      <button className="btn-secondary shrink-0" disabled={pending}>{tc("save")}</button>
    </form>
  );
}

/** A note form that opens from its own button (send back, reopen). */
function NoteAction({ name, label, noteLabel, success, act }: {
  name: string; label: string; noteLabel: string; success: string; act: (fd: FormData) => Promise<ActionResult<null>>;
}) {
  const tc = useTranslations("common");
  const { submit, pending } = useAction();
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" data-open={name} className="btn-secondary" onClick={() => setOpen(true)}>{label}</button>;
  return (
    <form data-form={name} className="grid w-full basis-full gap-2 rounded-xl bg-cream-light p-3"
      onSubmit={submit(act, { success, onDone: () => setOpen(false) })}>
      <Field label={noteLabel}><Textarea name="note" required rows={3} maxLength={500} /></Field>
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={() => setOpen(false)}>{tc("cancel")}</button>
        <button className="btn-primary" disabled={pending}>{label}</button>
      </div>
    </form>
  );
}

/** What can be done with a list now: HR prepares, sends and marks released; the boss approves, sends back or reopens. */
export function PayRunActions({ runId, status, canPrepare, canRemove, isBoss, today }: {
  runId: string; status: string; canPrepare: boolean; canRemove: boolean; isBoss: boolean; today: string;
}) {
  const t = useTranslations("hr");
  const router = useRouter();
  const { run, submit, pending } = useAction();
  const preparing = status === "draft" || status === "returned";
  const buttons: React.ReactNode[] = [];
  if (preparing && canPrepare) {
    buttons.push(
      <button key="refresh" type="button" data-pay-action="refresh" className="btn-secondary" disabled={pending}
        onClick={() => run(() => send(refreshPayRun, runId), { success: t("payRefreshed") })}>{t("payRefresh")}</button>,
      <ConfirmButton key="send" testId="pay-send" className="btn-primary" disabled={pending} message={t("paySendConfirm")}
        onConfirm={() => run(() => send(sendPayRun, runId), { success: t("paySentToast") })}>{t("paySend")}</ConfirmButton>,
    );
  }
  if (preparing && canRemove) {
    buttons.push(
      <ConfirmButton key="remove" testId="pay-remove" className="btn-ghost text-st-problem" disabled={pending} message={t("payRemoveConfirm")}
        onConfirm={() => run(() => send(removePayRun, runId), { success: t("payRemoved"), refresh: false, onDone: () => router.push("/staff/hr/payroll") })}>{t("payRemove")}</ConfirmButton>,
    );
  }
  if (status === "sent" && isBoss) {
    buttons.push(
      <ConfirmButton key="approve" testId="pay-approve" className="btn-primary" disabled={pending} message={t("payApproveConfirm")}
        onConfirm={() => run(() => send(decidePayRun, runId, true, new FormData()), { success: t("payApprovedToast") })}>{t("payApprove")}</ConfirmButton>,
      <NoteAction key="back" name="pay-send-back" label={t("paySendBack")} noteLabel={t("payBackNote")} success={t("paySentBack")}
        act={(fd) => send(decidePayRun, runId, false, fd)} />,
    );
  }
  if (status === "approved" && isBoss) {
    buttons.push(<NoteAction key="reopen" name="pay-reopen" label={t("payReopen")} noteLabel={t("payReopenNote")} success={t("payReopened")}
      act={(fd) => send(reopenPayRun, runId, fd)} />);
  }
  if (status === "approved" && canPrepare) {
    buttons.push(
      <form key="release" data-form="pay-release" className="flex w-full basis-full flex-wrap items-end gap-2 rounded-xl bg-cream-light p-3"
        onSubmit={submit((fd) => send(releasePayRun, runId, fd), { success: t("payReleasedToast") })}>
        <Field label={t("payReleaseDate")} className="min-w-[9.5rem] flex-1"><Input name="released_on" type="date" required max={today} defaultValue={today} /></Field>
        <button className="btn-primary shrink-0" disabled={pending}>{t("payRelease")}</button>
      </form>,
    );
  }
  if (!buttons.length) return null;
  return <div className="no-print flex flex-wrap items-start gap-2" data-pay-actions>{buttons}</div>;
}
