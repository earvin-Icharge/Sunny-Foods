"use server";
import { runAction } from "@/lib/actions";
import { keyedAction } from "@/lib/save-key";

/**
 * The boss (Owner) chooses the agent record / customer record he uses in the agent app /
 * order app with his boss login, or removes that link (on = false).
 * The database allows this for an Owner only, in the staff app only (app.set_own_agent / app.set_own_customer).
 */
export const setOwnRecord = keyedAction(async function setOwnRecord(kind: "agent" | "customer", recordId: string, on: boolean) {
  const page = kind === "agent" ? `/staff/agents/${recordId}` : `/staff/customers/${recordId}`;
  return runAction({ area: "internal", revalidate: [page] }, async (tx) => {
    const id = on ? recordId : null;
    if (kind === "agent") await tx`select app.set_own_agent(${id}::uuid)`;
    else await tx`select app.set_own_customer(${id}::uuid)`;
    return null;
  });
});
