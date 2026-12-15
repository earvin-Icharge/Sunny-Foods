import { LegalPage } from "@/components/legal/LegalPage";
import { getTranslations } from "next-intl/server";
export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("privacy") };
}
export default function Page() { return <LegalPage kind="privacy" />; }
