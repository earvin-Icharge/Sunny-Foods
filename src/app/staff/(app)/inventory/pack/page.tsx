import { getLocale, getTranslations } from "next-intl/server";
import { locationLabels } from "@/lib/location-label";
import { requirePerm } from "@/lib/auth";
import { readAs } from "@/lib/actions";
import { can, fieldOn } from "@/lib/perms";
import { date, dateTime, localName, nameWithWeight, qty, todayManila } from "@/lib/format";
import { PageHeader, Empty } from "@/components/ui/PageHeader";
import { InventoryTabs } from "../InventoryTabs";
import { PackForm } from "./PackForm";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("packMeat") };
}

// Pack meat (0.13.0): raw kg -> packs, with the packaging taken from stock in the same save (app.pack_meat).
export default async function PackMeatPage() {
  const user = await requirePerm("internal", "inventory");
  const t = await getTranslations("inventory");
  const loc = await locationLabels();
  const locale = await getLocale();
  const showQty = fieldOn(user.perms, "stock_qty");
  const canPack = can(user.perms, "inventory", 2);
  const data = await readAs(user, async (tx) => {
    const batches = await tx`select s.batch_id, s.raw_item_id, s.batch_no, s.location, s.expiry_date, s.qty, r.code, r.name, r.name_zh_hans, r.name_zh_hant, r.name_tl
      from app.v_batch_stock s join app.raw_items r on r.id = s.raw_item_id
      where s.item_type = 'raw' and s.qty > 0 and r.deleted_at is null order by r.name, s.expiry_date nulls last, s.batch_no`;
    const products = await tx`select p.id, p.sku, p.raw_item_id, p.name, p.name_zh_hans, p.name_zh_hant, p.name_tl, p.pack_weight_g, p.storage
      from app.products p where p.deleted_at is null and p.active and p.raw_item_id is not null order by p.name, p.pack_weight_g`;
    const lines = await tx`select pp.product_id, pp.material_id, pp.qty_per_unit, m.code, m.name, m.name_zh_hans, m.name_zh_hant, m.name_tl, m.unit,
        case when ${showQty} then app.material_stock(m.id) end as stock
      from app.product_packaging pp join app.packaging_materials m on m.id = pp.material_id
      where pp.stage = 'pack' and pp.deleted_at is null and pp.product_id in (select id from app.products where raw_item_id is not null and deleted_at is null)
      order by m.name`;
    const runs = await tx`select k.id, k.run_no, k.created_at, k.packs, k.pack_weight_g, k.packed_kg, k.waste_kg, k.back_kg, k.expiry_date, k.location,
        p.name, p.name_zh_hans, p.name_zh_hant, p.name_tl, rb.batch_no as raw_batch_no, nb.batch_no, pr.full_name as who,
        (select jsonb_agg(jsonb_build_object('name', m.name, 'name_zh_hans', m.name_zh_hans, 'name_zh_hant', m.name_zh_hant, 'name_tl', m.name_tl,
            'unit', m.unit, 'qty', -sm.qty) order by m.name) from app.stock_movements sm
          join app.packaging_materials m on m.id = sm.material_id where sm.pack_run_id = k.id) as packaging
      from app.pack_runs k join app.products p on p.id = k.product_id join app.batches rb on rb.id = k.raw_batch_id
      join app.batches nb on nb.id = k.batch_id left join app.profiles pr on pr.id = k.created_by
      where k.deleted_at is null order by k.created_at desc limit 30`;
    return { batches, products, lines, runs };
  });
  return (
    <>
      <PageHeader title={t("tabPack")} subtitle={t("packHelp")} />
      <InventoryTabs active="/staff/inventory/pack" />
      {canPack && (data.batches.length === 0 ? <Empty>{t("noRawBatches")}</Empty> : (
        <PackForm today={todayManila()} showQty={showQty}
          batches={data.batches.map((b) => ({
            id: String(b.batch_id), rawId: String(b.raw_item_id), kg: Number(b.qty), location: String(b.location),
            label: `${localName(b, locale)} · ${b.batch_no} · ${loc(b.location)}${b.expiry_date ? ` · ${t("exp")} ${date(b.expiry_date as string, locale)}` : ""}${showQty ? ` · ${t("kgLeft", { kg: qty(b.qty as number) })}` : ""}`,
          }))}
          products={data.products.map((p) => ({
            id: String(p.id), rawId: String(p.raw_item_id), weightG: p.pack_weight_g === null ? null : Number(p.pack_weight_g), storage: String(p.storage),
            label: `${nameWithWeight(localName(p, locale), p.pack_weight_g as number | null)} (${p.sku})`,
            lines: data.lines.filter((l) => l.product_id === p.id).map((l) => ({
              materialId: String(l.material_id), code: String(l.code), name: localName(l, locale), unit: String(l.unit), per: Number(l.qty_per_unit),
              stock: l.stock === null ? null : Number(l.stock),
            })),
          }))} />
      ))}
      <h2 className="mb-2 mt-6 text-lg font-bold">{t("recentRuns")}</h2>
      {data.runs.length === 0 ? <Empty>{t("noRuns")}</Empty> : (
        <div className="card table-wrap" data-pack-runs>
          <table className="table">
            <thead><tr><th>{t("when")}</th><th>{t("item")}</th><th className="text-right">{t("packs")}</th><th className="text-right">{t("sumMeat")}</th>
              <th className="text-right">{t("sumWaste")}</th><th>{t("packagingUsed")}</th><th>{t("details")}</th></tr></thead>
            <tbody>
              {data.runs.map((k) => (
                <tr key={String(k.id)} data-pack-run={String(k.run_no)}>
                  <td className="whitespace-nowrap">{dateTime(k.created_at as string, locale)}<div className="text-xs text-brown/60">{String(k.run_no)}</div></td>
                  <td className="font-semibold">{nameWithWeight(localName(k, locale), k.pack_weight_g as number | null)}<div className="text-xs font-normal text-brown/60">{String(k.batch_no)} · {t("exp")} {date(k.expiry_date as string, locale)}</div></td>
                  <td className="text-right font-bold">{qty(k.packs as number)}</td>
                  <td className="text-right">{qty(k.packed_kg as number)}</td>
                  <td className="text-right">{qty(k.waste_kg as number)}</td>
                  <td className="text-sm" data-pack-run-packaging>{((k.packaging ?? []) as Record<string, unknown>[])
                    .map((m) => `${localName(m, locale)} × ${qty(m.qty as number)} ${String(m.unit ?? "")}`.trim()).join(", ") || "—"}</td>
                  <td className="text-sm text-brown/70">{t("rawShort")}: {String(k.raw_batch_no)} · {t("backToRaw")}: {t("kgPacked", { kg: qty(k.back_kg as number) })}{k.who ? ` — ${k.who}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
