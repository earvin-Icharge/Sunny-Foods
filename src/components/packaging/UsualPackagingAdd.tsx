"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { PackagingBlock, type PkLine, type PkMaterial } from "./PackagingBlock";

/** Customer page: choose a product, then set its usual packaging for this customer (starts from the standard). */
export function UsualPackagingAdd({ customerId, products, materials, isBoss }: {
  customerId: string; isBoss: boolean; materials: PkMaterial[];
  products: { id: string; name: string; standard: PkLine[] }[];
}) {
  const t = useTranslations("packaging");
  const [pick, setPick] = useState("");
  const chosen = products.find((x) => x.id === pick);
  return (
    <div className="grid gap-2">
      <label className="grid gap-1 text-sm font-semibold">{t("addProduct")}
        <select data-pk-product className="input" value={pick} onChange={(e) => setPick(e.target.value)}>
          <option value="">{t("chooseProduct")}</option>
          {products.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
        </select>
      </label>
      {chosen && (
        <PackagingBlock key={chosen.id} kind="customer" customerId={customerId} productId={chosen.id} orderId={null} productName={chosen.name}
          source="standard" note={null} lines={chosen.standard} change={null} pending={null} materials={materials}
          canEdit isBoss={isBoss} startOpen onClose={() => setPick("")} />
      )}
    </div>
  );
}
