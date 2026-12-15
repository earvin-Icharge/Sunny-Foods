import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requirePerm } from "@/lib/auth";
import { readAs } from "@/lib/actions";
import { can } from "@/lib/perms";
import { date, todayManila } from "@/lib/format";
import { PageHeader, Empty } from "@/components/ui/PageHeader";
import { HrTabs } from "../HrTabs";
import { AttendanceDayForm, type DayLine } from "../HrForms";
import { monthLabel } from "../kinds";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("hrAttendance") };
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The day before or after, as YYYY-MM-DD (plain calendar arithmetic, no time zone involved). */
function shift(day: string, by: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + by)).toISOString().slice(0, 10);
}

// Attendance: HR types the time in and time out of every employee for one day.
export default async function AttendancePage({ searchParams }: PageProps<"/staff/hr/attendance">) {
  const user = await requirePerm("internal", "hr");
  const t = await getTranslations("hr");
  const locale = await getLocale();
  const sp = await searchParams;
  const today = todayManila();
  const asked = typeof sp.day === "string" && DAY.test(sp.day) && !Number.isNaN(Date.parse(sp.day)) ? sp.day : today;
  const day = asked > today ? today : asked; // no attendance for a day that has not come yet
  const rows = await readAs(user, (tx) => tx`
    select e.id, e.full_name, e.position, a.time_in::text as time_in, a.time_out::text as time_out, a.note,
      exists (select 1 from app.hr_leaves l where l.employee_id = e.id and l.deleted_at is null and ${day}::date between l.start_date and l.end_date) as on_leave
    from app.hr_employees e
    left join app.hr_attendance a on a.employee_id = e.id and a.day = ${day}::date and a.deleted_at is null
    where e.deleted_at is null and (e.status <> 'resigned' or a.id is not null)
    order by e.full_name`);
  const lines: DayLine[] = rows.map((r) => ({
    id: String(r.id), name: String(r.full_name), position: r.on_leave ? `${r.position ? r.position + " · " : ""}🌴 ${t("onLeave")}` : String(r.position ?? ""),
    timeIn: r.time_in ? String(r.time_in).slice(0, 5) : "", timeOut: r.time_out ? String(r.time_out).slice(0, 5) : "", note: String(r.note ?? ""),
  }));
  const entered = rows.filter((r) => r.time_in || r.time_out || r.note).length;
  const month = day.slice(0, 7);
  return (
    <>
      <PageHeader title={t("tab_attendance")} subtitle={t("attendanceSubtitle")}
        actions={<a className="btn-secondary" data-export href={`/api/hr/attendance?month=${month}`}>⬇ {t("excelMonth", { month: monthLabel(month, locale) })}</a>} />
      <HrTabs active="attendance" />
      <div className="card mb-4 grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link className="btn-secondary btn-sm" data-day="prev" href={`?day=${shift(day, -1)}`}>←</Link>
          <b data-day-shown={day} className="text-center">{date(day, locale)}{day === today ? ` · ${t("todayTag")}` : ""}</b>
          {day < today ? <Link className="btn-secondary btn-sm" data-day="next" href={`?day=${shift(day, 1)}`}>→</Link> : <span className="w-10" />}
        </div>
        <form className="flex flex-wrap items-end gap-2">
          <label className="min-w-[9.5rem] flex-1"><span className="label">{t("chooseDay")}</span><input className="input" type="date" name="day" defaultValue={day} max={today} /></label>
          <button className="btn-secondary shrink-0 whitespace-nowrap">{t("show")}</button>
        </form>
        <p className="text-sm text-brown/60" data-entered>{t("enteredCount", { n: entered, total: rows.length })}</p>
      </div>
      {lines.length === 0 ? <Empty>{t("noEmployees")}</Empty> : <AttendanceDayForm key={day} day={day} lines={lines} canEdit={can(user.perms, "hr", 2)} />}
    </>
  );
}
