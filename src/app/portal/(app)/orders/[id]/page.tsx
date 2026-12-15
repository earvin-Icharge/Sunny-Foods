import Link from "next/link";
import { OrderDetailView } from "@/components/portal/OrderDetailView";
import { getTranslations } from "next-intl/server";
export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("order") };
}
export default async function OrderPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const tc = await getTranslations("common");
  return (
    <>
      <Link href="/portal/orders" className="mb-2 inline-block text-sm font-semibold text-sunny">← {tc("back")}</Link>
      <OrderDetailView id={id} placed={sp.placed === "1"} />
    </>
  );
}
