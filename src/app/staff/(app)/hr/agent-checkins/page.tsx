import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requirePerm } from "@/lib/auth";
import { readAs } from "@/lib/actions";
import { date, todayManila } from "@/lib/format";
import { PageHeader, Empty } from "@/components/ui/PageHeader";
import { HrTabs } from "../HrTabs";

export const metadata = { title: "HR · Agent check-ins" };

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The day before or after, as YYYY-MM-DD (plain calendar arithmetic, no time zone involved). */
function shift(day: string, by: number): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + by)).toISOString().slice(0, 10);
}
const clock = (d: unknown) => new Date(d as string | Date).toLocaleTimeString("en-PH", { timeZone: "Asia/Manila", hour: "numeric", minute: "2-digit" });
const mapLink = (lat: unknown, lng: unknown) => `https://www.google.com/maps?q=${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`;

// Agent check-ins with location. Only HR and the boss can open this (HR part); the database checks again.
// One day for all agents, or the last 31 days of one agent (tap a name).
export default async function AgentCheckinsPage({ searchParams }: PageProps<"/staff/hr/agent-checkins">) {
  const user = await requirePerm("internal", "hr");
  const t = await getTranslations("agentCheckin");
  const th = await getTranslations("hr");
  const locale = await getLocale();
  const sp = await searchParams;
  const today = todayManila();
  const asked = typeof sp.day === "string" && DAY.test(sp.day) && !Number.isNaN(Date.parse(sp.day)) ? sp.day : today;
  const day = asked > today ? today : asked;
  const agentId = typeof sp.agent === "string" && UUID.test(sp.agent) ? sp.agent : null;
  const from = agentId ? shift(today, -30) : day;
  const to = agentId ? today : day;
  const rows = await readAs(user, (tx) => tx`
    select id, agent_id, agent_name, work_date::text as work_date, in_at, in_lat, in_lng, in_accuracy_m, out_at, out_lat, out_lng, out_accuracy_m
    from app.agent_checkin_list(${from}::date, ${to}::date, ${agentId}::uuid)`);
  const agentName = agentId ? String(rows[0]?.agent_name ?? "") : "";
  const near = (m: unknown) => (m === null || m === undefined ? "" : ` · ${t("within", { m: Number(m) })}`);
  return (
    <>
      <PageHeader title={th("tab_agentCheckins")} subtitle={t("listSubtitle")} />
      <HrTabs active="agentCheckins" />
      <div className="card mb-4 grid gap-3">
        {agentId ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <b data-agent-shown={agentId}>{agentName ? t("lastDaysOf", { name: agentName }) : t("lastDays")}</b>
            <Link className="btn-secondary btn-sm" data-all-agents href={`?day=${today}`}>← {t("allAgents")}</Link>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Link className="btn-secondary btn-sm" data-day="prev" href={`?day=${shift(day, -1)}`}>←</Link>
              <b data-day-shown={day} className="text-center">{date(day, locale)}{day === today ? ` · ${th("todayTag")}` : ""}</b>
              {day < today ? <Link className="btn-secondary btn-sm" data-day="next" href={`?day=${shift(day, 1)}`}>→</Link> : <span className="w-10" />}
            </div>
            <form className="flex flex-wrap items-end gap-2">
              <label className="min-w-[9.5rem] flex-1"><span className="label">{th("chooseDay")}</span><input className="input" type="date" name="day" defaultValue={day} max={today} /></label>
              <button className="btn-secondary shrink-0 whitespace-nowrap">{th("show")}</button>
            </form>
          </>
        )}
        <p className="text-sm text-brown/60" data-checkin-count={rows.length}>{t("count", { n: rows.length })}</p>
      </div>
      {rows.length === 0 ? <Empty>{t("none")}</Empty> : (
        <ul className="grid gap-3">
          {rows.map((r) => {
            const mins = r.out_at ? Math.max(0, Math.round((new Date(r.out_at as Date).getTime() - new Date(r.in_at as Date).getTime()) / 60000)) : null;
            return (
              <li key={String(r.id)} className="card" data-checkin-row={String(r.agent_id)}>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  {agentId ? <b>{date(String(r.work_date), locale)}</b>
                    : <Link className="font-bold underline" data-agent-link href={`?agent=${r.agent_id}`}>{String(r.agent_name)}</Link>}
                  <span className="text-sm text-brown/60">{mins === null ? "" : t("duration", { h: Math.floor(mins / 60), m: mins % 60 })}</span>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span data-in><b>{t("in")}</b> {clock(r.in_at)}{near(r.in_accuracy_m)}</span>
                  <a className="btn-secondary btn-sm" data-map="in" target="_blank" rel="noopener noreferrer" href={mapLink(r.in_lat, r.in_lng)}>🗺 {t("map")}</a>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-sm">
                  {r.out_at ? (
                    <>
                      <span data-out><b>{t("out")}</b> {clock(r.out_at)}{near(r.out_accuracy_m)}</span>
                      <a className="btn-secondary btn-sm" data-map="out" target="_blank" rel="noopener noreferrer" href={mapLink(r.out_lat, r.out_lng)}>🗺 {t("map")}</a>
                    </>
                  ) : <span data-out="none" className="font-semibold text-st-packing">{String(r.work_date) === today ? t("stillIn") : t("noOut")}</span>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
