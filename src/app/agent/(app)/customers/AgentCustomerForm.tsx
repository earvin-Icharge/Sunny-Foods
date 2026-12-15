"use client";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { useAction } from "@/components/ui/useAction";
import { agentAddCustomer, agentUpdateCustomer } from "./actions";

const TYPES = ["restaurant", "cafe", "retailer", "distributor", "private_label", "other"];

type C = { id: string; name: string; contact_person: string | null; phone: string | null; email: string | null; address: string | null; level: string };

/** Add a customer (no `customer`) or change the contact details of one (only the boxes the agent may see). */
export function AgentCustomerForm({ customer }: { customer?: C }) {
  const t = useTranslations("agentPortal");
  const tc = useTranslations("customers");
  const tg = useTranslations("common");
  const router = useRouter();
  const { submit, pending } = useAction();
  const contact = !customer || ["contact", "address", "balance"].includes(customer.level);
  const address = !customer || ["address", "balance"].includes(customer.level);
  const v = (k: keyof C) => (customer?.[k] ?? "") as string;
  const save = customer
    ? submit((fd) => agentUpdateCustomer(customer.id, fd), { success: t("detailsSaved"), onDone: () => router.push("/agent/customers") })
    : submit((fd) => agentAddCustomer(fd), { success: t("customerAdded"), onDone: () => router.push("/agent/customers") });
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
      <div className="flex flex-wrap gap-2 sm:col-span-2">
        <button className="btn-primary" disabled={pending}>{customer ? t("saveDetails") : t("saveCustomer")}</button>
        <button type="button" className="btn-ghost" onClick={() => router.push("/agent/customers")}>{tg("cancel")}</button>
      </div>
    </form>
  );
}
