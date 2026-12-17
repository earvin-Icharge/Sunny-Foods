"use client";
import { useTranslations } from "next-intl";
import { peso } from "@/lib/format";

export type PriceRow = {
  id: string; name: string; regular: number | null;
  /** what this customer pays now (null for a customer that is not saved yet) */
  current: number | null;
  /** the discussed price that waits for approval */
  pending: number | null;
  /** the last decision, when nothing waits */
  last: { status: "approved" | "rejected"; price: number } | null;
};

/**
 * One box per product for the price the agent discussed with the customer (Earvin, 2026-12-16). The boxes are
 * named price_<product id>; an empty box means "no discussed price". Nothing changes until the boss approves.
 */
export function PriceBoxes({ rows }: { rows: PriceRow[] }) {
  const t = useTranslations("agentPortal");
  if (rows.length === 0) return <p className="text-sm text-brown/60">{t("noProductsForPrices")}</p>;
  return (
    <div data-price-boxes className="grid gap-2">
      {rows.map((r) => (
        <label key={r.id} data-price-row={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl bg-cream px-3 py-2">
          <span className="min-w-0 flex-1 basis-40">
            <b className="block">{r.name}</b>
            <span className="block text-sm text-brown/70">
              {t("regularPriceIs", { price: peso(r.regular) })}
              {r.current !== null && r.current !== r.regular ? ` · ${t("nowPays", { price: peso(r.current) })}` : ""}
            </span>
            {r.pending !== null ? <span data-price-state="pending" className="block text-sm font-semibold text-charcoal">⏳ {t("priceWaiting", { price: peso(r.pending) })}</span>
              : r.last?.status === "approved" ? <span data-price-state="approved" className="block text-sm font-semibold text-st-ok">✓ {t("priceApproved", { price: peso(r.last.price) })}</span>
              : r.last ? <span data-price-state="rejected" className="block text-sm font-semibold text-st-problem">✕ {t("priceRejected", { price: peso(r.last.price) })}</span> : null}
          </span>
          <input className="input w-32 text-right" name={`price_${r.id}`} type="number" inputMode="decimal" min="0.01" max="9999999" step="0.01"
            defaultValue={r.pending ?? ""} placeholder="—" aria-label={`${t("discussedPrice")}: ${r.name}`} />
        </label>
      ))}
    </div>
  );
}
