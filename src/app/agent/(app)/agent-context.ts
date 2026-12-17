import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { requireArea, type SessionUser } from "@/lib/auth";
import { asUser } from "@/lib/db";

export type AgentCtx = {
  user: SessionUser;
  agent: { id: string; name: string; type: string; status: string; referral_code: string; referral_active: boolean; last_working_day: string | null; portal_locked_at: string | null } | null;
  canOrder: boolean;
  canRefer: boolean;
};

/**
 * The logged-in agent (Spec 7.14). A stopped agent (locked, set to Inactive, or resigned and past his last working
 * day: 0036 and 0037, app.agent_me() gives him back as locked) sees only the "closed" page.
 */
export const getAgentCtx = cache(async (): Promise<AgentCtx> => {
  const user = await requireArea("agent");
  const [a] = await asUser(user, (tx) => tx`
    select a.id, a.name, a.type, a.status, a.referral_code, a.referral_active, a.last_working_day::text as last_working_day,
           a.portal_locked_at
    from app.agent_me() a where a.id is not null`);
  if (!a) return { user, agent: null, canOrder: false, canRefer: false };
  return {
    user,
    agent: { id: String(a.id), name: String(a.name), type: String(a.type), status: String(a.status), referral_code: String(a.referral_code),
      referral_active: Boolean(a.referral_active), last_working_day: (a.last_working_day as string) ?? null, portal_locked_at: (a.portal_locked_at as string) ?? null },
    canOrder: a.status === "active" && user.perms.fields.ag_act_order === "on",
    canRefer: a.status === "active" && Boolean(a.referral_active) && user.perms.fields.ag_act_refer === "on",
  };
});

export async function requireAgent(opts: { order?: boolean; refer?: boolean } = {}) {
  const ctx = await getAgentCtx();
  if (!ctx.agent || ctx.agent.portal_locked_at) redirect("/agent");
  if (opts.order && !ctx.canOrder) redirect("/agent");
  if (opts.refer && !ctx.canRefer) redirect("/agent");
  return ctx as AgentCtx & { agent: NonNullable<AgentCtx["agent"]> };
}
