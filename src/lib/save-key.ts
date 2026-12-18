import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { SAVE_KEY_MARK } from "./save-key-mark";
import { stableText } from "./stable-text";

/**
 * One key per save (rule #67/#85, migration 0044).
 * A screen sends a key of its own with every save:
 *   - Server Actions: send(action, ...) in src/lib/send.ts calls the action itself, with the key as one extra last
 *     value; keyedAction() below takes that value off again and sets the key for the time the action runs;
 *   - the order app's JSON API: the "Idempotency-Key" header (apiWrite in src/app/api/portal/_lib/server.ts).
 * runAction() writes that key in the same database step as the save, so the same save arriving twice is saved once
 * and answers the same result both times.
 */
type Slot = { key: string; what: string; n: number };

// one store for the whole server, also when this file is loaded more than once
const g = globalThis as unknown as { __sfSaveKey?: AsyncLocalStorage<Slot> };
const store = (g.__sfSaveKey ??= new AsyncLocalStorage<Slot>());

/** What a screen's key looks like (a random id made in the browser). */
export const SCREEN_KEY = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

/** Run a save with the screen's key. "what" says which save it is and what was sent (a fingerprint). */
export function withSaveKey<T>(key: string, what: string, fn: () => Promise<T>): Promise<T> {
  return store.run({ key, what, n: 0 }, fn);
}

/**
 * The key for the save that starts now, or null when the screen sent none.
 * It is made from the person, the screen's key, which save it is, what was sent, and the save's place in the
 * request (a request that makes two saves gets two keys). The same key with other content is another key.
 */
export function nextSaveKey(userId: string): string | null {
  const s = store.getStore();
  if (!s) return null;
  return sha256([userId, s.key, s.what, s.n++].join("|"));
}

/** Tests only (set by scripts/e2e/local/start.sh): refuse a save that arrives without a key. NEVER set on Vercel. */
export function saveKeyRequired(): boolean {
  return process.env.SF_REQUIRE_SAVE_KEY === "1";
}

/**
 * Every Server Action that saves is defined through this:
 *     export const saveCustomer = keyedAction(async function saveCustomer(id: string | null, fd: FormData) { ... });
 * The action itself is unchanged and is still called directly (the framework finds it as before). When the screen
 * added the key as an extra last value, that value is taken off here and the key is set while the action runs.
 * Called without a key (an older page, another server function), the action runs as it is.
 * Guard: scripts/check-save-key.mjs (npm run lint) fails on a saving action that is not defined this way.
 */
export function keyedAction<A extends unknown[], R>(action: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  const keyed = async (...all: unknown[]): Promise<R> => {
    const last = all[all.length - 1];
    const mark = last !== null && typeof last === "object" && Object.getPrototypeOf(last) === Object.prototype
      ? (last as Record<string, unknown>) : null;
    const key = mark && Object.keys(mark).length === 1 ? mark[SAVE_KEY_MARK] : null;
    if (typeof key !== "string" || !SCREEN_KEY.test(key)) return action(...(all as A));
    const args = all.slice(0, -1);
    // which save it is: the action's own id (given by the framework) and everything that was sent
    const id = String((keyed as { $$id?: unknown }).$$id ?? action.name);
    return withSaveKey(key, sha256(id + "|" + stableText(args)), () => action(...(args as A)));
  };
  return keyed as (...args: A) => Promise<R>;
}
