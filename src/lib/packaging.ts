import "server-only";
import type { Tx } from "@/lib/db";
import { dateTime, localName } from "@/lib/format";
import type { PkChange, PkLine, PkMaterial, PkSource } from "@/components/packaging/PackagingBlock";

type DbLine = Record<string, unknown>;
type DbChange = Record<string, unknown> | null;

/** Lines from the database (app.item_packaging) with the material name in the reader's language. */
export function pkLines(lines: unknown, locale: string): PkLine[] {
  return ((lines as DbLine[] | null) ?? []).map((l) => ({
    material_id: String(l.material_id), amount: Number(l.amount), per_packs: Number(l.per_packs),
    name: localName(l, locale), unit: String(l.unit ?? ""),
  }));
}

export function pkChange(c: DbChange, locale: string): PkChange {
  if (!c) return null;
  return {
    id: String(c.id), to_standard: Boolean(c.to_standard), note: (c.note as string | null) ?? null, lines: pkLines(c.lines, locale),
    requestedBy: (c.requested_by as string | null) ?? null, decidedBy: (c.decided_by as string | null) ?? null,
    when: dateTime((c.decided_at ?? c.created_at) as string, locale),
  };
}

export type ItemPackaging = {
  source: PkSource; note: string | null; lines: PkLine[]; change: PkChange; pendingOrder: PkChange; pendingUsual: PkChange;
};

/** The packaging of each product for a customer (and one order): app.item_packaging, which checks who may read it. */
export async function readPackaging(tx: Tx, locale: string, customerId: string, productIds: string[], orderId: string | null) {
  const out: Record<string, ItemPackaging> = {};
  for (const id of [...new Set(productIds)]) {
    const [r] = await tx`select app.item_packaging(${customerId}::uuid, ${id}::uuid, ${orderId}::uuid) as p`;
    const p = r.p as Record<string, unknown>;
    out[id] = {
      source: p.source as PkSource, note: (p.note as string | null) ?? null, lines: pkLines(p.lines, locale),
      change: pkChange(p.change as DbChange, locale), pendingOrder: pkChange(p.pending_order as DbChange, locale),
      pendingUsual: pkChange(p.pending_usual as DbChange, locale),
    };
  }
  return out;
}

/** Packaging materials to choose from (active ones), in the reader's language. */
export async function packagingMaterials(tx: Tx, locale: string): Promise<PkMaterial[]> {
  const rows = await tx`select id, code, name, name_zh_hans, name_zh_hant, name_tl, unit from app.packaging_materials
    where deleted_at is null and active order by name`;
  return rows.map((m) => ({ id: String(m.id), name: localName(m, locale), unit: String(m.unit ?? "") }));
}
