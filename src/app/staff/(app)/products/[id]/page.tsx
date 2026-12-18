import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { requirePerm } from "@/lib/auth";
import { readAs } from "@/lib/actions";
import { can, fieldOn } from "@/lib/perms";
import Link from "next/link";
import { bySizeThenSku, localName, nameWithWeight, packWeight } from "@/lib/format";
import { publicUrl } from "@/lib/storage";
import { PageHeader } from "@/components/ui/PageHeader";
import { AuditHistory } from "@/components/ui/AuditHistory";
import { ConfirmDelete } from "@/components/ui/ConfirmDelete";
import { ProductForm } from "../ProductForm";
import { RecipeEditor } from "./RecipeEditor";
import { ProductPhotos } from "./ProductPhotos";
import { ArchiveButton } from "./ArchiveButton";

export default async function ProductPage({ params }: PageProps<"/staff/products/[id]">) {
  const { id } = await params;
  const user = await requirePerm("internal", "products");
  const t = await getTranslations("products");
  const locale = await getLocale();
  const data = await readAs(user, async (tx) => {
    const [p] = await tx`select v.*, p.raw_item_id from app.v_products v join app.products p on p.id = v.id where v.id = ${id}`;
    if (!p) return null;
    const cats = await tx`select id, name from app.categories where deleted_at is null order by sort, name`;
    const recipe = await tx`select pp.id, pp.material_id, pp.qty_per_unit, pp.stage, m.name, m.name_zh_hans, m.name_zh_hant, m.name_tl, m.unit
      from app.product_packaging pp join app.packaging_materials m on m.id = pp.material_id
      where pp.product_id = ${id} and pp.deleted_at is null order by m.name`;
    const materials = await tx`select id, name, name_zh_hans, name_zh_hant, name_tl, unit from app.packaging_materials where deleted_at is null and active order by name`;
    const raws = await tx`select id, code, name, name_zh_hans, name_zh_hant, name_tl from app.raw_items where deleted_at is null and (active or id = ${p.raw_item_id as string | null}) order by name`;
    const [s] = await tx`select app.setting_num('vat_rate', 0.12) as rate, app.setting_bool('prices_include_vat', true) as incl`;
    // the saved photos of this product, oldest first (the list keeps its order when another one is chosen)
    const photos = await tx`select id, path from app.product_photos where product_id = ${id} and deleted_at is null order by created_at, id`;
    // the other sizes of this product: the same name, capitals and extra spaces aside (as productNameKey)
    const sizes = await tx`select id, sku, pack_weight_g, archived_at from app.v_products
      where deleted_at is null and lower(regexp_replace(btrim(name), '[[:space:]]+', ' ', 'g')) = lower(regexp_replace(btrim(${String(p.name)}), '[[:space:]]+', ' ', 'g'))`;
    return { p, cats, recipe, materials, raws, photos, sizes: [...sizes].sort(bySizeThenSku), vat: { rate: Number(s.rate), included: s.incl !== false } };
  });
  if (!data) notFound();
  const { p } = data;
  const canEdit = can(user.perms, "products", 3);
  return (
    <>
      <PageHeader title={nameWithWeight(localName(p, locale), p.pack_weight_g as number | null)} subtitle={String(p.sku)} back="/staff/products" actions={canEdit && <>
        <ArchiveButton id={id} archived={Boolean(p.archived_at)} />
        {can(user.perms, "products", 4) && <ConfirmDelete table="products" id={id} name={String(p.name)} />}
      </>} />
      {data.sizes.length > 1 && (
        <nav className="mb-5" data-size-links={data.sizes.length}>
          <div className="text-sm font-semibold">{t("sizesTitle")}</div>
          <div className="mt-1 flex flex-wrap gap-2">
            {data.sizes.map((x) => {
              const on = String(x.id) === id;
              return (
                <Link key={String(x.id)} href={`/staff/products/${x.id}`} data-size-link={String(x.sku)} aria-current={on ? "page" : undefined}
                  className={`min-h-11 rounded-xl px-4 py-2 font-semibold ${on ? "bg-sunny text-white" : "bg-white ring-1 ring-brown/20 hover:ring-sunny/40"}`}>
                  {packWeight(x.pack_weight_g as number | null)?.replace(" ", "\u00A0") ?? String(x.sku)}
                  {x.archived_at ? <span className="ml-1 text-xs font-normal">({t("archived")})</span> : null}
                </Link>
              );
            })}
          </div>
          <p className="mt-1 text-xs text-brown/60">{t("sizesHelp")}</p>
        </nav>
      )}
      <h2 className="mb-1 text-xl font-bold">{t("photosTitle")}</h2>
      <p className="mb-3 text-sm text-brown/70">{t("photosHelp")}</p>
      <ProductPhotos productId={id} canEdit={canEdit}
        photos={data.photos.map((f) => ({ id: String(f.id), url: publicUrl(String(f.path)) ?? "", inUse: f.path === p.photo_path }))} />
      <div className="mt-6" />
      <ProductForm product={p} categories={data.cats.map((c) => ({ id: String(c.id), name: String(c.name) }))}
        rawItems={data.raws.map((r) => ({ id: String(r.id), name: `${localName(r, locale)} (${r.code})` }))}
        showPrice={fieldOn(user.perms, "price")} showCost={fieldOn(user.perms, "cost")} canEdit={canEdit} vat={data.vat}
        packingPhotoUrl={publicUrl(p.packing_photo_path as string)} />
      <h2 className="mb-3 mt-8 text-xl font-bold">{t("recipe")}</h2>
      {(["pack", "order"] as const).map((stage) => (
        <section key={stage} className="mb-5" data-recipe-stage={stage}>
          <h3 className="text-lg font-bold">{t(stage === "pack" ? "stagePack" : "stageOrder")}</h3>
          <p className="mb-2 text-sm text-brown/70">{t(stage === "pack" ? "stagePackHelp" : "stageOrderHelp")}</p>
          <RecipeEditor productId={id} canEdit={canEdit} stage={stage}
            lines={data.recipe.filter((r) => r.stage === stage).map((r) => ({ id: String(r.id), materialId: String(r.material_id), name: localName(r, locale), unit: String(r.unit), qty: Number(r.qty_per_unit) }))}
            // a material is in one part only (one line per product and material): the other part's materials are not offered here
            materials={data.materials.filter((m) => !data.recipe.some((r) => r.stage !== stage && r.material_id === m.id))
              .map((m) => ({ id: String(m.id), name: localName(m, locale), unit: String(m.unit) }))} />
        </section>
      ))}
      <AuditHistory user={user} table="products" id={id} />
    </>
  );
}
