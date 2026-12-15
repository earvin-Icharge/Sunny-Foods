import { env } from "./env";

/**
 * Staff app accounts use the company email (boss rule, 2026-12-07). Safe to import in browser code:
 * it only names the domain for hints and messages. Whether an address is accepted is decided by the
 * database alone (app.is_staff_email; see staff-email-check.ts).
 */
export const STAFF_EMAIL_DOMAIN = env.rootDomain;
