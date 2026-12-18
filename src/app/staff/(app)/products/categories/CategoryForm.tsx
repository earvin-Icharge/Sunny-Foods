"use client";
import { useTranslations } from "next-intl";
import { Field, Input, Select } from "@/components/ui/Field";
import { useAction } from "@/components/ui/useAction";
import { saveCategory } from "../actions";
import { send } from "@/lib/send";

export function CategoryForm({ category, isOwner }: { category: Record<string, unknown> | null; isOwner: boolean }) {
  const t = useTranslations("products");
  const tc = useTranslations("common");
  const { submit, pending } = useAction();
  const v = (k: string) => (category?.[k] ?? "") as string;
  return (
    <form className="grid gap-3 sm:grid-cols-2" onSubmit={submit((fd) => send(saveCategory, (category?.id as string) ?? null, fd))}>
      <Field label={t("nameEn")}><Input name="name" required defaultValue={v("name")} /></Field>
      <Field label={t("nameZhHans")}><Input name="name_zh_hans" defaultValue={v("name_zh_hans")} /></Field>
      <Field label={t("nameZhHant")}><Input name="name_zh_hant" defaultValue={v("name_zh_hant")} /></Field>
      <Field label={t("nameTl")}><Input name="name_tl" defaultValue={v("name_tl")} /></Field>
      <Field label={t("sort")}><Input name="sort" type="number" defaultValue={v("sort") || "100"} /></Field>
      <Field label={t("vatType")} hint={t("categoryVatHint")}>
        <Select name="vat_type" defaultValue={v("vat_type") || "vatable"}>
          <option value="vatable">{t("vatable")}</option><option value="exempt">{t("vatExempt")}</option>
        </Select>
      </Field>
      {isOwner && (
        <div className="sm:col-span-2">
          <input type="hidden" name="is_sauce_shown" value="1" />
          <label className="flex items-center gap-2 font-semibold">
            <input type="checkbox" name="is_sauce" className="h-5 w-5" defaultChecked={Boolean(category?.is_sauce)} /> {t("categorySauce")}
          </label>
          <p className="mt-1 text-sm text-brown/60">{t("categorySauceHint")}</p>
        </div>
      )}
      <div className="sm:col-span-2 flex justify-end"><button className="btn-primary" disabled={pending}>{tc("save")}</button></div>
    </form>
  );
}
