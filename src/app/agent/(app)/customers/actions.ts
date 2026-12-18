"use server";
import { runAction } from "@/lib/actions";
import { keyedAction } from "@/lib/save-key";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
/** The discussed-price boxes of a form (named price_<product id>), as the database functions read them. */
const priceBoxes = (fd: FormData) => [...fd.entries()].filter(([k]) => k.startsWith("price_"))
  .map(([k, v]) => ({ product_id: k.slice(6), price: String(v).trim() }));

/**
 * The agent adds a new customer (migration 0030). The database saves it as "pending", links it to this
 * agent and tells the office; payment terms and prices are set by Sunny Foods when it is approved.
 */
export const agentAddCustomer = keyedAction(async function agentAddCustomer(fd: FormData) {
  return runAction({ area: "agent", revalidate: ["/agent/customers", "/agent"] }, async (tx) => {
    const p = { name: s(fd, "name"), business_type: s(fd, "business_type"), contact_person: s(fd, "contact_person"),
      phone: s(fd, "phone"), email: s(fd, "email"), address: s(fd, "address") };
    const [r] = await tx`select app.agent_add_customer(${tx.json(p)}) as id`;
    // the prices discussed with the new customer wait for the boss with it (same save: all or nothing)
    const prices = priceBoxes(fd).filter((x) => x.price !== "");
    if (prices.length > 0) await tx`select app.agent_propose_prices(${String(r.id)}::uuid, ${tx.json(prices)})`;
    return String(r.id);
  });
});

/** The agent changes the contact details of one of his customers; only the boxes on the screen are sent. */
export const agentUpdateCustomer = keyedAction(async function agentUpdateCustomer(id: string, fd: FormData) {
  return runAction({ area: "agent", revalidate: ["/agent/customers", `/agent/customers/${id}/edit`] }, async (tx) => {
    const p: Record<string, string> = {};
    for (const k of ["name", "contact_person", "phone", "email", "address"]) if (fd.has(k)) p[k] = s(fd, k);
    await tx`select app.agent_update_customer(${id}::uuid, ${tx.json(p)})`;
    return id;
  });
});

/**
 * The agent sends the prices he discussed with one of his customers (migration 0035). Every box on the screen
 * is sent: an emptied box takes a waiting price back. Nothing changes for orders until the boss approves.
 */
export const agentProposePrices = keyedAction(async function agentProposePrices(id: string, fd: FormData) {
  return runAction({ area: "agent", revalidate: ["/agent/customers", `/agent/customers/${id}/prices`] }, async (tx) => {
    const [r] = await tx`select app.agent_propose_prices(${id}::uuid, ${tx.json(priceBoxes(fd))}) as n`;
    return Number(r.n);
  });
});
