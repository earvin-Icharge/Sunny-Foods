import { getLocale, getTranslations } from "next-intl/server";
import type { SessionUser } from "@/lib/auth";
import { asUser } from "@/lib/db";
import { can } from "@/lib/perms";
import { dateTime } from "@/lib/format";
import { auditText } from "@/lib/audit-text";

/** History per record (Spec 8.6): who, when, old value -> new value. Boss/trash viewers only. */
export async function AuditHistory({ user, table, id }: { user: SessionUser; table: string; id: string }) {
  if (!can(user.perms, "trash") && !can(user.perms, "settings", 5)) return null;
  const t = await getTranslations("common");
  const at = await auditText(80);
  const locale = await getLocale();
  const rows = await asUser(user, (tx) => tx`
    select a.id, a.at, a.action, a.changed_fields, a.old_data, a.new_data, p.full_name as who
    from app.audit_log a left join app.profiles p on p.id = a.user_id
    where a.table_name = ${table} and a.record_id = ${id} order by a.at desc limit 50`);
  if (!rows.length) return null;
  const hide = new Set(["updated_at", "created_at", "created_by", "id"]);
  return (
    <details className="card mt-6">
      <summary className="cursor-pointer font-bold">{t("history")} ({rows.length})</summary>
      <ul className="mt-3 grid gap-3 text-sm">
        {rows.map((r) => {
          const fields = ((r.changed_fields as string[] | null) ?? []).filter((f) => !hide.has(f));
          const o = (r.old_data ?? {}) as Record<string, unknown>;
          const n = (r.new_data ?? {}) as Record<string, unknown>;
          return (
            <li key={String(r.id)} className="border-b border-brown/5 pb-2">
              <div><b>{r.who ? String(r.who) : at.system}</b> · {t(`audit.${r.action}`)} · <span className="text-brown/60">{dateTime(r.at as string, locale)}</span></div>
              {fields.length > 0 && (
                <ul className="mt-1 text-brown/70">
                  {fields.map((f) => <li key={f} data-field={f}>{at.label(f)}: {at.value(o[f], f)} → {at.value(n[f], f)}</li>)}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </details>
  );
}

