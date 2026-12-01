import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { APK_NAME, APP_FILE_PREFIX, APPS_BUCKET, isAppKey } from "@/lib/app-downloads";
import { NotGithubBuild, verifyGithubBuild } from "@/lib/github-oidc";

/**
 * Called by GitHub's Android build only (checked with GitHub's signed run token):
 * returns one-time upload links for the new APK files in the "apps" bucket.
 * Body: { files: [{ app: "staff", name: "SunnyFoods-Staff-1.0.42.apk", size: 5123456 }] }
 */
export async function POST(request: Request) {
  try {
    await verifyGithubBuild(request);
  } catch (e) {
    const msg = e instanceof NotGithubBuild ? e.message : "Check failed.";
    return NextResponse.json({ error: msg }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as { files?: { app?: unknown; name?: unknown; size?: unknown }[] } | null;
  const files = Array.isArray(body?.files) ? body.files : [];
  if (files.length < 1 || files.length > 3) return NextResponse.json({ error: "Send 1 to 3 files." }, { status: 400 });

  const uploads = [];
  for (const f of files) {
    const name = String(f.name ?? "");
    if (!isAppKey(f.app) || !APK_NAME.test(name) || !name.startsWith(APP_FILE_PREFIX[f.app] + "-")) {
      return NextResponse.json({ error: `Bad file name: ${name.slice(0, 80)}` }, { status: 400 });
    }
    if (typeof f.size !== "number" || f.size < 100_000 || f.size > 100 * 1024 * 1024) {
      return NextResponse.json({ error: `Bad file size for ${name}` }, { status: 400 });
    }
    const path = `android/${name}`;
    const { data, error } = await supabaseAdmin().storage.from(APPS_BUCKET).createSignedUploadUrl(path, { upsert: true });
    if (error || !data) {
      console.error("createSignedUploadUrl failed", path, error);
      return NextResponse.json({ error: `Could not prepare upload for ${name}: ${error?.message ?? "no link"}` }, { status: 500 });
    }
    uploads.push({ app: f.app, name, signedUrl: data.signedUrl });
  }
  return NextResponse.json({ uploads });
}
