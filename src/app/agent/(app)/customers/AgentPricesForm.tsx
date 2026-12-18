"use client";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useAction } from "@/components/ui/useAction";
import { agentProposePrices } from "./actions";
import { PriceBoxes, type PriceRow } from "./PriceBoxes";
import { send } from "@/lib/send";

/** The agent sends the prices discussed with one of his customers; they wait for the boss. */
export function AgentPricesForm({ customerId, rows }: { customerId: string; rows: PriceRow[] }) {
  const t = useTranslations("agentPortal");
  const tg = useTranslations("common");
  const { submit, pending } = useAction();
  return (
    <form data-agent-prices-form className="card grid max-w-2xl gap-4" onSubmit={submit((fd) => send(agentProposePrices, customerId, fd), { success: t("pricesSent") })}>
      <p className="text-sm text-brown/70">{t("discussedHelp")}</p>
      <PriceBoxes rows={rows} />
      <div className="flex flex-wrap gap-2">
        {rows.length > 0 && <button className="btn-primary" disabled={pending}>{t("sendPrices")}</button>}
        <Link className="btn-ghost" href="/agent/customers">{tg("back")}</Link>
      </div>
    </form>
  );
}
