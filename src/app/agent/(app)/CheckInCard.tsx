"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useAction } from "@/components/ui/useAction";
import { agentCheck } from "./checkin-actions";

export type CheckLine = { id: string; inTime: string; outTime: string | null };
type GeoFail = "unsupported" | "denied" | "unavailable" | "timeout";
type Place = { lat: number; lng: number; accuracy: number | null };

/** Ask the phone for its location once (20-second limit). Each kind of failure has its own message. */
function locate(): Promise<Place> {
  return new Promise((resolve, reject: (why: GeoFail) => void) => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator) || !window.isSecureContext) return reject("unsupported");
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: Number.isFinite(p.coords.accuracy) ? p.coords.accuracy : null }),
      (e) => reject(e.code === e.PERMISSION_DENIED ? "denied" : e.code === e.TIMEOUT ? "timeout" : "unavailable"),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
    );
  });
}

/**
 * Check in / check out (agent home page). The location is read only when the agent taps the button,
 * and saved with the time. The boss and HR see it (staff app > HR > Agent check-ins).
 */
export function CheckInCard({ lines }: { lines: CheckLine[] }) {
  const t = useTranslations("agentCheckin");
  const { run, pending } = useAction();
  const [locating, setLocating] = useState(false);
  const [fail, setFail] = useState<GeoFail | null>(null);
  const open = lines.find((l) => !l.outTime) ?? null;
  const kind = open ? "out" : "in";
  const busy = locating || pending;

  async function tap() {
    if (busy) return;
    setFail(null);
    setLocating(true);
    let place: Place;
    try {
      place = await locate();
    } catch (why) {
      setFail(why as GeoFail);
      return;
    } finally {
      setLocating(false);
    }
    run(() => agentCheck(kind, place.lat, place.lng, place.accuracy), { success: t(kind === "in" ? "doneIn" : "doneOut") });
  }

  return (
    <section className="card mt-4" data-checkin-state={open ? "in" : "out"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold">📍 {t("title")}</h2>
          <p className={`text-sm font-semibold ${open ? "text-st-ok" : "text-brown/70"}`}>{open ? t("sinceIn", { time: open.inTime }) : t("notIn")}</p>
        </div>
        <button type="button" data-checkin-btn={kind} className={open ? "btn-secondary" : "btn-primary"} disabled={busy} onClick={tap}>
          {locating ? t("locating") : pending ? t("saving") : t(kind === "in" ? "checkIn" : "checkOut")}
        </button>
      </div>
      {fail && <p role="alert" data-checkin-error={fail} className="mt-3 rounded-xl bg-st-problem/10 p-3 text-sm font-semibold text-st-problem">{t(`fail_${fail}`)}</p>}
      {lines.length > 0 && (
        <ul className="mt-3 grid gap-1 text-sm">
          {lines.map((l) => (
            <li key={l.id} data-checkin-line className="flex justify-between gap-3 rounded-lg bg-cream px-3 py-2">
              <span>{t("in")} {l.inTime}</span><span>{l.outTime ? `${t("out")} ${l.outTime}` : t("stillIn")}</span>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-xs text-brown/60">{t("privacyNote")}</p>
    </section>
  );
}
