import { env } from "./env";

/**
 * Staff app accounts must use the company email (boss rule, 2026-12-07; database guard in migration 0026).
 * Agents and order accounts may use any email. Safe to import in browser code.
 */
export const STAFF_EMAIL_DOMAIN = env.rootDomain;

export function isStaffEmail(email: string): boolean {
  const e = email.trim().toLowerCase();
  return e.split("@").length === 2 && !/\s/.test(e) && e.endsWith("@" + STAFF_EMAIL_DOMAIN) && e.length > STAFF_EMAIL_DOMAIN.length + 1;
}
