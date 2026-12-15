import { TeamSignupForm } from "@/components/auth/TeamSignupForm";
import { getTranslations } from "next-intl/server";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("signUp") };
}
export default function Page() {
  return <TeamSignupForm area="internal" />;
}
