import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requirePerm } from "@/lib/auth";
import { readAs } from "@/lib/actions";
import { can } from "@/lib/perms";
import { date } from "@/lib/format";
import { PageHeader, Empty } from "@/components/ui/PageHeader";
import { HrTabs } from "./HrTabs";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("hr") };
}

const SHOW = ["current", "resigned", "all"] as const;

// HR: employee list. Only people with HR access and the boss can open any HR page (the database checks again).
export default async function HrEmployeesPage({ searchParams }: PageProps<"/staff/hr">) {
  const user = await requirePerm("internal", "hr");
  const t = await getTranslations("hr");
  const locale = await getLocale();
  const sp = await searchParams;
  const show = (SHOW as readonly string[]).includes(String(sp.show)) ? String(sp.show) : "current";
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const rows = await readAs(user, (tx) => tx`
    select id, full_name, position, status, date_hired::text as date_hired from app.hr_employees
    where deleted_at is null
      and (${show} = 'all' or (${show} = 'resigned') = (status = 'resigned'))
      and (${q} = '' or full_name ilike ${"%" + q + "%"} or position ilike ${"%" + q + "%"})
    order by full_name`);
  return (
    <>
      <PageHeader title={t("title")} subtitle={t("subtitle")} actions={can(user.perms, "hr", 2) && <Link className="btn-primary" href="/staff/hr/new" data-open="new-employee">+ {t("addEmployee")}</Link>} />
      <HrTabs active="employees" />
      <div className="mb-3 flex flex-wrap gap-2">
        {SHOW.map((s) => <Link key={s} href={`?show=${s}`} className={`rounded-full px-4 py-2 text-sm font-semibold ${show === s ? "bg-brown text-white" : "bg-white"}`}>{t(`show_${s}`)}</Link>)}
      </div>
      <form className="mb-4 flex gap-2"><input type="hidden" name="show" value={show} /><input className="input" name="q" defaultValue={q} placeholder={t("searchEmployees")} /><button className="btn-secondary shrink-0 whitespace-nowrap">{t("search")}</button></form>
      {rows.length === 0 ? <Empty>{t("noEmployees")}</Empty> : (
        <>
          <p className="mb-2 text-sm text-brown/60">{t("employeeCount", { n: rows.length })}</p>
          <div className="grid gap-3 md:grid-cols-2">
            {rows.map((e) => (
              <Link key={String(e.id)} href={`/staff/hr/${e.id}`} data-employee={String(e.full_name)} className="card flex items-start justify-between gap-3 hover:ring-sunny/40">
                <div className="min-w-0">
                  <div className="font-bold">{String(e.full_name)}</div>
                  <div className="text-sm text-brown/70">{String(e.position || "—")}</div>
                  <div className="mt-1 text-xs text-brown/60">{t("dateHired")}: {date(e.date_hired as string | null, locale)}</div>
                </div>
                <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${e.status === "regular" ? "bg-st-ok/15 text-st-ok" : e.status === "resigned" ? "bg-brown/10" : "bg-st-packing/15 text-st-packing"}`}>{t(`status_${e.status}`)}</span>
              </Link>
            ))}
          </div>
        </>
      )}
    </>
  );
}
