import "server-only";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getSession, passwordPending, type SessionUser } from "./auth";
import { asUser, dbErrorMessage, type Tx } from "./db";
import type { Area } from "./areas";
import { can, type Module } from "./perms";
import { dispatchPendingPush } from "./push";
import { myErrorText } from "./error-text";
import { nextSaveKey, saveKeyRequired } from "./save-key";

type ActionOpts<T> = {
  area: Area | Area[]; module?: Module; level?: number; revalidate?: string[];
  audit?: { table: string; id: (data: T) => string | null | undefined };
  /**
   * Leave this save out of "one key per save" (rule #67/#85). ALWAYS with the reason, for example: it only reads,
   * or its answer holds a one-time password or upload link that must not be stored.
   * Guard: scripts/check-save-key.mjs (npm run lint).
   */
  noKey?: string | false | null;
};

export type ActionResult<T = unknown> = { ok: true; data: T; auditId?: number | null } | { ok: false; error: string; details?: unknown };

/**
 * Wrapper for every Server Action / API write:
 * - must be logged in to the right area
 * - optional module permission check (the database checks again)
 * - runs as the user (RLS applies), returns a short message on errors
 * - blocked during the owner's read-only "View as" preview
 * - sends pending push notifications afterwards
 * - one key per save: the same save arriving twice (a double send, a try after a lost answer) is saved once and
 *   answers the first result again (src/lib/save-key.ts, migration 0044)
 */
export async function runAction<T>(
  opts: ActionOpts<T>,
  fn: (tx: Tx, user: SessionUser) => Promise<T>,
): Promise<ActionResult<T>> {
  const r = await runActionInEnglish(opts, fn);
  // the message in the person's own language (messages/<language>/errors/server.json)
  return r.ok ? r : { ...r, error: await myErrorText(r.error) };
}

async function runActionInEnglish<T>(
  opts: ActionOpts<T>,
  fn: (tx: Tx, user: SessionUser) => Promise<T>,
): Promise<ActionResult<T>> {
  const user = await getSession();
  if (!user) return { ok: false, error: "Please log in again." };
  if (passwordPending(user)) return { ok: false, error: "Set your new password first." };
  const areas = Array.isArray(opts.area) ? opts.area : [opts.area];
  if (!areas.includes(user.area)) return { ok: false, error: "You are not allowed to do this." };
  if (user.viewAs) return { ok: false, error: "Preview mode (View as) is read-only." };
  if (opts.module && !can(user.perms, opts.module, opts.level ?? 1)) return { ok: false, error: "You are not allowed to do this." };
  try {
    // One key per save. The key is written in the same database step as the save: a refused save leaves no key.
    const key = opts.noKey ? null : nextSaveKey(user.id);
    if (!key && !opts.noKey && saveKeyRequired()) throw new Error("A save arrived without its key (tests refuse this): send it with send() from src/lib/send.ts, or give runAction a noKey reason.");
    let auditId: number | null = null;
    const data = await asUser(user, async (tx) => {
      if (key) {
        // A second send of the same save waits here until the first has ended, then finds the key.
        const [mine] = await tx`insert into app.save_keys (key) values (${key}) on conflict (key) do nothing returning key`;
        if (!mine) {
          const [first] = await tx`select result from app.save_keys where key = ${key}`;
          const was = first?.result as { data: T; auditId: number | null } | null | undefined;
          if (!was) throw new Error("This save's key is taken, but its result cannot be read.");
          auditId = was.auditId ?? null;
          return was.data;     // already saved: nothing is done a second time, the first answer is given again
        }
      }
      const d = await fn(tx, user);
      const rid = opts.audit?.id(d);
      if (opts.audit && rid) auditId = await lastChangeId(tx, opts.audit.table, rid);
      if (key) await tx`update app.save_keys set result = ${tx.json({ data: d ?? null, auditId } as never)} where key = ${key}`;
      return d;
    });
    after(() => dispatchPendingPush().catch(() => {}));
    for (const p of opts.revalidate ?? []) revalidatePath(p);
    return { ok: true, data, auditId };
  } catch (e) {
    return { ok: false, error: e instanceof UserError ? e.message : dbErrorMessage(e) };
  }
}

/** Read helper for pages: runs a query as the current user. */
export async function readAs<T>(user: SessionUser, fn: (tx: Tx) => Promise<T>): Promise<T> {
  return asUser(user, fn);
}

export class UserError extends Error {}

/** Latest audit-log id the user wrote for a record (for the 10-second Undo). */
export async function lastChangeId(tx: Tx, table: string, id: string): Promise<number | null> {
  const [r] = await tx`select app.my_last_change(${table}, ${id}::uuid) as id`;
  return (r?.id as number) ?? null;
}
