"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { SaucePicker, sauceList, type SauceOption } from "@/components/orders/SaucePicker";
import { useToast } from "@/components/ui/Toast";
import { setOrderSauce } from "../actions";
import { ErrorList } from "../ErrorList";
import { send } from "@/lib/send";

/** Give, change or remove the free sauce packs of an order (while it is New or Confirmed). */
export function SaucePanel({ orderId, sauces, given }: { orderId: string; sauces: SauceOption[]; given: Record<string, number> }) {
  const t = useTranslations("orders");
  const tc = useTranslations("common");
  const router = useRouter();
  const toast = useToast();
  const [give, setGive] = useState(Object.values(given).some((n) => n > 0));
  const [value, setValue] = useState<Record<string, number>>(given);
  const [errors, setErrors] = useState<{ code: string }[]>([]);
  const [pending, start] = useTransition();

  function save() {
    setErrors([]);
    const list = sauceList(give, value, sauces);
    if (give && list.length === 0) { setErrors([{ code: "sauce_qty_missing" }]); return; }
    start(async () => {
      const r = await send(setOrderSauce, orderId, list);
      if (!r.ok) { toast.show(r.error, "error"); return; }
      if (!r.data.ok) { setErrors(r.data.errors); return; }
      toast.show(t("sauceSaved"));
      router.refresh();
    });
  }

  return (
    <div className="grid gap-3">
      <ErrorList errors={errors} />
      <SaucePicker sauces={sauces} give={give} onGive={setGive} value={value} onChange={(id, n) => setValue((x) => ({ ...x, [id]: n }))} />
      <div className="flex justify-end"><button type="button" className="btn-primary" data-sauce-save disabled={pending} onClick={save}>{pending ? "…" : tc("save")}</button></div>
    </div>
  );
}
