import "server-only";
import { NextResponse } from "next/server";
import { headers } from "next/headers";
import { getReadySession, type SessionUser } from "@/lib/auth";
import { asUser, dbErrorMessage, type Tx } from "@/lib/db";
import { runAction, UserError } from "@/lib/actions";
import { myErrorText } from "@/lib/error-text";
import { SCREEN_KEY, sha256, withSaveKey } from "@/lib/save-key";
import { stableText } from "@/lib/stable-text";
import type { Area } from "@/lib/areas";

// Shared helpers for the portal JSON API (used by the web portal, the agent portal
// in "agent mode", and later the bundled store app with a Bearer token — Spec 9a).

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

/** Read as the logged-in portal (or agent) user. */
export async function apiRead(areas: Area[], fn: (tx: Tx, user: SessionUser) => Promise<unknown>) {
  const user = await getReadySession();
  if (!user) return json({ error: await myErrorText("Please log in again.") }, 401);
  if (!areas.includes(user.area)) return json({ error: await myErrorText("You are not allowed to do this.") }, 403);
  try {
    return json(await asUser(user, (tx) => fn(tx, user)));
  } catch (e) {
    return json({ error: await myErrorText(e instanceof UserError ? e.message : dbErrorMessage(e)) }, 400);
  }
}

/**
 * Write as the logged-in user (same checks as Server Actions).
 * One key per save (rule #67/#85): the screen sends an "Idempotency-Key" header with every write (src/lib/portal-client.ts),
 * so the same write arriving twice is saved once.
 * sent: which write it is and what was sent (the route's name and its content). The same key with other content is
 * another save. noKey: leave a route out of the keys, always with the reason.
 */
export async function apiWrite<T>(areas: Area[], sent: unknown[], fn: (tx: Tx, user: SessionUser) => Promise<T>, opts: { noKey?: string } = {}) {
  const key = opts.noKey ? null : (await headers()).get("idempotency-key");
  const save = () => runAction({ area: areas, noKey: opts.noKey }, fn);
  const r = key && SCREEN_KEY.test(key) ? await withSaveKey(key, sha256("api|" + stableText(sent)), save) : await save();
  return r.ok ? json({ ok: true, data: r.data }) : json({ ok: false, error: r.error }, 400);
}

/**
 * Which customer is this request for?
 * - portal user: always their own company (ignores what the phone sends)
 * - agent: the customer id sent, checked by the database (must be linked to the agent)
 */
export async function resolveCustomer(tx: Tx, user: SessionUser, requested: string | null | undefined): Promise<string> {
  if (user.area === "portal") {
    if (!user.customerId) throw new UserError("Your company account is not set up yet.");
    return user.customerId;
  }
  if (!requested) throw new UserError("Choose a customer first.");
  const [r] = await tx`select app.can_view_customer_checkout(${requested}::uuid) as ok`;
  if (!r?.ok) throw new UserError("This customer is not linked to you.");
  return requested;
}

export const PORTAL_AREAS: Area[] = ["portal", "agent"];
