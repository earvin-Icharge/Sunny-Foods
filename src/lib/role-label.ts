import "server-only";
import { getTranslations } from "next-intl/server";
import en from "../../messages/en/roles.json";

const BUILT_IN: Record<string, string> = en;

/**
 * A role's name in the person's language (L-048: no English left when Chinese is chosen).
 * Built-in roles keep their name in app.roles (English) and get it from messages/<language>/roles.json,
 * as long as the boss has not renamed them in Master Control; a name the boss typed (or a role he made)
 * is shown exactly as he typed it.
 */
export async function roleLabeler() {
  const t = await getTranslations("roles");
  return (key: unknown, name: unknown): string => {
    const k = String(key ?? ""), n = String(name ?? "");
    return BUILT_IN[k] !== undefined && n === BUILT_IN[k] && t.has(k) ? t(k) : n;
  };
}
