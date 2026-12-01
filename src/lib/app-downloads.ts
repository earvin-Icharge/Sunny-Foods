import "server-only";
import { supabaseAdmin } from "./supabase/admin";
import { env } from "./env";

/**
 * The three Android apps (built by .github/workflows/android-apk.yml) are kept in the
 * public storage bucket "apps" under android/, with android/latest.json naming the
 * newest file of each. File names carry the version (SunnyFoods-Staff-1.0.42.apk), so
 * phones never mix up an old download with a new one.
 */
export const APPS_BUCKET = "apps";
export const APP_KEYS = ["staff", "order", "agent"] as const;
export type AppKey = (typeof APP_KEYS)[number];
export const APP_FILE_PREFIX: Record<AppKey, string> = { staff: "SunnyFoods-Staff", order: "SunnyFoods-Order", agent: "SunnyFoods-Agent" };
export const APK_NAME = /^SunnyFoods-(Staff|Order|Agent)-(\d{1,3}\.\d{1,3}\.\d{1,6})\.apk$/;
export const LATEST_PATH = "android/latest.json";

export type AppFile = { file: string; size: number; sha256: string };
export type Latest = { version: string; date: string; commit: string; apps: Partial<Record<AppKey, AppFile>> };

export function isAppKey(x: unknown): x is AppKey {
  return typeof x === "string" && (APP_KEYS as readonly string[]).includes(x);
}

/** Public download address of one stored APK. */
export function appFileUrl(file: string): string {
  return `${env.supabaseUrl}/storage/v1/object/public/${APPS_BUCKET}/android/${encodeURIComponent(file)}`;
}

/** Newest version of each app, or null before the first upload (or if storage cannot be reached). */
export async function readLatest(): Promise<Latest | null> {
  try {
    const { data, error } = await supabaseAdmin().storage.from(APPS_BUCKET).download(LATEST_PATH);
    if (error || !data) return null;
    const j = JSON.parse(await data.text()) as Latest;
    return j && typeof j.version === "string" && j.apps && typeof j.apps === "object" ? j : null;
  } catch (e) {
    console.error("readLatest failed", e);
    return null;
  }
}
