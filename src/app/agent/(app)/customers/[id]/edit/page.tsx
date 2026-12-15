import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { asUser } from "@/lib/db";
import { PageHeader } from "@/components/ui/PageHeader";
import { requireAgent } from "../../../agent-context";
import { AgentCustomerForm } from "../../AgentCustomerForm";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("editDetails") };
}

// The agent changes the contact details of one of his customers (never terms, prices or status).
export default async function AgentEditCustomer({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await requireAgent();
  const t = await getTranslations("agentPortal");
  const c = await asUser(ctx.user, async (tx) => (await tx`select app.agent_customer_get(${id}::uuid) as c`)[0].c as
    { id: string; name: string; contact_person: string | null; phone: string | null; email: string | null; address: string | null; level: string; can_edit: boolean } | null);
  if (!c) notFound();
  if (!c.can_edit || ctx.readOnly) redirect("/agent/customers");
  return (
    <>
      <PageHeader title={t("editDetails")} subtitle={`${c.name} · ${t("editHelp")}`} />
      <AgentCustomerForm customer={c} />
    </>
  );
}
