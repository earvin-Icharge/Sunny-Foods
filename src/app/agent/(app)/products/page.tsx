import { getTranslations } from "next-intl/server";
import { CatalogView } from "@/components/portal/CatalogView";
import { PageHeader } from "@/components/ui/PageHeader";
import { requireAgent } from "../agent-context";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("products") };
}

// Products and live stock for every agent (Earvin, 2026-12-16): "Agent needs to see product and stocks
// (this is important to notify their customer of the availability of the product)". Looking only:
// ordering goes through New order. What is shown follows Master Control > Agent page (ag_*).
export default async function AgentProducts() {
  const ctx = await requireAgent();
  const t = await getTranslations("portal");
  const tn = await getTranslations("nav");
  return (
    <>
      <PageHeader title={tn("products")} subtitle={t("agentProductsSubtitle")} />
      <CatalogView mode="agent" cartHref="/agent/new-order" orderHref={ctx.canOrder ? "/agent/new-order" : undefined} />
    </>
  );
}
