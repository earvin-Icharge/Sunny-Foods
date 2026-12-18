"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useAction } from "@/components/ui/useAction";
import { setRawCost } from "../actions";
import { send } from "@/lib/send";

/** The boss's price per kg of one raw batch (only he sees this column; the database refuses anyone else). */
export function RawCostForm({ batchId, cost }: { batchId: string; cost: number | null }) {
  const t = useTranslations("inventory");
  const { run, pending } = useAction();
  const [v, setV] = useState(cost === null ? "" : String(cost));
  return (
    <div className="flex items-center gap-1" data-raw-cost-form>
      <input className="input w-24 text-right" type="number" min="0" step="0.01" inputMode="decimal" value={v} placeholder={t("noPrice")}
        aria-label={t("pricePerKgShort")} onChange={(e) => setV(e.target.value)} disabled={pending} />
      <button className="btn-secondary btn-sm" disabled={pending} onClick={() => run(() => send(setRawCost, batchId, v.trim() === "" ? null : Number(v)), { success: t("priceSaved") })}>
        {t("setPrice")}
      </button>
    </div>
  );
}
