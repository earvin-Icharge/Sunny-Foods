import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { date, dateTime } from "@/lib/format";
import { DisciplineForm, LeaveForm, RemoveButton, SignedCopyUpload, Toggle } from "./HrForms";
import type { Row } from "./kinds";

type Rights = { canEdit: boolean; canRemove: boolean };

/** One leave line (used on the Leaves page and on the employee page). */
export async function LeaveItem({ row, showName, rights }: { row: Row; showName?: boolean; rights: Rights }) {
  const t = await getTranslations("hr");
  const tc = await getTranslations("common");
  const locale = await getLocale();
  const one = row.start_date === row.end_date;
  return (
    <li data-leave={String(row.id)} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-cream-light p-3">
      <div className="min-w-0">
        {showName && <Link href={`/staff/hr/${row.employee_id}`} className="font-bold text-sunny">{String(row.full_name)}</Link>}
        <div className={showName ? "text-sm" : "font-semibold"}>{t(`leave_${row.leave_type}`)} · {t("daysCount", { n: Number(row.days) })}</div>
        <div className="text-sm text-brown/70">{date(row.start_date as string, locale)}{one ? "" : ` – ${date(row.end_date as string, locale)}`}{row.half_day ? ` · ${t("halfDay")}` : ""}</div>
        {row.reason ? <div className="text-sm text-brown/60">{String(row.reason)}</div> : null}
      </div>
      {(rights.canEdit || rights.canRemove) && (
        <div className="flex flex-wrap items-center gap-1">
          {rights.canEdit && <Toggle name="edit-leave" label={tc("edit")}><LeaveForm row={row} /></Toggle>}
          {rights.canRemove && <RemoveButton table="hr_leaves" id={String(row.id)} />}
        </div>
      )}
    </li>
  );
}

/** One disciplinary record with its signed copy (used on the Disciplinary page and on the employee page). */
export async function DisciplineItem({ row, showName, rights, today }: { row: Row; showName?: boolean; rights: Rights; today: string }) {
  const t = await getTranslations("hr");
  const tc = await getTranslations("common");
  const locale = await getLocale();
  const id = String(row.id);
  return (
    <li data-discipline={id} className="grid gap-2 rounded-xl bg-cream-light p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          {showName && <Link href={`/staff/hr/${row.employee_id}`} className="font-bold text-sunny">{String(row.full_name)}</Link>}
          <div className={showName ? "text-sm font-semibold" : "font-semibold"}>{t(`record_${row.record_type}`)} · {date(row.case_date as string, locale)}</div>
        </div>
        {row.has_copy
          ? <span data-copy="yes" className="rounded-full bg-st-ok/15 px-3 py-1 text-xs font-bold text-st-ok">{t("copyUploaded")}</span>
          : <span data-copy="no" className="rounded-full bg-st-problem/10 px-3 py-1 text-xs font-bold text-st-problem">{t("copyMissing")}</span>}
      </div>
      <p className="whitespace-pre-wrap break-words text-sm">{String(row.details)}</p>
      {row.decision ? <p className="whitespace-pre-wrap break-words text-sm"><b>{t("decision")}:</b> {String(row.decision)}</p> : null}
      {row.has_copy ? (
        <div className="text-sm">
          <a data-view-copy href={`/staff/hr/discipline/${id}/file`} target="_blank" rel="noopener" className="font-semibold text-sunny">📎 {t("viewCopy")}</a>
          <span className="ml-2 break-all text-brown/60">{String(row.signed_copy_name ?? "")} · {dateTime(row.signed_copy_at as string, locale)}</span>
        </div>
      ) : null}
      {(rights.canEdit || rights.canRemove) && (
        <div className="flex flex-wrap items-center gap-1">
          {rights.canEdit && <Toggle name="upload-copy" label={row.has_copy ? t("replaceCopy") : `⬆ ${t("uploadCopy")}`}><SignedCopyUpload id={id} /></Toggle>}
          {rights.canEdit && <Toggle name="edit-discipline" label={tc("edit")}><DisciplineForm row={row} today={today} /></Toggle>}
          {rights.canRemove && <RemoveButton table="hr_discipline" id={id} />}
        </div>
      )}
    </li>
  );
}
