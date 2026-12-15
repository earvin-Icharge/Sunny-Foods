import "server-only";
import type { Tx } from "@/lib/db";
import type { Opt } from "./kinds";

/** Employees for a "choose employee" box: everyone not removed; resigned people last. */
export async function employeeOptions(tx: Tx): Promise<Opt[]> {
  const rows = await tx`select id, full_name, position, status from app.hr_employees where deleted_at is null order by (status = 'resigned'), full_name`;
  return rows.map((r) => ({ id: String(r.id), name: r.position ? `${r.full_name} (${r.position})` : String(r.full_name) }));
}

/** Staff logins that can be linked to an employee: not yet linked to someone else. */
export async function profileOptions(tx: Tx, employeeId: string | null): Promise<Opt[]> {
  const rows = await tx`select p.id, p.full_name, p.email from app.profiles p join app.roles r on r.key = p.role_key
    where r.area = 'internal' and p.deleted_at is null and p.anonymized_at is null
      and not exists (select 1 from app.hr_employees e where e.profile_id = p.id and e.deleted_at is null and e.id is distinct from ${employeeId})
    order by p.full_name`;
  // short text only: a long line is cut off in a phone dropdown (lesson OH-010). The email shows only when two logins share a name.
  const seen = new Map<string, number>();
  for (const r of rows) seen.set(String(r.full_name ?? ""), (seen.get(String(r.full_name ?? "")) ?? 0) + 1);
  return rows.map((r) => ({ id: String(r.id), name: !r.full_name ? String(r.email) : (seen.get(String(r.full_name)) ?? 0) > 1 ? `${r.full_name} · ${String(r.email ?? "").split("@")[0]}` : String(r.full_name) }));
}
