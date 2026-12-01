"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";

type AppInfo = { id: string; version: string };
type Cap = { isNativePlatform?: () => boolean; Plugins?: { App?: { getInfo?: () => Promise<AppInfo> } } };

function older(a: string, b: string): boolean {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] ?? 0) !== (pb[i] ?? 0)) return (pa[i] ?? 0) < (pb[i] ?? 0);
  return false;
}

/** Inside the Android app: shows the version on this phone, and whether a newer one is ready. */
export function InstalledVersion({ appId, latest }: { appId: string; latest: string }) {
  const t = useTranslations("download");
  const [info, setInfo] = useState<AppInfo | null>(null);
  useEffect(() => {
    const cap = (window as unknown as { Capacitor?: Cap }).Capacitor;
    if (!cap?.isNativePlatform?.()) return;
    cap.Plugins?.App?.getInfo?.().then(setInfo).catch((e) => console.error("App.getInfo failed", e));
  }, []);
  if (!info || info.id !== appId) return null;
  const update = older(info.version, latest);
  return (
    <p className={`rounded-lg p-3 text-sm ${update ? "bg-st-packing/10 text-st-packing" : "bg-st-ok/10 text-st-ok"}`}>
      {t(update ? "updateReady" : "upToDate", { version: info.version })}
    </p>
  );
}
