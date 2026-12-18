"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { api, cachedGet, postJson } from "@/lib/portal-client";
import { nameWithWeight, packWeight, peso, qty as qtyText } from "@/lib/format";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useToast } from "@/components/ui/Toast";
import { OfflineNote, ProductPhoto, packLabel, useName, type CatalogItem } from "./shared";

/**
 * Product catalog (Spec 7.10): photo, name, pack size, the customer's own price,
 * stock badge only (never quantities). Search + category filter. Add to cart.
 * mode "public" = not logged in (no prices); "agent" = agent ordering for a customer.
 * Agent mode (Earvin, 2026-12-15): also the live available quantity and the regular price,
 * when Master Control allows them (Stock "Exact quantity", Prices not "Hidden"); the stock
 * is read again every 30 seconds and whenever the page comes back into view.
 * Agent mode with no customer (Earvin, 2026-12-16: "Agent needs to see product and stocks"): the agent's
 * Products page, to tell customers what is available; looking only, ordering goes through New order.
 * Sizes (Earvin, 2026-12-18: "duplicate product but different weight only should be combined"): products with the
 * same name (capitals and extra spaces aside) share one card; the window offers each size, the smallest chosen first.
 * Each size stays its own product (price, stock, code, cart line); only the shop card is shared.
 */
