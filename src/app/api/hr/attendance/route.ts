import { NextResponse, type NextRequest } from "next/server";
import ExcelJS from "exceljs";
import { getReadySession } from "@/lib/auth";
import { asUser, dbErrorMessage } from "@/lib/db";
import { myErrorText } from "@/lib/error-text";
import { can } from "@/lib/perms";
import { todayManila } from "@/lib/format";

// Excel file of one month of attendance (HR part). Runs as the user, so the database checks HR access again.
export async function GET(req: NextRequest) {
  const s = await getReadySession();
  if (!s || s.area !== "internal") return NextResponse.json({ error: "Please log in." }, { status: 401 });
  if (!can(s.perms, "hr")) return NextResponse.json({ error: "Not allowed." }, { status: 403 });
  const asked = req.nextUrl.searchParams.get("month") ?? "";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : todayManila().slice(0, 7);
  let rows: Record<string, unknown>[];
  try {
    rows = await asUser(s, (tx) => tx`
      select e.full_name as employee, coalesce(e.position, '') as position, a.day::text as date,
        to_char(a.time_in, 'HH24:MI') as time_in, to_char(a.time_out, 'HH24:MI') as time_out,
        case when a.time_in is not null and a.time_out is not null and a.time_out > a.time_in
          then round((extract(epoch from (a.time_out - a.time_in)) / 3600)::numeric, 2) end as hours,
        coalesce(a.note, '') as note
      from app.hr_attendance a join app.hr_employees e on e.id = a.employee_id
      where a.deleted_at is null and a.day >= ${month + "-01"}::date and a.day < (${month + "-01"}::date + interval '1 month')
      order by e.full_name, a.day`);
  } catch (e) {
    return NextResponse.json({ error: await myErrorText(dbErrorMessage(e)) }, { status: 400 });
  }
  const wb = new ExcelJS.Workbook();
  wb.creator = "Sunny Foods";
  const ws = wb.addWorksheet(`Attendance ${month}`);
  ws.columns = [
    { header: "Employee", key: "employee", width: 28 }, { header: "Position", key: "position", width: 20 },
    { header: "Date", key: "date", width: 12 }, { header: "Time in", key: "time_in", width: 10 }, { header: "Time out", key: "time_out", width: 10 },
    { header: "Hours", key: "hours", width: 8, style: { numFmt: "0.00" } }, { header: "Note", key: "note", width: 36 },
  ];
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF5EDE4" } };
  rows.forEach((r) => ws.addRow({ ...r, hours: r.hours === null ? null : Number(r.hours) }));
  ws.views = [{ state: "frozen", ySplit: 1 }];
  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(Buffer.from(buf as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${todayManila()}_SunnyFoods_attendance_${month}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
