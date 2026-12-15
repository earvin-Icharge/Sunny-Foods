import { requirePerm } from "@/lib/auth";
import { DeliveryReceipt } from "@/components/orders/DeliveryReceipt";
import { getTranslations } from "next-intl/server";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("pickingList") };
}

export default async function Page({ params }: PageProps<"/staff/orders/[id]/picking">) {
  const { id } = await params;
  const user = await requirePerm("internal", "orders");
  return <DeliveryReceipt user={user} orderId={id} kind="picking" />;
}
