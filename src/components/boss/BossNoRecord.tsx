import { getTranslations } from "next-intl/server";
import { signOut } from "@/app/actions/common";
import { areaBase } from "@/lib/area-url";

/**
 * The boss opened the agent app or the order app with his boss login, but has not yet chosen
 * the agent / customer record he uses there: say so and give the steps (never a blank or "locked" page).
 */
export async function BossNoRecord({ area }: { area: "agent" | "portal" }) {
  const t = await getTranslations("bossApps");
  const tn = await getTranslations("nav");
  const ta = await getTranslations("agents");
  const k = area === "agent" ? "agent" : "customer";
  const menu = tn(area === "agent" ? "agents" : "customers");
  const staff = await areaBase("internal");
  return (
    <main data-boss-no-record={k} className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-2xl font-bold">{t(`${k}NoneTitle`)}</h1>
      <p className="text-brown/70">{t(`${k}NoneText`)}</p>
      <ol className="grid list-decimal gap-2 pl-5">
        <li>{t("step1", { menu })}</li>
        {area === "agent" && <li>{t("agentStepNew", { add: ta("add") })}</li>}
        <li>{t(`${k}StepOld`, { button: t(`${k}Use`) })}</li>
        <li>{t("stepBack")}</li>
      </ol>
      <a className="btn-primary" href={`${staff}/${area === "agent" ? "agents" : "customers"}`}>{t("openStaff", { menu })}</a>
      <form action={signOut.bind(null, area)}><button className="btn-secondary w-full">{t("signOut")}</button></form>
    </main>
  );
}
