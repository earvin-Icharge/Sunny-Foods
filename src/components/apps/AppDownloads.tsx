import Image from "next/image";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { AuthHeader } from "@/components/auth/AuthHeader";
import { appFileUrl, readLatest, type AppKey } from "@/lib/app-downloads";
import { AREAS, type Area } from "@/lib/areas";
import { date } from "@/lib/format";
import { InstalledVersion } from "./InstalledVersion";

const APP_NAME: Record<AppKey, string> = { staff: AREAS.internal.appName, order: AREAS.portal.appName, agent: AREAS.agent.appName };
const APP_ID: Record<AppKey, string> = { staff: "ph.com.sunnyfoods.staff", order: "ph.com.sunnyfoods.order", agent: "ph.com.sunnyfoods.agent" };
/** Which apps each area's download page offers (staff can hand out all three). */
const OFFER: Record<Area, AppKey[]> = { internal: ["staff", "order", "agent"], portal: ["order"], agent: ["agent", "order"] };

/** Public page: download the Android app(s), with version, date and install steps. */
export async function AppDownloads({ area }: { area: Area }) {
  const t = await getTranslations("download");
  const locale = await getLocale();
  const latest = await readLatest();
  const prefix = AREAS[area].prefix;

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col gap-5 p-6">
      <AuthHeader />
      <div className="card grid gap-2">
        <h1 className="text-2xl font-bold">{t("title")}</h1>
        <p className="text-brown/80">{t("intro")}</p>
      </div>

      {OFFER[area].map((app) => {
        const f = latest?.apps[app];
        return (
          <section key={app} className="card grid gap-3">
            <div className="flex items-center gap-3">
              <Image src={`/icons/app-${app}.png`} alt="" width={64} height={64} className="size-16 shrink-0 rounded-2xl shadow-sm" />
              <div className="min-w-0">
                <h2 className="text-lg font-bold">{APP_NAME[app]}</h2>
                <p className="text-sm text-brown/70">{t(`for_${app}`)}</p>
              </div>
            </div>
            {f && latest ? (
              <>
                <p className="text-sm text-brown/80">
                  {t("versionLine", { version: latest.version, date: date(latest.date, locale), size: (f.size / 1048576).toFixed(1) })}
                </p>
                <InstalledVersion appId={APP_ID[app]} latest={latest.version} />
                <a href={appFileUrl(f.file)} download={f.file} className="btn-primary text-center">{t("download")}</a>
              </>
            ) : (
              <p className="rounded-lg bg-st-packing/10 p-3 text-sm text-st-packing">{t("notReady")}</p>
            )}
          </section>
        );
      })}

      <section className="card grid gap-2">
        <h2 className="font-bold">{t("howTitle")}</h2>
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>{t("how1")}</li>
          <li>{t("how2")}</li>
          <li>{t("how3")}</li>
        </ol>
        <p className="text-sm text-brown/70">{t("oldApp")}</p>
        <p className="text-sm text-brown/70">{t("iphone")}</p>
      </section>

      <p className="text-center text-sm">
        <Link href={`${prefix}/login`} className="font-semibold text-sunny underline">{t("useWebsite")}</Link>
      </p>
    </main>
  );
}
