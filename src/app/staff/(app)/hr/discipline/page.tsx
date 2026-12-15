import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { requirePerm } from "@/lib/auth";
import { readAs } from "@/lib/actions";
import { todayManila } from "@/lib/format";
import { PageHeader, Empty } from "@/components/ui/PageHeader";
import { HrTabs } from "../HrTabs";
import { DisciplineForm, Toggle } from "../HrForms";
import { DisciplineItem } from "../Items";
import { employeeOptions } from "../load";
import type { Row } from "../kinds";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("hrDiscipline") };
}

// Disciplinary records: HR writes the record, then uploads the signed copy (photo or PDF).
export default async function DisciplinePage({ searchParams }: PageProps<"/staff/hr/discipline">) {
  const user = await requirePerm("internal", "hr");
  const t = await getTranslations("hr");
  const sp = await searchParams;
  const missing = sp.copy === "missing";
  const level = user.perms.modules.hr?.level ?? 0;
  const today = todayManila();
  const d = await readAs(user, async (tx) => ({
    employees: await employeeOptions(tx),
    // the database leaves out the records of the person's own employee record (boss only)
    rows: await tx`select r.id, r.employee_id, e.full_name, r.record_type, r.case_date::text as case_date, r.details, r.decision,
        r.signed_copy_path is not null as has_copy, r.signed_copy_name, r.signed_copy_at
      from app.hr_discipline r join app.hr_employees e on e.id = r.employee_id
      where r.deleted_at is null and (${missing} = false or r.signed_copy_path is null)
      order by r.case_date desc, r.created_at desc limit 300`,
  }));
  const rights = { canEdit: level >= 3, canRemove: level >= 4 };
  return (
    <>
      <PageHeader title={t("tab_discipline")} subtitle={t("disciplineSubtitle")} />
      <HrTabs active="discipline" />
      {level >= 2 && <div className="mb-4 flex flex-wrap"><Toggle name="add-discipline" primary label={`+ ${t("addRecord")}`}><DisciplineForm employees={d.employees} today={today} /></Toggle></div>}
      <div className="mb-4 flex flex-wrap gap-2">
        <Link href="?" className={`rounded-full px-4 py-2 text-sm font-semibold ${!missing ? "bg-brown text-white" : "bg-white"}`}>{t("show_all")}</Link>
        <Link href="?copy=missing" data-filter="missing" className={`rounded-full px-4 py-2 text-sm font-semibold ${missing ? "bg-brown text-white" : "bg-white"}`}>{t("copyMissing")}</Link>
      </div>
      {d.rows.length === 0 ? <Empty>{t("noDiscipline")}</Empty> : (
        <ul className="grid gap-2 md:grid-cols-2">{(d.rows as Row[]).map((r) => <DisciplineItem key={String(r.id)} row={r} showName rights={rights} today={today} />)}</ul>
      )}
    </>
  );
}
