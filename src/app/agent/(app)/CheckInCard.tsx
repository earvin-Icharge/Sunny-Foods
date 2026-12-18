"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useAction } from "@/components/ui/useAction";
import { agentCheck } from "./checkin-actions";
import { send } from "@/lib/send";

export type CheckLine = { id: string; inTime: string; outTime: string | null };
type GeoFail = "unsupported" | "denied" | "unavailable" | "timeout";
type Place = { lat: number; lng: number; accuracy: number | null };

/** An answer this exact (in metres) is a GPS answer: take it at once. */
const EXACT_M = 25;
/** Otherwise keep listening this long and save the most exact answer heard. */
const LISTEN_MS = 12000;
/** No answer at all after this long = "took too long". */
const GIVE_UP_MS = 20000;

/**
 * Ask the phone for its location and keep the MOST EXACT answer, not the first one.
 * A phone answers first with a rough place from Wi-Fi or the mobile network (often 50 m to 2 km off);
 * the exact GPS answer follows a few seconds later. So we listen: an exact answer (25 m or better) is taken
 * at once, otherwise the best answer after 12 seconds is used. `heard` is told how exact the best answer is so far.
 * Each kind of failure has its own message; a failure counts only while there is no answer yet.
 */
function locate(heard: (accuracy: number | null) => void): Promise<Place> {
  return new Promise((resolve, reject: (why: GeoFail) => void) => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator) || !window.isSecureContext) return reject("unsupported");
    let best: Place | null = null;
    let listened = false;          // the 12 seconds are over
    let done = false;
    let watchId: number | null = null;
    let listenTimer: ReturnType<typeof setTimeout> | null = null;
    let giveUpTimer: ReturnType<typeof setTimeout> | null = null;
    const finish = (why: GeoFail) => {
      if (done) return;
      done = true;
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      if (listenTimer) clearTimeout(listenTimer);
      if (giveUpTimer) clearTimeout(giveUpTimer);
      if (best) resolve(best); else reject(why);
    };
    watchId = navigator.geolocation.watchPosition(
      (p) => {
        if (done) return;
        const accuracy = Number.isFinite(p.coords.accuracy) ? p.coords.accuracy : null;
        const better = !best || (accuracy !== null && (best.accuracy === null || accuracy < best.accuracy));
        if (better) {
          best = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy };
          heard(accuracy);
        }
        if (listened || (accuracy !== null && accuracy <= EXACT_M)) finish("timeout");
      },
      (e) => { if (!best) finish(e.code === e.PERMISSION_DENIED ? "denied" : e.code === e.TIMEOUT ? "timeout" : "unavailable"); },
      { enableHighAccuracy: true, timeout: GIVE_UP_MS, maximumAge: 0 },
    );
    listenTimer = setTimeout(() => { listened = true; if (best) finish("timeout"); }, LISTEN_MS);
    giveUpTimer = setTimeout(() => finish("timeout"), GIVE_UP_MS);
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
  const [live, setLive] = useState<number | null>(null);   // how exact the best answer is so far (metres), while locating
  const [fail, setFail] = useState<GeoFail | null>(null);
  const open = lines.find((l) => !l.outTime) ?? null;
  const kind = open ? "out" : "in";
  const busy = locating || pending;

  async function tap() {
    if (busy) return;
    setFail(null);
    setLive(null);
    setLocating(true);
    let place: Place;
    try {
      place = await locate((m) => setLive(m === null ? null : Math.round(m)));
    } catch (why) {
      setFail(why as GeoFail);
      return;
    } finally {
      setLocating(false);
      setLive(null);
    }
    run(() => send(agentCheck, kind, place.lat, place.lng, place.accuracy), { success: t(kind === "in" ? "doneIn" : "doneOut") });
  }

  return (
    <section className="card mt-4" data-checkin-state={open ? "in" : "out"}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-bold">📍 {t("title")}</h2>
          <p className={`text-sm font-semibold ${open ? "text-st-ok" : "text-brown/70"}`}>{open ? t("sinceIn", { time: open.inTime }) : t("notIn")}</p>
        </div>
        <button type="button" data-checkin-btn={kind} data-checkin-live={locating && live !== null ? live : undefined} className={open ? "btn-secondary" : "btn-primary"} disabled={busy} onClick={tap}>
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
