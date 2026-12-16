"use client";
import { createBrowserClient } from "@supabase/ssr";
import { env } from "../env";

// Browser client: login/logout and live notifications only (publishable key).
let client: ReturnType<typeof createBrowserClient> | null = null;
export function supabaseBrowser() {
  if (!client) client = createBrowserClient(env.supabaseUrl, env.publishableKey);
  return client;
}

/**
 * The browser client for LIVE changes (the bell, the orders list), ready only once the live connection carries
 * the person's login; null when this browser holds no login (the caller's timed check then does the work alone).
 *
 * Why: channel.subscribe() joins at once with whatever login the connection holds at that moment. Called while
 * the page is still opening, that is none yet, so the join is anonymous, and the database refuses an anonymous
 * request for app.notifications ("invalid column for filter user_id", 67 times a day in the database log,
 * 2026-12-16). So: load the login into the connection FIRST, then join.
 */
export async function liveClient() {
  const sb = supabaseBrowser();
  const { data, error } = await sb.auth.getSession();
  if (error) console.error("Live updates: the login could not be read", error);
  if (!data.session) return null;
  await sb.realtime.setAuth();
  return sb;
}

