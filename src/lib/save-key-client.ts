"use client";
import { stableText } from "./stable-text";

/**
 * The browser's side of "one key per save" (rule #67/#85): which key goes with which save.
 * Used by send() (Server Actions, src/lib/send.ts) and by api() (the order app's JSON API, src/lib/portal-client.ts).
 *
 * A key belongs to one try of one save:
 *   - an answer arrived (saved, or refused): the key is dropped, so the same thing saved again is a NEW save;
 *   - no answer arrived (connection lost): the key is kept for 2 minutes, so tapping again sends the SAME key and
 *     the server does not save it a second time. Kept for the browser tab, so it also holds after a page reload.
 */
const STORE = "sf:save-keys";
const KEEP_MS = 2 * 60 * 1000;
type Kept = { k: string; t: number };

const kept = new Map<string, Kept>();
let loaded = false;

function load() {
  if (loaded) return;
  loaded = true;
  try {
    const was = JSON.parse(sessionStorage.getItem(STORE) ?? "{}") as Record<string, Kept>;
    for (const [print, v] of Object.entries(was)) if (v && typeof v.k === "string" && typeof v.t === "number") kept.set(print, v);
  } catch {
    // no tab storage (private mode): the keys are kept in memory only, which still covers a second tap
  }
}

function store() {
  try {
    sessionStorage.setItem(STORE, JSON.stringify(Object.fromEntries(kept)));
  } catch {
    // no tab storage: see load()
  }
}

function uuid(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));   // pages opened without https have no randomUUID
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** A short fingerprint of a text (not a secret; it only names a kept key). */
function short(text: string): string {
  const one = (seed: number) => {
    let a = 0xdeadbeef ^ seed, b = 0x41c6ce57 ^ seed;
    for (let i = 0; i < text.length; i++) {
      const c = text.charCodeAt(i);
      a = Math.imul(a ^ c, 2654435761);
      b = Math.imul(b ^ c, 1597334677);
    }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  };
  return one(1) + one(2);
}

/** Which save is this? The page and everything that is sent. */
export function saveFingerprint(sent: unknown): string {
  return short(location.pathname + "|" + stableText(sent, true));
}

/** The key for this save: the kept one when the last try got no answer, otherwise a new one. */
export function saveKeyFor(print: string): string {
  load();
  const now = Date.now();
  for (const [p, v] of kept) if (now - v.t > KEEP_MS) kept.delete(p);
  let e = kept.get(print);
  if (!e) {
    e = { k: uuid(), t: now };
    kept.set(print, e);
  }
  store();
  return e.k;
}

/** An answer arrived: the next save of the same thing is a new save. */
export function saveAnswered(print: string) {
  kept.delete(print);
  store();
}

/** No answer arrived: keep the key 2 more minutes for the next try. */
export function saveUnanswered(print: string) {
  const e = kept.get(print);
  if (e) e.t = Date.now();
  store();
}
