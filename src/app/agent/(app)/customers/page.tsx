import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { asUser } from "@/lib/db";
import { date, peso } from "@/lib/format";
import { PageHeader, Empty } from "@/components/ui/PageHeader";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { requireAgent } from "../agent-context";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("myCustomers") };
}

type C = { id: string; name: string; business_type: string; status: string; contact_person?: string | null; phone?: string | null;
  address?: string | null; balance?: number | null; last_order_at: string | null; month_sales: number; inactive_30: boolean };

// My customers (Spec 7.14): only the fields Master Control allows are returned by the database.
// Agents add customers (they wait for approval) and change contact details here (Earvin, 2026-12-15).
export default async function AgentCustomers() {
  const ctx = await requireAgent();
  const t = await getTranslations("agentPortal");
  const locale = await getLocale();
  const showPrices = ctx.user.perms.fields.ag_prices !== "hidden";
  const { rows, waiting } = await asUser(ctx.user, async (tx) => ({
    rows: (await tx`select app.agent_customers_list() as l`)[0].l as C[],
    // discussed prices that wait for the boss, per customer
    waiting: showPrices ? (await tx`select app.agent_price_waiting() as w`)[0].w as Record<string, number> : {},
  }));
  const canEdit = ctx.agent.status === "active" && !ctx.readOnly;
  return (
    <>
      <PageHeader title={t("myCustomers")} subtitle={t("customersCount", { count: rows.length })}
        actions={ctx.canRefer ? <Link data-add-customer className="btn-primary" href="/agent/customers/new">➕ {t("addCustomer")}</Link> : undefined} />
      {rows.length === 0 ? <Empty>{ctx.canRefer ? t("noCustomersAdd") : t("noCustomers")}</Empty> : (
        <div className="grid gap-3 sm:grid-cols-2">
          {rows.map((c) => (
            <div key={c.id} data-customer-card={c.id} className="card grid gap-1">
              <div className="flex items-start justify-between gap-2">
                <b className="text-lg">{c.name}</b>
                {c.inactive_30 && c.status === "approved" ? <span className="rounded-full bg-st-problem/15 px-2 py-1 text-xs font-bold text-st-problem">{t("inactive30")}</span>
                  : <StatusBadge kind="generic" status={c.status} />}
              </div>
              {c.contact_person && <div className="text-sm">{c.contact_person}{c.phone ? <> · <a className="text-sunny underline" href={`tel:${c.phone}`}>{c.phone}</a></> : null}</div>}
              {c.address && <div className="text-sm text-brown/70">{c.address}</div>}
              <div className="mt-1 grid grid-cols-2 gap-2 text-sm">
                <span>{t("lastOrder")}: <b>{date(c.last_order_at, locale)}</b></span>
                <span>{t("monthSales")}: <b>{peso(c.month_sales)}</b></span>
                {c.balance !== undefined && c.balance !== null && <span>{t("unpaid")}: <b className={c.balance > 0 ? "text-st-problem" : ""}>{peso(c.balance)}</b></span>}
              </div>
              {c.status === "pending" && <p className="mt-1 rounded-lg bg-gold/20 px-3 py-2 text-sm">⏳ {t("waitingApproval")}</p>}
              {waiting[c.id] ? <p data-prices-waiting={waiting[c.id]} className="mt-1 rounded-lg bg-gold/20 px-3 py-2 text-sm">💲 {t("pricesWaitingCount", { count: waiting[c.id] })}</p> : null}
              <div className="mt-2 flex flex-wrap gap-2">
                {ctx.canOrder && c.status === "approved" && <Link className="btn-secondary btn-sm" href={`/agent/new-order/${c.id}`}>➕ {t("newOrder")}</Link>}
                {canEdit && (c.status === "approved" || c.status === "pending") && (
                  <Link data-edit-customer className="btn-ghost btn-sm" href={`/agent/customers/${c.id}/edit`}>✏️ {t("editDetails")}</Link>
                )}
                {canEdit && showPrices && (c.status === "approved" || c.status === "pending") && (
                  <Link data-customer-prices className="btn-ghost btn-sm" href={`/agent/customers/${c.id}/prices`}>💲 {t("discussedPrices")}</Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
