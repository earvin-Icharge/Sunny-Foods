import { AppDownloads } from "@/components/apps/AppDownloads";
import { getTranslations } from "next-intl/server";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("androidApp") };
}
export const dynamic = "force-dynamic";
export default function Page() {
  return <AppDownloads area="internal" />;
}
