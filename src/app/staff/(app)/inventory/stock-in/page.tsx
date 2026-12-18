import { getLocale, getTranslations } from "next-intl/server";
import { requirePerm } from "@/lib/auth";
import { readAs } from "@/lib/actions";
import { localName, nameWithWeight, todayManila } from "@/lib/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { InventoryTabs } from "../InventoryTabs";
import { StockForm } from "../StockForm";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("stockIn") };
}

export default async function StockInPage() {
  const user = await requirePerm("internal", "inventory", 2);
  const t = await getTranslations("inventory");
  const locale = await getLocale();
  const items = await readAs(user, async (tx) => ({
    products: await tx`select id, name, name_zh_hans, name_zh_hant, name_tl, sku, unit, pack_weight_g, storage from app.products where deleted_at is null order by name`,
    raws: await tx`select id, name, name_zh_hans, name_zh_hant, name_tl, code as sku, storage from app.raw_items where deleted_at is null and active order by kind, name`,
    materials: await tx`select id, name, name_zh_hans, name_zh_hant, name_tl, code as sku, unit from app.packaging_materials where deleted_at is null and active order by name`,
  }));
  return (
    <>
      <PageHeader title={t("tabStockIn")} />
      <InventoryTabs active="/staff/inventory/stock-in" />
      <StockForm mode="in" today={todayManila()} showCost={user.roleKey === "owner" && !user.viewAs}
        raws={items.raws.map((p) => ({ id: String(p.id), label: `${localName(p, locale)} (${p.sku})`, unit: "kg", storage: String(p.storage) }))}
        products={items.products.map((p) => ({ id: String(p.id), label: `${nameWithWeight(localName(p, locale), p.pack_weight_g as number | null)} (${p.sku})`, unit: String(p.unit), storage: String(p.storage) }))}
        materials={items.materials.map((p) => ({ id: String(p.id), label: `${localName(p, locale)} (${p.sku})`, unit: String(p.unit) }))}
        batches={[]} />
    </>
  );
}
