"use client";
import { useSyncExternalStore } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { isNativeApp } from "@/lib/portal-client";

const noSubscribe = () => () => {};

/** "Get the Android app" link for login pages; hidden when already inside the app. */
export function GetAppLink({ href }: { href: string }) {
  const t = useTranslations("download");
  // Server render: false (no window). In the browser: true only inside the Android app.
  const inApp = useSyncExternalStore(noSubscribe, isNativeApp, () => false);
  if (inApp) return null;
  return (
    <p className="text-center text-sm">
      <Link href={href} className="font-semibold text-sunny underline">📱 {t("getApp")}</Link>
    </p>
  );
}
