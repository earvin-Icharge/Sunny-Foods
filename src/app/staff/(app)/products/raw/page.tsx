import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requirePerm } from "@/lib/auth";
import { readAs } from "@/lib/actions";
import { can, fieldOn } from "@/lib/perms";
import { localName, qty } from "@/lib/format";
import { PageHeader, Empty } from "@/components/ui/PageHeader";
import { ConfirmDelete } from "@/components/ui/ConfirmDelete";
import { RawForm } from "./RawForm";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("rawItems") };
}

// Raw meat and sauce (0.13.0): stocked in kg, cut into packs in Pack meat. Each product says which one it is cut from.
export default async function RawItemsPage() {
  const user = await requirePerm("internal", "products");
  const t = await getTranslations("products");
  const ti = await getTranslations("inventory");
  const locale = await getLocale();
  const showQty = fieldOn(user.perms, "stock_qty");
  const rows = await readAs(user, (tx) => tx`
    select r.id, r.code, r.name, r.name_zh_hans, r.name_zh_hant, r.name_tl, r.kind, r.storage, r.low_stock_level, r.active,
      app.raw_stock(r.id) as stock,
      (select count(*) from app.products p where p.raw_item_id = r.id and p.deleted_at is null) as products
    from app.raw_items r where r.deleted_at is null order by r.kind, r.name`);
  const canEdit = can(user.perms, "products", 3);
  return (
    <>
      <PageHeader title={t("rawItems")} back="/staff/products" actions={<Link className="btn-secondary" href="/staff/products/materials">{t("materials")}</Link>} />
      {can(user.perms, "products", 2) && (
        <details className="card mb-4" data-open-raw-form>
          <summary className="cursor-pointer font-bold">+ {t("addRaw")}</summary>
          <div className="mt-3"><RawForm raw={null} /></div>
        </details>
      )}
      {rows.length === 0 ? <Empty>{t("noRaw")}</Empty> : (
        <div className="grid gap-3">
          {rows.map((r) => {
            const stock = Number(r.stock);
            const low = Number(r.low_stock_level) > 0 && stock <= Number(r.low_stock_level);
            return (
              <details key={String(r.id)} className="card" data-raw-item={String(r.code)}>
                <summary className="flex cursor-pointer flex-wrap items-center gap-3">
                  <span className="flex h-12 w-12 items-center justify-center rounded-lg bg-cream text-2xl">{r.kind === "sauce" ? "🥣" : "🥩"}</span>
                  <span className="flex-1">
                    <b>{localName(r, locale)}</b> <span className="text-xs text-brown/60">{String(r.code)}</span>
                    <span className="block text-xs text-brown/60">{t(r.kind === "sauce" ? "kindSauce" : "kindMeat")} · {t(String(r.storage))} · {t("productCount", { n: Number(r.products) })}</span>
                    {!r.active && <span className="rounded bg-brown/10 px-2 text-xs">{t("inactive")}</span>}
                  </span>
                  <span className={low ? "font-bold text-st-problem" : ""}>
                    {showQty ? ti("kgPacked", { kg: qty(stock) }) : low ? t("lowStock") : t("inStock")}
                  </span>
                </summary>
                {canEdit && (
                  <div className="mt-4 border-t border-brown/10 pt-4">
                    <RawForm raw={{ ...r, id: String(r.id) }} />
                    {can(user.perms, "products", 4) && <div className="mt-3"><ConfirmDelete table="raw_items" id={String(r.id)} name={String(r.name)} /></div>}
                  </div>
                )}
              </details>
            );
          })}
        </div>
      )}
    </>
  );
}
