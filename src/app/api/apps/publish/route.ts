import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { APK_NAME, APP_FILE_PREFIX, APPS_BUCKET, LATEST_PATH, isAppKey, readLatest, type Latest } from "@/lib/app-downloads";
import { NotGithubBuild, verifyGithubBuild } from "@/lib/github-oidc";

/**
 * Called by GitHub's Android build after uploading (checked with GitHub's signed run token).
 * Checks every uploaded file really is in storage with the expected size, then makes it
 * the version the download page offers (android/latest.json).
 * Body: { version: "1.0.42", commit: "<sha>", files: [{ app, name, size, sha256 }] }
 */
export async function POST(request: Request) {
  try {
    await verifyGithubBuild(request);
  } catch (e) {
    const msg = e instanceof NotGithubBuild ? e.message : "Check failed.";
    return NextResponse.json({ error: msg }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as
    | { version?: unknown; commit?: unknown; files?: { app?: unknown; name?: unknown; size?: unknown; sha256?: unknown }[] }
    | null;
  const version = String(body?.version ?? "");
  const commit = String(body?.commit ?? "").slice(0, 40);
  const files = Array.isArray(body?.files) ? body.files : [];
  if (!/^\d{1,3}\.\d{1,3}\.\d{1,6}$/.test(version) || files.length < 1 || files.length > 3) {
    return NextResponse.json({ error: "Bad version or file list." }, { status: 400 });
  }

  const storage = supabaseAdmin().storage.from(APPS_BUCKET);
  const previous = await readLatest();
  const next: Latest = { version, date: new Date().toISOString(), commit, apps: { ...(previous?.apps ?? {}) } };
  for (const f of files) {
    const name = String(f.name ?? "");
    const m = APK_NAME.exec(name);
    if (!isAppKey(f.app) || !m || m[2] !== version || !name.startsWith(APP_FILE_PREFIX[f.app] + "-")) {
      return NextResponse.json({ error: `Bad file name: ${name.slice(0, 80)}` }, { status: 400 });
    }
    const sha256 = String(f.sha256 ?? "");
    if (!/^[0-9a-f]{64}$/.test(sha256)) return NextResponse.json({ error: `Bad checksum for ${name}` }, { status: 400 });
    // Read back: the file must exist in storage with the size GitHub built.
    const { data: found, error } = await storage.list("android", { search: name, limit: 5 });
    const obj = found?.find((o) => o.name === name);
    const size = Number((obj?.metadata as { size?: number } | undefined)?.size ?? -1);
    if (error || !obj || size !== Number(f.size)) {
      return NextResponse.json({ error: `${name} is not in storage with the right size (found ${size}).` }, { status: 409 });
    }
    next.apps[f.app] = { file: name, size, sha256 };
  }

  const { error } = await storage.upload(LATEST_PATH, JSON.stringify(next, null, 2), {
    upsert: true, contentType: "application/json", cacheControl: "60",
  });
  if (error) {
    console.error("latest.json upload failed", error);
    return NextResponse.json({ error: "Could not save latest.json: " + error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, latest: next });
}
