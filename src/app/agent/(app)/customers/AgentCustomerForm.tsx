"use client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { useAction } from "@/components/ui/useAction";
import { agentAddCustomer, agentUpdateCustomer } from "./actions";
import { PriceBoxes, type PriceRow } from "./PriceBoxes";
import { send } from "@/lib/send";

const TYPES = ["restaurant", "cafe", "retailer", "distributor", "private_label", "other"];

type C = { id: string; name: string; contact_person: string | null; phone: string | null; email: string | null; address: string | null; level: string };

/**
 * Add a customer (no `customer`) or change the contact details of one (only the boxes the agent may see).
 * `products` (new customer only): one box per product for the price discussed with the customer.
 */
export function AgentCustomerForm({ customer, products }: { customer?: C; products?: PriceRow[] }) {
  const t = useTranslations("agentPortal");
  const tc = useTranslations("customers");
  const tg = useTranslations("common");
  const router = useRouter();
  const { submit, pending } = useAction();
  const contact = !customer || ["contact", "address", "balance"].includes(customer.level);
  const address = !customer || ["address", "balance"].includes(customer.level);
  const v = (k: keyof C) => (customer?.[k] ?? "") as string;
  const save = customer
    ? submit((fd) => send(agentUpdateCustomer, customer.id, fd), { success: t("detailsSaved"), onDone: () => router.push("/agent/customers") })
    : submit((fd) => send(agentAddCustomer, fd), { success: t("customerAdded"), onDone: () => router.push("/agent/customers") });
  return (
    <form data-agent-customer-form className="card grid max-w-2xl gap-4 sm:grid-cols-2" onSubmit={save}>
      <Field label={tc("name")} className="sm:col-span-2"><Input name="name" required maxLength={200} defaultValue={v("name")} /></Field>
      {!customer && (
        <Field label={tc("businessType")}>
          <Select name="business_type" defaultValue="restaurant">
            {TYPES.map((x) => <option key={x} value={x}>{tc(`type_${x}`)}</option>)}
          </Select>
        </Field>
      )}
      {contact && <>
        <Field label={tc("contactPerson")}><Input name="contact_person" required maxLength={200} defaultValue={v("contact_person")} /></Field>
        <Field label={tg("phone")}><Input name="phone" type="tel" inputMode="tel" required maxLength={50} defaultValue={v("phone")} /></Field>
        <Field label={tg("email")} hint={tg("optional")}><Input name="email" type="email" maxLength={200} defaultValue={v("email")} /></Field>
      </>}
      {address && <Field label={t("deliveryAddress")} className="sm:col-span-2"><Textarea name="address" required maxLength={500} rows={2} defaultValue={v("address")} /></Field>}
      {!customer && products && products.length > 0 && (
        <div data-discussed-prices className="grid gap-2 sm:col-span-2">
          <h2 className="text-lg font-bold">{t("discussedPrices")}</h2>
          <p className="text-sm text-brown/70">{t("discussedHelp")}</p>
          <PriceBoxes rows={products} />
        </div>
      )}
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <button className="btn-primary" disabled={pending}>{customer ? t("saveDetails") : t("saveCustomer")}</button>
        <button type="button" className="btn-ghost" onClick={() => router.push("/agent/customers")}>{tg("cancel")}</button>
      </div>
    </form>
  );
}
