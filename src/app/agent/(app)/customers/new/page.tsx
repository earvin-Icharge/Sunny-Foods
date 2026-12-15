import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/ui/PageHeader";
import { requireAgent } from "../../agent-context";
import { AgentCustomerForm } from "../AgentCustomerForm";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("addCustomer") };
}

// The agent adds a new customer (Earvin, 2026-12-15): it waits for Sunny Foods to approve it.
export default async function AgentNewCustomer() {
  await requireAgent({ refer: true });
  const t = await getTranslations("agentPortal");
  return (
    <>
      <PageHeader title={t("addCustomer")} subtitle={t("addCustomerHelp")} />
      <AgentCustomerForm />
    </>
  );
}
