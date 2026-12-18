"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Field, Input, Select } from "@/components/ui/Field";
import { useAction } from "@/components/ui/useAction";
import { qty as fmt } from "@/lib/format";
import { packMeat } from "../actions";
import { send } from "@/lib/send";

type Batch = { id: string; rawId: string; kg: number; location: string; label: string };
type Line = { materialId: string; code: string; name: string; unit: string; per: number; stock: number | null };
type Product = { id: string; rawId: string; weightG: number | null; storage: string; label: string; lines: Line[] };
const LOCATIONS = ["freezer_1", "freezer_2", "chiller", "shelf"];
const num = (s: string) => (s.trim() === "" ? NaN : Number(s));
const kg3 = (n: number) => Math.round(n * 1000) / 1000;

/** Pack meat: raw batch -> weight taken -> product -> packs (+ waste) -> packaging taken -> batch, dates, place.
 *  The screen works the numbers out as the warehouse types; the database checks them again on save (app.pack_meat). */
export function PackForm({ batches, products, today, showQty }: { batches: Batch[]; products: Product[]; today: string; showQty: boolean }) {
  const t = useTranslations("inventory");
  const tc = useTranslations("common");
  const router = useRouter();
  const { submit, pending } = useAction();
  const [batchId, setBatchId] = useState("");
  const [productId, setProductId] = useState("");
  const [taken, setTaken] = useState("");
  const [packs, setPacks] = useState("");
  const [waste, setWaste] = useState("0");
  const batch = batches.find((b) => b.id === batchId);
  const choices = products.filter((p) => batch && p.rawId === batch.rawId);
  const product = choices.find((p) => p.id === productId);
  const ready = Boolean(product && product.weightG && product.weightG > 0 && product.lines.length > 0);
  const w = num(taken), n = num(packs), ws = num(waste === "" ? "0" : waste);
  const packKg = product?.weightG ? product.weightG / 1000 : 0;
  const packed = ready && Number.isInteger(n) && n > 0 ? kg3(n * packKg) : 0;
  const fit = ready && w > 0 ? Math.max(0, Math.floor(kg3((w - (ws > 0 ? ws : 0)) / packKg) + 1e-9)) : null;
  const back = w > 0 ? kg3(w - packed - (ws > 0 ? ws : 0)) : null;
  const tooMuch = back !== null && back < 0;
  const moreThanLeft = Boolean(batch && showQty && w > batch.kg);
  const need = (l: Line) => (Number.isInteger(n) && n > 0 ? Math.ceil(n * l.per - 1e-9) : 0);
  const short = product ? product.lines.filter((l) => l.stock !== null && need(l) > l.stock) : [];
  const ok = ready && w > 0 && Number.isInteger(n) && n > 0 && ws >= 0 && !tooMuch && !moreThanLeft && short.length === 0;
  const defaultLoc = product?.storage === "chilled" ? "chiller" : product?.storage === "room" ? "shelf" : batch?.location ?? "freezer_1";
  return (
    <form className="card grid max-w-3xl gap-4" data-pack-form onSubmit={submit((fd) => send(packMeat, fd), {
      success: t("packingSaved"),
      onDone: () => { setTaken(""); setPacks(""); setWaste("0"); router.refresh(); },
    })}>
      <Field label={t("rawBatch")}>
        <Select name="raw_batch_id" required value={batchId} onChange={(e) => { setBatchId(e.target.value); setProductId(""); }}>
          <option value="">{t("chooseRawBatch")}</option>
          {batches.map((b) => <option key={b.id} value={b.id}>{b.label}</option>)}
        </Select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("weightTaken")} hint={moreThanLeft && batch ? <span className="font-bold text-st-problem" data-pack-warn>{t("moreThanLeft", { kg: fmt(batch.kg) })}</span> : undefined}>
          <Input name="weight_kg" type="number" min="0.001" step="0.001" inputMode="decimal" required value={taken} onChange={(e) => setTaken(e.target.value)} />
        </Field>
        <Field label={t("productToMake")} hint={batch && choices.length === 0 ? t("noProductForRaw") : product && !ready ? <span className="font-bold text-st-problem">{t("productNotReady")}</span> : undefined}>
          <Select name="product_id" required value={productId} onChange={(e) => setProductId(e.target.value)} disabled={!batch}>
            <option value="">{t("chooseProduct")}</option>
            {choices.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </Select>
        </Field>
        <Field label={t("packWeight")} hint={t("fromProduct")}>
          <div className="input bg-cream-light font-semibold" data-pack-weight>{product?.weightG ? `${fmt(product.weightG)} g` : "—"}</div>
        </Field>
        <Field label={t("packsMade")} hint={fit !== null ? t("upToFit", { n: fit }) : undefined}>
          <Input name="packs" type="number" min="1" step="1" inputMode="numeric" required value={packs} onChange={(e) => setPacks(e.target.value)} />
        </Field>
        <Field label={t("waste")}>
          <Input name="waste_kg" type="number" min="0" step="0.001" inputMode="decimal" value={waste} onChange={(e) => setWaste(e.target.value)} />
        </Field>
        <Field label={t("backToRaw")} hint={tooMuch ? <span className="font-bold text-st-problem" data-pack-warn>{t("tooMuch")}</span> : t("backToRawHelp")}>
          <div className={`input bg-cream-light font-semibold ${tooMuch ? "text-st-problem" : ""}`} data-pack-back>{back === null ? "—" : t("kgPacked", { kg: fmt(back) })}</div>
        </Field>
      </div>

      {product && product.lines.length > 0 && (
        <div className="rounded-xl border border-dashed border-brown/20 p-3" data-pack-packaging>
          <h3 className="mb-1 text-sm font-bold">{t("packagingUsed")}</h3>
          <ul className="grid gap-1 text-sm">
            {product.lines.map((l) => {
              const isShort = l.stock !== null && need(l) > l.stock;
              return (
                <li key={l.materialId} className="flex justify-between gap-3 border-b border-brown/10 py-1 last:border-0" data-pack-material={l.code}>
                  <span>{l.name}</span>
                  <span className={isShort ? "font-bold text-st-problem" : "font-semibold"}>
                    {l.stock === null ? `${need(l)} ${l.unit}` : t("needHave", { need: need(l), have: fmt(l.stock) })}
                    {isShort && ` · ${t("shortBy", { n: fmt(need(l) - (l.stock ?? 0)) })}`}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t("newBatchNo")} hint={t("batchNoHint")}><Input name="batch_no" /></Field>
        <Field label={t("location")}>
          <Select name="location" defaultValue={defaultLoc} key={productId + batchId}>
            {LOCATIONS.map((l) => <option key={l} value={l}>{t(`loc_${l}`)}</option>)}
          </Select>
        </Field>
        <Field label={t("packingDate")}><Input name="production_date" type="date" required defaultValue={today} /></Field>
        <Field label={t("expiryPacks")}><Input name="expiry_date" type="date" required /></Field>
        <Field label={tc("notes")} className="sm:col-span-2"><Input name="notes" /></Field>
      </div>

      <div className="grid grid-cols-3 gap-2 text-center" data-pack-summary>
        <div className="rounded-xl bg-cream-light p-2"><b className="block text-xl">{Number.isInteger(n) && n > 0 ? n : 0}</b><span className="text-xs text-brown/70">{t("sumPacks")}</span></div>
        <div className="rounded-xl bg-cream-light p-2"><b className="block text-xl">{fmt(packed)}</b><span className="text-xs text-brown/70">{t("sumMeat")}</span></div>
        <div className="rounded-xl bg-cream-light p-2"><b className="block text-xl">{fmt(ws > 0 ? ws : 0)}</b><span className="text-xs text-brown/70">{t("sumWaste")}</span></div>
      </div>
      <div className="flex justify-end"><button className="btn-primary" disabled={pending || !ok} data-pack-save>{t("savePacking")}</button></div>
    </form>
  );
}
