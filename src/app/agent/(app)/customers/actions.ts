"use server";
import { runAction } from "@/lib/actions";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/**
 * The agent adds a new customer (migration 0030). The database saves it as "pending", links it to this
 * agent and tells the office; payment terms and prices are set by Sunny Foods when it is approved.
 */
export async function agentAddCustomer(fd: FormData) {
  return runAction({ area: "agent", revalidate: ["/agent/customers", "/agent"] }, async (tx) => {
    const p = { name: s(fd, "name"), business_type: s(fd, "business_type"), contact_person: s(fd, "contact_person"),
      phone: s(fd, "phone"), email: s(fd, "email"), address: s(fd, "address") };
    const [r] = await tx`select app.agent_add_customer(${tx.json(p)}) as id`;
    return String(r.id);
  });
}

/** The agent changes the contact details of one of his customers; only the boxes on the screen are sent. */
export async function agentUpdateCustomer(id: string, fd: FormData) {
  return runAction({ area: "agent", revalidate: ["/agent/customers", `/agent/customers/${id}/edit`] }, async (tx) => {
    const p: Record<string, string> = {};
    for (const k of ["name", "contact_person", "phone", "email", "address"]) if (fd.has(k)) p[k] = s(fd, k);
    await tx`select app.agent_update_customer(${id}::uuid, ${tx.json(p)})`;
    return id;
  });
}
