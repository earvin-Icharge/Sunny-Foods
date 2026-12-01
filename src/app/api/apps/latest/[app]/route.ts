import { NextResponse } from "next/server";
import { appFileUrl, isAppKey, readLatest } from "@/lib/app-downloads";

/** Permanent link to the newest APK of one app (for messages and QR codes): /api/apps/latest/staff */
export async function GET(_req: Request, ctx: RouteContext<"/api/apps/latest/[app]">) {
  const { app } = await ctx.params;
  if (!isAppKey(app)) return NextResponse.json({ error: "Unknown app." }, { status: 404 });
  const latest = await readLatest();
  const file = latest?.apps[app]?.file;
  if (!file) return NextResponse.json({ error: "No Android app uploaded yet." }, { status: 404 });
  return NextResponse.redirect(appFileUrl(file), { status: 302, headers: { "cache-control": "no-store" } });
}
