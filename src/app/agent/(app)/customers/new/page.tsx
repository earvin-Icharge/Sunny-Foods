import { getLocale, getTranslations } from "next-intl/server";
import { asUser } from "@/lib/db";
import { localName, nameWithWeight } from "@/lib/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { requireAgent } from "../../agent-context";
import { AgentCustomerForm } from "../AgentCustomerForm";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("addCustomer") };
}

// The agent adds a new customer (Earvin, 2026-12-15): it waits for Sunny Foods to approve it.
export default async function AgentNewCustomer() {
  const ctx = await requireAgent({ refer: true });
  const t = await getTranslations("agentPortal");
  const locale = await getLocale();
  // the products with their regular price, for the discussed-price boxes (not for agents who may not see prices)
  const cat = ctx.user.perms.fields.ag_prices === "hidden" ? [] : await asUser(ctx.user, async (tx) =>
    (await tx`select app.portal_catalog(null) as c`)[0].c as ({ id: string; regular_price: number | null } & Record<string, unknown>)[]);
  const products = cat.map((p) => ({ id: p.id, name: nameWithWeight(localName(p, locale), p.pack_weight_g as number | null), regular: p.regular_price, current: null, pending: null, last: null }));
  return (
    <>
      <PageHeader title={t("addCustomer")} subtitle={t("addCustomerHelp")} />
      <AgentCustomerForm products={products} />
    </>
  );
}
