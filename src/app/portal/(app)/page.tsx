import { CatalogView } from "@/components/portal/CatalogView";
import { getTranslations } from "next-intl/server";
export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("shop") };
}
export default function ShopPage() {
  return <CatalogView mode="portal" cartHref="/portal/cart" />;
}
