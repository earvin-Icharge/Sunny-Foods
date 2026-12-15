import "server-only";
import { randomInt } from "node:crypto";

/**
 * Temporary password for a new or reset agent / staff login, shown once on the boss's screen and copied by hand.
 * Easy to read and type (2026-12-15, Earvin: an agent's password lost a "_" when it was copied):
 * "Sf-" then 10 small letters and digits, without look-alikes (no i, l, o, 0, 1) and without "-" or "_".
 * Always at least one letter and one digit. About 50 bits of chance; it must be changed at first login.
 */
const LETTERS = "abcdefghjkmnpqrstuvwxyz";
const DIGITS = "23456789";
const ALL = LETTERS + DIGITS;
export const TEMP_PASSWORD_PATTERN = /^Sf-[a-hj-km-np-z2-9]{10}$/;

export function tempPassword(): string {
  for (;;) {
    let s = "";
    for (let i = 0; i < 10; i++) s += ALL[randomInt(ALL.length)];
    if (/[a-z]/.test(s) && /[2-9]/.test(s)) return "Sf-" + s;
  }
}
