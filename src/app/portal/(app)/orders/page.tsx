import { getTranslations } from "next-intl/server";
import { OrdersList } from "@/components/portal/OrdersList";
import { PageHeader } from "@/components/ui/PageHeader";
export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("myOrders") };
}
export default async function OrdersPage() {
  const t = await getTranslations("nav");
  return <><PageHeader title={t("myOrders")} /><OrdersList /></>;
}