const LIVE_MS = 30_000;
const BADGE_RANK: Record<string, number> = { available: 2, limited: 1, out: 0 };
/** The name that decides which products are one product in several sizes. */
const groupKey = (p: CatalogItem) => p.name.trim().replace(/\s+/g, " ").toLowerCase();
/** Sizes from small to large; a product without a weight last, then by price. */
function bySize(a: CatalogItem, b: CatalogItem) {
  const wa = a.pack_weight_g === null ? Infinity : Number(a.pack_weight_g), wb = b.pack_weight_g === null ? Infinity : Number(b.pack_weight_g);
  return wa - wb || Number(a.price ?? 0) - Number(b.price ?? 0) || a.sku.localeCompare(b.sku);
}
/** "500 g / 1 kg": each number joined to its unit by a no-break space. */
const sizesText = (sizes: CatalogItem[]) => sizes.map((s) => (packWeight(s.pack_weight_g) ?? "—").replace(" ", "\u00A0")).join(" / ");
export function CatalogView({ mode, customerId, cartHref, loginHref, orderHref }: {
  mode: "portal" | "agent" | "public"; customerId?: string; cartHref: string; loginHref?: string; orderHref?: string;
}) {
  const t = useTranslations("portal");
  const name = useName();
  const toast = useToast();
  const [items, setItems] = useState<CatalogItem[] | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("");
  const [open, setOpen] = useState<CatalogItem | null>(null);
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const qs = customerId ? `?customer_id=${customerId}` : "";
  const browseOnly = mode === "agent" && !customerId;   // the agent's Products page: no cart

  const loadCart = useCallback(async () => {
    if (mode === "public" || browseOnly) return;
    const r = await api<{ items: { product_id: string; qty: number }[] }>(`/api/portal/cart${qs}`);
    if (r.ok) setCart(Object.fromEntries(r.data.items.map((i) => [i.product_id, i.qty])));
  }, [mode, qs, browseOnly]);

  useEffect(() => {
    let live = true;
    const path = mode === "public" ? "/api/portal/browse" : `/api/portal/catalog${qs}`;
    async function load(first: boolean) {
      const r = await cachedGet<{ items: CatalogItem[]; customer_status: string | null }>(path, `catalog:${mode}:${customerId ?? ""}`);
      if (!live) return;
      if (r.ok) { setItems(r.data.items); setStatus(r.data.customer_status); setOffline(Boolean(r.offline)); }
      else if (first) { setItems([]); if (r.status === 0) setOffline(true); }
      else if (r.status === 0) setOffline(true);   // a later read failed: keep the list, say it may be old
      if (first) await loadCart();
    }
    load(true);
    if (mode !== "agent") return () => { live = false; };
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") load(false); }, LIVE_MS);
    const onShow = () => { if (document.visibilityState === "visible") load(false); };
    document.addEventListener("visibilitychange", onShow);
    return () => { live = false; window.clearInterval(timer); document.removeEventListener("visibilitychange", onShow); };
  }, [mode, qs, customerId, loadCart]);

  // the open product follows the newest stock reading
  const openNow = open ? (items ?? []).find((i) => i.id === open.id) ?? open : null;

  const categories = useMemo(() => {
    const m = new Map<string, CatalogItem>();
    for (const i of items ?? []) if (i.category_id && !m.has(i.category_id)) m.set(i.category_id, i);
    return [...m.values()].sort((a, b) => (a.category_sort ?? 0) - (b.category_sort ?? 0));
  }, [items]);

  // one card per product name, in the order the list came (the first size decides the place)
  const groups = useMemo(() => {
    const m = new Map<string, CatalogItem[]>();
    for (const i of items ?? []) { const k = groupKey(i); const g = m.get(k); if (g) g.push(i); else m.set(k, [i]); }
    return [...m.values()].map((g) => g.sort(bySize));
  }, [items]);
  const matches = (i: CatalogItem) => (!cat || i.category_id === cat)
    && (!q || `${i.name} ${i.name_zh_hans ?? ""} ${i.name_zh_hant ?? ""} ${i.name_tl ?? ""} ${i.sku}`.toLowerCase().includes(q.toLowerCase()));
  const shown = groups.filter((g) => g.some(matches));
  const sizesOf = (p: CatalogItem) => groups.find((g) => g.some((i) => i.id === p.id)) ?? [p];
  const openSizes = openNow ? sizesOf(openNow) : [];
  const cartCount = Object.values(cart).reduce((a, b) => a + b, 0);
  const canBuy = mode !== "public" && !browseOnly && status === "approved" && !offline;

  async function add(p: CatalogItem, n: number) {
    setBusy(true);
    const r = await postJson(`/api/portal/cart`, { customer_id: customerId, product_id: p.id, qty: n, mode: "add" });
    setBusy(false);
    if (!r.ok) return toast.show(r.error, "error");
    toast.show(t("addedToCart", { name: nameWithWeight(name(p), p.pack_weight_g) }));
    setOpen(null);
    loadCart();
  }

  return (
    <div data-browse-only={browseOnly ? "1" : undefined}>
      {offline && <OfflineNote />}
      {mode === "portal" && status === "pending" && <div className="mb-4 rounded-xl bg-gold/20 p-4 font-semibold">⏳ {t("pendingBanner")}</div>}
      {mode === "public" && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-cream p-4">
          <span className="font-semibold">{t("publicBanner")}</span>
          {loginHref && <Link href={loginHref} className="btn-primary btn-sm">{t("loginToOrder")}</Link>}
        </div>
      )}
      <div className="sticky top-20 z-20 -mx-4 bg-cream-light/95 px-4 pb-3 pt-1 backdrop-blur md:static md:mx-0 md:px-0">
        <input className="input" type="search" placeholder={t("searchProducts")} value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
          <button onClick={() => setCat("")} className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${!cat ? "bg-sunny text-white" : "bg-white ring-1 ring-brown/10"}`}>{t("allProducts")}</button>
          {categories.map((c) => (
            <button key={c.category_id} onClick={() => setCat(c.category_id!)}
              className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${cat === c.category_id ? "bg-sunny text-white" : "bg-white ring-1 ring-brown/10"}`}>
              {name(c, "category")}
            </button>
          ))}
        </div>
      </div>
      {items === null ? <p className="py-10 text-center text-brown/60">{t("loading")}</p> : shown.length === 0 ? (
        <p className="card py-10 text-center text-brown/60">{t("noProducts")}</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {shown.map((sizes) => {
            const p = sizes[0];
            const many = sizes.length > 1;
            const inCart = sizes.reduce((a, s) => a + (cart[s.id] ?? 0), 0);
            const prices = sizes.map((s) => s.price).filter((x): x is number => x !== null && x !== undefined).map(Number);
            const low = prices.length ? Math.min(...prices) : null;
            const badges = sizes.map((s) => s.stock_badge).filter((b): b is string => Boolean(b));
            const badge = badges.length ? badges.reduce((a, b) => ((BADGE_RANK[b] ?? 0) > (BADGE_RANK[a] ?? 0) ? b : a)) : null;
            return (
              <button key={p.id} data-product-tile={p.sku} data-product-sizes={many ? sizes.map((s) => s.sku).join(" ") : undefined}
                onClick={() => { setOpen(p); setQty(1); }} className="card flex flex-col overflow-hidden !p-0 text-left hover:ring-sunny/40">
                <div className="relative aspect-square w-full">
                  <ProductPhoto url={p.photo_url} />
                  {many && <span className="absolute left-2 top-2 rounded-full bg-white/90 px-2 py-0.5 text-xs font-bold text-brown ring-1 ring-brown/10">{t("sizesCount", { count: sizes.length })}</span>}
                  {inCart ? <span className="absolute right-2 top-2 rounded-full bg-sunny px-2 py-0.5 text-xs font-bold text-white">{inCart}</span> : null}
                </div>
                <div className="flex flex-1 flex-col gap-1 p-3">
                  <span className="font-bold leading-tight">{name(p)}</span>
                  <span className="text-xs text-brown/60" data-tile-sizes={many ? sizes.length : undefined}>
                    {many ? `${t(`unit_${p.unit}`)} · ${sizesText(sizes)}` : packLabel(p, t)}
                  </span>
                  {mode === "agent" && sizes.map((s) => <AgentFacts key={s.id} p={s} size={many ? packWeight(s.pack_weight_g) : null} />)}
                  <div className="mt-auto flex flex-wrap items-center justify-between gap-1 pt-1">
                    <span className="font-bold text-sunny">{!browseOnly && low !== null ? (many && prices.some((x) => x !== low) ? t("fromPrice", { price: peso(low) }) : peso(low)) : ""}</span>
                    {badge && <StatusBadge kind="stock" status={badge} />}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {cartCount > 0 && (
        <Link href={cartHref} className="btn-primary fixed inset-x-4 bottom-20 z-30 shadow-lg md:static md:mt-6 md:w-auto">
          🛒 {t("viewCart", { count: cartCount })}
        </Link>
      )}

      {openNow && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center" onClick={() => setOpen(null)}>
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl" onClick={(e) => e.stopPropagation()}>
            <div className="aspect-video w-full overflow-hidden rounded-2xl"><ProductPhoto url={openNow.photo_url} /></div>
            <h2 className="mt-3 text-2xl font-bold">{name(openNow)}</h2>
            <p className="text-sm text-brown/60">{name(openNow, "category")} · {packLabel(openNow, t)} · {t(`storage_${openNow.storage}`)}</p>
            {openSizes.length > 1 && (
              <div className="mt-3" data-size-choices={openSizes.length}>
                <div className="text-sm font-semibold">{t("chooseSize")}</div>
                <div className="mt-1 flex flex-wrap gap-2">
                  {openSizes.map((s) => {
                    const on = s.id === openNow.id;
                    return (
                      <button key={s.id} type="button" data-size-choice={s.sku} aria-pressed={on} onClick={() => setOpen(s)}
                        className={`min-h-12 rounded-xl px-4 py-2 text-left font-semibold ${on ? "bg-sunny text-white" : "bg-white ring-1 ring-brown/20"}`}>
                        <span className="block whitespace-nowrap">{packWeight(s.pack_weight_g)?.replace(" ", "\u00A0") ?? packLabel(s, t)}</span>
                        {!browseOnly && s.price !== null && s.price !== undefined && <span className={`block text-sm ${on ? "text-white" : "text-sunny"}`}>{peso(s.price)}</span>}
                        {s.stock_badge === "out" && <span className={`block text-xs ${on ? "text-white" : "text-st-problem"}`}>{t("outOfStock")}</span>}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {name(openNow, "description") && <p className="mt-2 text-brown/80">{name(openNow, "description")}</p>}
            <div className="mt-3 flex items-center gap-3">
              {!browseOnly && openNow.price !== null && openNow.price !== undefined && <span className="text-2xl font-bold text-sunny">{peso(openNow.price)}</span>}
              {!browseOnly && openNow.regular_price && openNow.price !== null && openNow.price < openNow.regular_price && <s className="text-brown/50">{peso(openNow.regular_price)}</s>}
              {openNow.stock_badge && <StatusBadge kind="stock" status={openNow.stock_badge} />}
            </div>
            {mode === "agent" && <AgentFacts p={openNow} big />}
            {canBuy && openNow.price !== null ? (
              <div className="mt-5 flex items-center gap-3">
                <QtyStepper value={qty} onChange={setQty} />
                <button className="btn-primary flex-1" data-add-to-cart disabled={busy || openNow.stock_badge === "out"} onClick={() => add(openNow, qty)}>
                  {openNow.stock_badge === "out" ? t("outOfStock") : t("addToCart")}
                </button>
              </div>
            ) : browseOnly ? (
              <div className="mt-5 grid gap-2 rounded-xl bg-cream p-3 text-sm" data-order-hint>
                <span>{t("agentOrderHint")}</span>
                {orderHref && <Link href={orderHref} className="btn-primary btn-sm justify-self-start">{t("agentOrderButton")}</Link>}
              </div>
            ) : (
              <p className="mt-5 rounded-xl bg-cream p-3 text-sm">{mode === "public" ? t("loginToSeePrices") : status === "pending" ? t("pendingBanner") : offline ? t("offlineNote") : t("notOrderable")}</p>
            )}
            <button className="btn-ghost mt-2 w-full" onClick={() => setOpen(null)}>{t("close")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

export function QtyStepper({ value, onChange, min = 1 }: { value: number; onChange: (n: number) => void; min?: number }) {
  return (
    <div className="flex items-center rounded-xl ring-1 ring-brown/20">
      <button type="button" className="h-12 w-12 text-2xl font-bold" onClick={() => onChange(Math.max(min, value - 1))} aria-label="−">−</button>
      <input className="h-12 w-14 border-x border-brown/10 text-center text-lg font-bold" inputMode="decimal" value={value}
        onChange={(e) => { const n = Number(e.target.value); if (Number.isFinite(n) && n >= 0) onChange(n); }} />
      <button type="button" className="h-12 w-12 text-2xl font-bold" onClick={() => onChange(value + 1)} aria-label="+">+</button>
    </div>
  );
}

/** Agent mode: live available quantity and the regular price (each only when the database sent it). */
function AgentFacts({ p, big = false, size = null }: { p: CatalogItem; big?: boolean; size?: string | null }) {
  const t = useTranslations("portal");
  const hasQty = p.stock_qty !== null && p.stock_qty !== undefined;
  const hasRegular = p.regular_price !== null && p.regular_price !== undefined;
  if (!hasQty && !hasRegular) return null;
  return (
    <div className={`grid gap-0.5 ${big ? "mt-3 rounded-xl bg-cream p-3 text-base" : "text-xs"}`} data-facts-size={size ?? undefined}>
      {size && <span className="font-bold text-brown">{size.replace(" ", "\u00A0")}</span>}
      {hasQty && (
        <span data-stock-qty={Number(p.stock_qty)} className={`font-semibold ${Number(p.stock_qty) > 0 ? "text-st-ok" : "text-st-problem"}`}>
          {t("availableNow", { qty: qtyText(p.stock_qty), unit: t(`unit_${p.unit}`) })}
        </span>
      )}
      {hasRegular && <span data-regular-price={Number(p.regular_price)} className="text-brown/70">{t("regularPrice")}: <b>{peso(p.regular_price)}</b></span>}
    </div>
  );
}
