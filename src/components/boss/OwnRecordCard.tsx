import { getTranslations } from "next-intl/server";
import type { SessionUser } from "@/lib/auth";
import { readAs } from "@/lib/actions";
import { areaBase } from "@/lib/area-url";
import { OwnRecordButton } from "./OwnRecordButton";

/**
 * Staff app, Owner only: "use this agent / customer record yourself with your boss login".
 * Shown on the page of one agent or one customer. Other roles see nothing.
 * `usable` = false when this record cannot be the boss's own (an agent with its own login, an employee account).
 */
export async function OwnRecordCard({ user, kind, recordId, usable }: { user: SessionUser; kind: "agent" | "customer"; recordId: string; usable: boolean }) {
  if (user.roleKey !== "owner" || user.viewAs || user.acting) return null;
  const t = await getTranslations("bossApps");
  const [s] = await readAs(user, (tx) => kind === "agent"
    ? tx`select (select own_agent_id from app.profiles where id = ${user.id}) = ${recordId}::uuid as mine,
         exists (select 1 from app.profiles where own_agent_id = ${recordId}::uuid and id <> ${user.id}) as taken`
    : tx`select (select own_customer_id from app.profiles where id = ${user.id}) = ${recordId}::uuid as mine, false as taken`);
  const mine = Boolean(s?.mine);
  if (!mine && !usable) return null;
  const app = await areaBase(kind === "agent" ? "agent" : "portal");
  return (
    <section data-own-card={mine ? "mine" : s?.taken ? "taken" : "free"} className="card mb-4 border-l-4 border-sunny">
      <h2 className="font-bold">{t(mine ? `${kind}MineTitle` : `${kind}FreeTitle`)}</h2>
      <p className="mt-1 text-sm text-brown/70">{t(mine ? `${kind}MineHelp` : s?.taken ? `${kind}Taken` : `${kind}FreeHelp`)}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {mine && <a className="btn-primary btn-sm" data-own-open href={app}>{t(kind === "agent" ? "openAgentApp" : "openOrderApp")}</a>}
        {(mine || !s?.taken) && <OwnRecordButton kind={kind} recordId={recordId} mine={mine} />}
      </div>
    </section>
  );
}
