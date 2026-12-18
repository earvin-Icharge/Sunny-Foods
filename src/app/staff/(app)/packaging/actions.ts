"use server";
import { runAction } from "@/lib/actions";
import { keyedAction } from "@/lib/save-key";

/** One material of a packaging: an amount for a number of packs (1 per pack, 1 per 20 packs). */
export type PackagingLine = { material_id: string; amount: string; per_packs: string };

/**
 * Change a customer's usual packaging (kind "customer") or one order's packaging (kind "order", this order only).
 * The boss's change applies at once ("applied"); office staff's change waits for him ("waiting").
 * `standard`: back to standard (customer) / back to the usual packaging (order). The database checks who may do it.
 */
export const requestPackaging = keyedAction(async function requestPackaging(input: {
  kind: "customer" | "order"; customerId: string; productId: string; orderId: string | null;
  standard: boolean; lines: PackagingLine[]; note: string;
}) {
  const paths = ["/staff", "/staff/packaging", `/staff/customers/${input.customerId}`];
  if (input.orderId) paths.push(`/staff/orders/${input.orderId}`, `/staff/packing/${input.orderId}`, "/staff/packing");
  return runAction({ area: "internal", revalidate: paths }, async (tx) => {
    const lines = input.standard ? [] : input.lines.map((l) => ({ material_id: l.material_id, amount: String(l.amount).trim(), per_packs: String(l.per_packs).trim() }));
    const [r] = await tx`select app.request_packaging(${input.kind}, ${input.customerId}::uuid, ${input.productId}::uuid,
      ${input.orderId}::uuid, ${input.standard}, ${tx.json(lines as never)}, ${input.standard ? null : input.note})::text as r`;
    return String(r.r) as "applied" | "waiting";
  });
});

/** The boss approves or rejects a packaging change office staff made. */
export const decidePackaging = keyedAction(async function decidePackaging(changeId: string, approve: boolean) {
  return runAction({ area: "internal", revalidate: ["/staff", "/staff/packaging", "/staff/orders", "/staff/customers", "/staff/packing"] }, async (tx) => {
    const [r] = await tx`select app.decide_packaging(${changeId}::uuid, ${approve})::text as r`;
    return String(r.r);
  });
});
