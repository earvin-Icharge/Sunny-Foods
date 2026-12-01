import { AppDownloads } from "@/components/apps/AppDownloads";

export const metadata = { title: "Android app" };
export const dynamic = "force-dynamic";
export default function Page() {
  return <AppDownloads area="internal" />;
}
