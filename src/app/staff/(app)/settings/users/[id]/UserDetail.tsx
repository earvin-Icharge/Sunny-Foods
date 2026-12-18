"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Field, Input, Select } from "@/components/ui/Field";
import { useAction } from "@/components/ui/useAction";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { LEVELS } from "@/lib/perms";
import { newStaffPassword, resetOverrides, sendPasswordReset, setFieldOverride, setModuleOverride, setUserActive, updateUser } from "../actions";
import { startViewAs } from "../../master-control/actions";
import { send } from "@/lib/send";

export function UserProfileForm({ id, profile, roles, teams, canEdit }: {
  id: string; canEdit: boolean; profile: { full_name: string; phone: string; role_key: string; team_id: string };
  roles: { key: string; name: string }[]; teams: { id: string; name: string }[];
}) {
  const t = useTranslations("settings");
  const tc = useTranslations("common");
  const { submit, pending } = useAction();
  return (
    <form className="card grid gap-3 sm:grid-cols-2" onSubmit={submit((fd) => send(updateUser, id, fd), { undo: true })}>
      <fieldset disabled={!canEdit} className="contents">
        <Field label={t("name")}><Input name="full_name" defaultValue={profile.full_name} /></Field>
        <Field label={tc("phone")}><Input name="phone" defaultValue={profile.phone} /></Field>
        <Field label={t("role")}><Select name="role_key" defaultValue={profile.role_key}>{roles.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</Select></Field>
        <Field label={t("team")}><Select name="team_id" defaultValue={profile.team_id}><option value="">—</option>{teams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></Field>
      </fieldset>
      {canEdit && <div className="flex justify-end sm:col-span-2"><button className="btn-primary" disabled={pending}>{tc("save")}</button></div>}
    </form>
  );
}

export function UserButtons({ id, active, canViewAs, canNewPassword }: { id: string; active: boolean; canViewAs: boolean; canNewPassword: boolean }) {
  const t = useTranslations("settings");
  const { run, pending } = useAction();
  return (
    <>
      {canViewAs && <form action={startViewAs.bind(null, id)}><button className="btn-secondary btn-sm">👁 {t("viewAs")}</button></form>}
      <button className="btn-secondary btn-sm" disabled={pending} onClick={() => run(() => send(sendPasswordReset, id), { success: t("resetSent"), refresh: false })}>{t("sendReset")}</button>
      {canNewPassword && <NewStaffPasswordButton id={id} />}
      <ConfirmButton testId="deactivate" className={`btn-sm ${active ? "btn-secondary text-st-problem" : "btn-primary"}`} disabled={pending}
        skip={!active} message={t("deactivateConfirm")} onConfirm={() => run(() => send(setUserActive, id, !active))}>{active ? t("deactivate") : t("reactivate")}</ConfirmButton>
    </>
  );
}

/** Owner: a new temporary password for a staff login, shown once here (Earvin, 2026-12-18: warehouse logins with a
 *  made-up address get no reset email). Same as the agent page's button (t33). */
function NewStaffPasswordButton({ id }: { id: string }) {
  const t = useTranslations("settings");
  const { run, pending } = useAction();
  const [cred, setCred] = useState<{ email: string; password: string } | null>(null);
  if (cred) return (
    <div data-new-password className="w-full rounded-xl bg-cream p-3 text-sm">
      <b>{t("newTempPassword")}</b><br />{t("tempPasswordHelp")}
      <div className="mt-2 break-all font-mono text-lg">{cred.email}<br /><span data-temp-password>{cred.password}</span></div>
    </div>
  );
  return <ConfirmButton testId="new-password" className="btn-secondary btn-sm" disabled={pending} message={t("newTempPasswordConfirm")}
    onConfirm={() => run(() => send(newStaffPassword, id), { onDone: setCred, refresh: false })}>{t("newTempPassword")}</ConfirmButton>;
}

const AGENT_CHOICES: Record<string, string[]> = {
  ag_products: ["all", "categories"], ag_categories: [], ag_prices: ["hidden", "regular", "customer"], ag_stock: ["hidden", "badge", "exact"],
  ag_customer: ["name", "contact", "address", "balance"], ag_orders: ["status", "full"], ag_commission: ["amount", "breakdown"],
  ag_act_order: ["on", "off"], ag_act_refer: ["on", "off"], ag_act_voucher: ["on", "off"], ag_act_reports: ["on", "off"],
};

/** Per-person overrides: highlighted when different from the role; "Reset to role default". */
export function OverridesEditor({ userId, modules, fields, roleMod, roleFld, ovMod, ovFld, agentArea }: {
  userId: string; modules: string[]; fields: string[]; agentArea: boolean;
  roleMod: Record<string, { level: number; scope: string }>; roleFld: Record<string, string>;
  ovMod: Record<string, { level: number | null; scope: string | null }>; ovFld: Record<string, string>;
}) {
  const t = useTranslations("masterControl");
  const ts = useTranslations("settings");
  const { run, pending } = useAction();
  const count = Object.keys(ovMod).length + Object.keys(ovFld).length;
  return (
    <div className="grid gap-4" data-overrides-editor>
      <div className="card table-wrap p-0">
        <table className="table">
          <thead><tr><th>{t("module")}</th><th>{ts("roleDefault")}</th><th>{ts("thisPerson")}</th><th></th></tr></thead>
          <tbody>{modules.map((m) => {
            const base = roleMod[m] ?? { level: 0, scope: "own" };
            const ov = ovMod[m];
            return (
              <tr key={m} className={ov ? "bg-gold/15" : ""}>
                <td className="font-semibold">{t(`module_${m}`)}</td>
                <td className="text-brown/70">{t(`level_${LEVELS[base.level]}`)}{base.level > 0 ? ` · ${t(`scope_${base.scope}`)}` : ""}</td>
                <td>
                  <div className="flex flex-wrap gap-1">
                    <select className="min-h-10 rounded-lg border border-brown/20 px-2 text-sm" disabled={pending} value={ov?.level ?? ""}
                      onChange={(e) => run(() => send(setModuleOverride, userId, m, e.target.value === "" ? null : Number(e.target.value), ov?.scope ?? (e.target.value === "" ? null : base.scope)))}>
                      <option value="">{ts("useRole")}</option>
                      {LEVELS.map((l, i) => <option key={l} value={i}>{t(`level_${l}`)}</option>)}
                    </select>
                    {ov && <select className="min-h-10 rounded-lg border border-brown/20 px-2 text-sm" disabled={pending} value={ov.scope ?? ""}
                      onChange={(e) => run(() => send(setModuleOverride, userId, m, ov.level, e.target.value || null))}>
                      <option value="">{ts("useRole")}</option>
                      {["own", "team", "all"].map((s) => <option key={s} value={s}>{t(`scope_${s}`)}</option>)}
                    </select>}
                  </div>
                </td>
                <td>{ov && <button className="btn-ghost btn-sm" disabled={pending} onClick={() => run(() => send(setModuleOverride, userId, m, null, null))}>↺</button>}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      {fields.length > 0 && (
        <div className="card table-wrap p-0">
          <table className="table">
            <thead><tr><th>{t("field")}</th><th>{ts("roleDefault")}</th><th>{ts("thisPerson")}</th><th></th></tr></thead>
            <tbody>{fields.filter((f) => f !== "ag_categories").map((f) => {
              const base = roleFld[f] ?? (agentArea ? (AGENT_CHOICES[f]?.[0] ?? "off") : "off");
              const ov = ovFld[f];
              const choices = agentArea ? AGENT_CHOICES[f] : ["on", "off"];
              // on/off switches (ag_act_*) use the plain On / Off words
              const label = (v: string) => (agentArea && !f.startsWith("ag_act_") ? t(`choice_${f}_${v}`) : t(v));
              return (
                <tr key={f} className={ov !== undefined ? "bg-gold/15" : ""}>
                  <td className="font-semibold">{t(`field_${f}`)}</td>
                  <td className="text-brown/70">{label(base)}</td>
                  <td>
                    <select className="min-h-10 rounded-lg border border-brown/20 px-2 text-sm" disabled={pending} value={ov ?? ""}
                      onChange={(e) => run(() => send(setFieldOverride, userId, f, e.target.value || null))}>
                      <option value="">{ts("useRole")}</option>
                      {choices.map((c) => <option key={c} value={c}>{label(c)}</option>)}
                    </select>
                  </td>
                  <td>{ov !== undefined && <button className="btn-ghost btn-sm" disabled={pending} onClick={() => run(() => send(setFieldOverride, userId, f, null))}>↺</button>}</td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      )}
      {count > 0 && <div><button className="btn-secondary" disabled={pending} onClick={() => run(() => send(resetOverrides, userId))}>{ts("resetToRole", { n: count })}</button></div>}
    </div>
  );
}
