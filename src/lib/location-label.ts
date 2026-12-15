import "server-only";
import { getTranslations } from "next-intl/server";

/** A storage place ("freezer_1") in the reader's language (inventory.loc_*); a place typed by hand stays as typed. */
export async function locationLabels() {
  const t = await getTranslations("inventory");
  return (loc: unknown) => {
    const s = String(loc ?? "");
    return t.has(`loc_${s}`) ? t(`loc_${s}`) : s;
  };
}
