import Link from "next/link";
import Image from "next/image";
import { getLocale, getTranslations } from "next-intl/server";
import { requirePerm } from "@/lib/auth";
import { readAs } from "@/lib/actions";
import { can, fieldOn } from "@/lib/perms";
import { bySizeThenSku, localName, packWeight, peso, productNameKey, qty } from "@/lib/format";
import { publicUrl } from "@/lib/storage";
import { PageHeader, Empty } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("products") };
}

export default async function ProductsPage({ searchParams }: PageProps<"/staff/products">) {
  const user = await requirePerm("internal", "products");
  const t = await getTranslations("products");
  const locale = await getLocale();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  const showArchived = sp.archived === "1";
  const rows = await readAs(user, (tx) => tx`
    select * from app.v_products
    where deleted_at is null and (${showArchived} or archived_at is null)
      and (${q} = '' or name ilike ${"%" + q + "%"} or sku ilike ${"%" + q + "%"})
    order by category_name nulls last, name`);
  const byName = new Map<string, typeof rows>();
  for (const r of rows) {
    const k = productNameKey(String(r.name));
    const g = byName.get(k);
    if (g) g.push(r); else byName.set(k, [r] as unknown as typeof rows);
  }
  const groups = [...byName.values()].map((g) => [...g].sort(bySizeThenSku));
  /** Weight, price, stock and VAT of one size. */
  function Facts({ p }: { p: (typeof rows)[number] }) {
    const weight = packWeight(p.pack_weight_g as number | null);
    return <>
      {fieldOn(user.perms, "price") && <span className="font-semibold">{peso(p.default_price as number)}</span>}
      {weight && <span data-pack-weight={weight} className="rounded bg-cream px-2 font-semibold">{weight}</span>}
      {fieldOn(user.perms, "stock_qty") ? <span>{t("stock")}: {qty(p.stock_qty as number)}</span> : <StatusBadge kind="stock" status={String(p.stock_badge)} />}
      {p.vat_type === "exempt" ? <span className="rounded bg-gold/20 px-2 text-xs">{t("noVatShort")}</span> : <span className="rounded bg-brown/10 px-2 text-xs">{t("vatShort")}</span>}
      {p.archived_at ? <span className="rounded bg-brown/10 px-2 text-xs">{t("archived")}</span> : null}
    </>;
  }
  return (
    <>
      <PageHeader title={t("title")} actions={<>
        <Link className="btn-secondary" href="/staff/products/categories">{t("categories")}</Link>
        <Link className="btn-secondary" href="/staff/products/materials">{t("materials")}</Link>
        <Link className="btn-secondary" href="/staff/products/raw">{t("rawItems")}</Link>
        {can(user.perms, "products", 2) && <Link className="btn-primary" href="/staff/products/new">+ {t("add")}</Link>}
      </>} />
      <form className="mb-4 flex gap-2">
        <input className="input" name="q" defaultValue={q} placeholder={t("search")} />
        <label className="flex items-center gap-2 whitespace-nowrap text-sm"><input type="checkbox" name="archived" value="1" defaultChecked={showArchived} /> {t("showArchived")}</label>
        <button className="btn-secondary">{t("searchButton")}</button>
      </form>
      {rows.length === 0 ? <Empty>{t("none")}</Empty> : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {groups.map((sizes) => {
            const p = sizes[0];
            const photo = publicUrl(p.photo_path as string | null);
            const pic = (
              <div className="relative h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-cream">
                {photo ? <Image src={photo} alt="" fill sizes="80px" className="object-cover" /> : <span className="flex h-full items-center justify-center text-3xl">🥩</span>}
              </div>
            );
            // one size: the card itself opens the product, as before
            if (sizes.length === 1) return (
              <Link key={String(p.id)} href={`/staff/products/${p.id}`} data-product-row={String(p.sku)} className="card flex gap-3 hover:ring-sunny/40">
                {pic}
                <div className="min-w-0 flex-1">
                  <div className="font-bold">{localName(p, locale)}</div>
                  <div className="text-xs text-brown/60">{String(p.sku)} · {localName(p, locale, "category_name")}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-sm"><Facts p={p} /></div>
                </div>
              </Link>
            );
            // several sizes (Earvin, 2026-12-18): one card, one line per size; a line opens that size
            return (
              <div key={String(p.id)} data-product-group={sizes.map((x) => String(x.sku)).join(" ")} className="card flex flex-col gap-3">
                <div className="flex gap-3">
                  {pic}
                  <div className="min-w-0 flex-1">
                    <div className="font-bold">{localName(p, locale)}</div>
                    <div className="text-xs text-brown/60">{localName(p, locale, "category_name")}</div>
                    <span className="mt-1 inline-block rounded-full bg-sunny/10 px-2 py-0.5 text-xs font-bold text-sunny">{t("sizesCount", { count: sizes.length })}</span>
                  </div>
                </div>
                <div className="grid gap-2">
                  {sizes.map((x) => (
                    <Link key={String(x.id)} href={`/staff/products/${x.id}`} data-product-row={String(x.sku)}
                      className="flex flex-wrap items-center gap-2 rounded-xl px-3 py-2 text-sm ring-1 ring-brown/15 hover:ring-sunny/40">
                      <Facts p={x} />
                      <span className="text-xs text-brown/60">{String(x.sku)}</span>
                      <span className="ml-auto text-brown/40" aria-hidden>›</span>
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
