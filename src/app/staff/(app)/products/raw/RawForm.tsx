"use client";
import { useTranslations } from "next-intl";
import { Field, Input, Select } from "@/components/ui/Field";
import { useAction } from "@/components/ui/useAction";
import { saveRawItem } from "../actions";
import { send } from "@/lib/send";

export function RawForm({ raw }: { raw: Record<string, unknown> | null }) {
  const t = useTranslations("products");
  const tc = useTranslations("common");
  const { submit, pending } = useAction();
  const v = (k: string) => (raw?.[k] ?? "") as string;
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={submit((fd) => send(saveRawItem, (raw?.id as string) ?? null, fd))}>
      <Field label={t("code")}><Input name="code" required defaultValue={v("code")} /></Field>
      <Field label={t("rawKind")}>
        <Select name="kind" defaultValue={v("kind") || "meat"}>
          <option value="meat">{t("kindMeat")}</option><option value="sauce">{t("kindSauce")}</option>
        </Select>
      </Field>
      <Field label={t("nameEn")}><Input name="name" required defaultValue={v("name")} /></Field>
      <Field label={t("nameZhHans")}><Input name="name_zh_hans" defaultValue={v("name_zh_hans")} /></Field>
      <Field label={t("nameZhHant")}><Input name="name_zh_hant" defaultValue={v("name_zh_hant")} /></Field>
      <Field label={t("nameTl")}><Input name="name_tl" defaultValue={v("name_tl")} /></Field>
      <Field label={t("storage")}>
        <Select name="storage" defaultValue={v("storage") || "frozen"}>
          <option value="frozen">{t("frozen")}</option><option value="chilled">{t("chilled")}</option><option value="room">{t("room")}</option>
        </Select>
      </Field>
      <Field label={t("lowStockKg")}><Input name="low_stock_level" type="number" min="0" step="0.001" inputMode="decimal" defaultValue={v("low_stock_level") || "0"} /></Field>
      <label className="flex items-center gap-2 font-semibold">
        <input type="checkbox" name="active" value="on" defaultChecked={raw ? Boolean(raw.active) : true} className="h-5 w-5" /> {t("active")}
        <input type="hidden" name="active" value="off" />
      </label>
      <div className="sm:col-span-2 flex justify-end"><button className="btn-primary" disabled={pending}>{tc("save")}</button></div>
    </form>
  );
}
