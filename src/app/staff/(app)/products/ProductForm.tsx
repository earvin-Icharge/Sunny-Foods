"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { PhotoInput } from "@/components/ui/PhotoInput";
import { useAction } from "@/components/ui/useAction";
import { peso } from "@/lib/format";
import { saveProduct } from "./actions";
import { send } from "@/lib/send";

type P = Record<string, unknown> | null;

export function ProductForm({ product, categories, rawItems, showPrice, showCost, canEdit, photoUrl, packingPhotoUrl, vat }: {
  product: P; categories: { id: string; name: string; vatType?: string }[]; rawItems: { id: string; name: string }[]; showPrice: boolean; showCost: boolean; canEdit: boolean;
  photoUrl?: string | null; packingPhotoUrl?: string | null; vat: { rate: number; included: boolean };
}) {
  const t = useTranslations("products");
  const tc = useTranslations("common");
  const router = useRouter();
  const { submit, pending } = useAction();
  const v = (k: string) => (product?.[k] ?? "") as string;
  const [vatType, setVatType] = useState(v("vat_type") || "vatable");
  const [price, setPrice] = useState(v("default_price"));
  // New product: the category's VAT type is the starting choice (the boss can still change it).
  const onCategory = (id: string) => { if (!product) { const c = categories.find((x) => x.id === id); if (c?.vatType) setVatType(c.vatType); } };
  const n = Number(price);
  const vatAmt = vatType === "vatable" && n > 0 ? (vat.included ? n - n / (1 + vat.rate) : n * vat.rate) : 0;
  const pays = vatType === "vatable" && !vat.included ? n + vatAmt : n;
  const pct = Math.round(vat.rate * 100);
  return (
    <form className="grid gap-4" onSubmit={submit((fd) => send(saveProduct, (product?.id as string) ?? null, fd), {
      undo: Boolean(product), onDone: (id) => { if (!product) router.push(`/staff/products/${id}`); },
    })}>
      <fieldset disabled={!canEdit} className="grid gap-4">
        <div className="card grid gap-4 sm:grid-cols-2">
          <Field label={t("sku")}><Input name="sku" required defaultValue={v("sku")} /></Field>
          <Field label={t("category")}>
            <Select name="category_id" defaultValue={v("category_id")} onChange={(e) => onCategory(e.target.value)}>
              <option value="">—</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </Field>
          <Field label={t("nameEn")}><Input name="name" required defaultValue={v("name")} /></Field>
          <Field label={t("nameZhHans")}><Input name="name_zh_hans" defaultValue={v("name_zh_hans")} /></Field>
          <Field label={t("nameZhHant")}><Input name="name_zh_hant" defaultValue={v("name_zh_hant")} /></Field>
          <Field label={t("nameTl")}><Input name="name_tl" defaultValue={v("name_tl")} /></Field>
          <Field label={t("description")} className="sm:col-span-2"><Textarea name="description" defaultValue={v("description")} /></Field>
        </div>
        <div className="card grid gap-4 sm:grid-cols-3">
          <Field label={t("unit")}>
            <Select name="unit" defaultValue={v("unit") || "pack"}>
              <option value="pack">{t("unitPack")}</option><option value="kg">{t("unitKg")}</option><option value="box">{t("unitBox")}</option>
            </Select>
          </Field>
          <Field label={t("packWeight")}><Input name="pack_weight_g" type="number" step="0.01" min="0" defaultValue={v("pack_weight_g")} /></Field>
          <Field label={t("cutFrom")} hint={t("cutFromHint")}>
            <Select name="raw_item_id" defaultValue={v("raw_item_id")} data-cut-from>
              <option value="">{t("cutFromNone")}</option>
              {rawItems.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
          <Field label={t("storage")}>
            <Select name="storage" defaultValue={v("storage") || "frozen"}>
              <option value="frozen">{t("frozen")}</option><option value="chilled">{t("chilled")}</option><option value="room">{t("room")}</option>
            </Select>
          </Field>
          {showPrice && <Field label={t("defaultPrice")}><Input name="default_price" type="number" step="0.01" min="0" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>}
          <div className="sm:col-span-2">
            <span className="label">{t("vatType")}</span>
            <input type="hidden" name="vat_type" value={vatType} />
            <div className="flex flex-wrap gap-2">
              {(["vatable", "exempt"] as const).map((k) => (
                <button key={k} type="button" onClick={() => setVatType(k)} aria-pressed={vatType === k}
                  className={`rounded-xl border-2 px-4 py-2 text-left font-semibold ${vatType === k ? "border-sunny bg-sunny/10 text-sunny" : "border-brown/15 bg-white"}`}>
                  {k === "vatable" ? t("withVat", { pct }) : t("noVat")}
                </button>
              ))}
            </div>
            {showPrice && n > 0 && (
              <p className="mt-2 rounded-lg bg-cream-light p-2 text-sm">
                {vatType === "exempt" ? t("vatPreviewNone", { pays: peso(pays) })
                  : vat.included ? t("vatPreviewIncl", { pays: peso(pays), vat: peso(vatAmt) })
                  : t("vatPreviewExcl", { pays: peso(pays), price: peso(n), vat: peso(vatAmt) })}
              </p>
            )}
            <span className="mt-1 block text-xs text-brown/60">{vat.included ? t("vatRuleIncl") : t("vatRuleExcl")}</span>
          </div>
          {showCost && <Field label={t("cost")}><Input name="cost" type="number" step="0.01" min="0" defaultValue={v("cost")} /></Field>}
          <Field label={t("lowStockLevel")}><Input name="low_stock_level" type="number" step="0.01" min="0" defaultValue={v("low_stock_level") || "0"} /></Field>
          <label className="flex items-center gap-2 font-semibold"><input type="checkbox" name="active" defaultChecked={product ? Boolean(product.active) : true} className="h-5 w-5" /> {t("active")}</label>
        </div>
        <div className="card grid gap-4 sm:grid-cols-2">
          {/* a product that exists chooses and adds its photos in "Product photos" above the form (ProductPhotos) */}
          {!product && <PhotoInput name="photo" label={t("photo")} currentUrl={photoUrl} />}
          <PhotoInput name="packing_photo" label={t("packingPhoto")} currentUrl={packingPhotoUrl} />
          <Field label={t("packingInstruction") + " (EN)"}><Textarea name="packing_instruction" defaultValue={v("packing_instruction")} /></Field>
          <Field label={t("packingInstruction") + " (简体)"}><Textarea name="packing_instruction_zh_hans" defaultValue={v("packing_instruction_zh_hans")} /></Field>
          <Field label={t("packingInstruction") + " (繁體)"}><Textarea name="packing_instruction_zh_hant" defaultValue={v("packing_instruction_zh_hant")} /></Field>
          <Field label={t("packingInstruction") + " (TL)"}><Textarea name="packing_instruction_tl" defaultValue={v("packing_instruction_tl")} /></Field>
        </div>
      </fieldset>
      {canEdit && <div className="flex justify-end"><button className="btn-primary" disabled={pending}>{pending ? "…" : tc("save")}</button></div>}
    </form>
  );
}
