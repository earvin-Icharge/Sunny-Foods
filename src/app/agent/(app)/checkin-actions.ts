"use server";
import { runAction, UserError } from "@/lib/actions";
import { keyedAction } from "@/lib/save-key";

/**
 * Agent check-in / check-out with the phone's location (migration 0029).
 * The database decides who the agent is, that the account is active, and that there is
 * exactly one open check-in per day; the place is rounded and range-checked there too.
 */
export const agentCheck = keyedAction(async function agentCheck(kind: "in" | "out", lat: number, lng: number, accuracy: number | null) {
  return runAction({ area: "agent", revalidate: ["/agent"] }, async (tx) => {
    if (kind !== "in" && kind !== "out") throw new UserError("Wrong kind.");
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new UserError("The location is missing. Switch on location on your phone and try again.");
    const acc = accuracy !== null && Number.isFinite(accuracy) ? accuracy : null;
    const [r] = await tx`select app.agent_check(${kind}, ${lat}::numeric, ${lng}::numeric, ${acc}::numeric) as id`;
    return { id: String(r.id) };
  });
});
