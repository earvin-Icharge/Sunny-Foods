import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { asUser } from "@/lib/db";
import { localName, nameWithWeight } from "@/lib/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { requireAgent } from "../../../agent-context";
import { AgentPricesForm } from "../../AgentPricesForm";
import type { PriceRow } from "../../PriceBoxes";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("discussedPrices") };
}

type Cat = { id: string; name: string; price: number | null; regular_price: number | null } & Record<string, unknown>;
type Req = { product_id: string; price: number; status: "pending" | "approved" | "rejected"; approved_price: number | null };

// The prices an agent discussed with one of his customers (Earvin, 2026-12-16). Each one waits for the boss;
// until he approves, the customer keeps the price shown as "pays now".
export default async function AgentCustomerPrices({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const ctx = await requireAgent();
  if (ctx.user.perms.fields.ag_prices === "hidden") redirect("/agent/customers");
  const t = await getTranslations("agentPortal");
  const locale = await getLocale();
  const data = await asUser(ctx.user, async (tx) => {
    const c = (await tx`select app.agent_customer_get(${id}::uuid) as c`)[0].c as { id: string; name: string; can_edit: boolean } | null;
    if (!c) return null;
    const cat = (await tx`select app.portal_catalog(${id}::uuid) as c`)[0].c as Cat[];
    const req = (await tx`select app.agent_price_requests(${id}::uuid) as r`)[0].r as Req[];
    return { c, cat, req };
  });
  if (!data) notFound();
  if (!data.c.can_edit) redirect("/agent/customers");
  const byProduct = new Map(data.req.map((r) => [r.product_id, r]));
  const rows: PriceRow[] = data.cat.map((p) => {
    const r = byProduct.get(p.id);
    return {
      id: p.id, name: nameWithWeight(localName(p, locale), p.pack_weight_g as number | null), regular: p.regular_price, current: p.price,
      pending: r?.status === "pending" ? Number(r.price) : null,
      last: r && r.status !== "pending" ? { status: r.status, price: Number(r.status === "approved" ? r.approved_price : r.price) } : null,
    };
  });
  return (
    <>
      <PageHeader title={t("discussedPrices")} subtitle={data.c.name} />
      <AgentPricesForm key={rows.map((r) => `${r.id}:${r.pending}:${r.last?.status}:${r.last?.price}`).join("|")} customerId={id} rows={rows} />
    </>
  );
}
