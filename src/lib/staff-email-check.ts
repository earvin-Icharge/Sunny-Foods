import "server-only";
import { asSystem, type Tx } from "./db";

/**
 * May this address hold a staff account? Asks the database, the one judge (app.is_staff_email):
 * the company domain (migration 0026) or a single outside address the boss had listed (migration 0027).
 * Agents and order accounts may use any email and never come here.
 */
export async function isStaffEmail(email: string, tx?: Tx): Promise<boolean> {
  const ask = async (t: Tx) => { const [r] = await t`select app.is_staff_email(${email}) as ok`; return r?.ok === true; };
  return tx ? ask(tx) : asSystem(ask);
}
