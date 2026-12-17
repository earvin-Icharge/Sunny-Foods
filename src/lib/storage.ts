import "server-only";
import { randomUUID } from "node:crypto";
import { supabaseAdmin } from "./supabase/admin";
import { env } from "./env";

// Buckets: "product-photos" (public: product pictures only) and "private" (proofs, permits, backups...).
export const PUBLIC_BUCKET = "product-photos";
export const PRIVATE_BUCKET = "private";

const ALLOWED = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "application/json"];
const MAX_BYTES = 10 * 1024 * 1024;

export async function uploadFile(file: File | Blob, folder: string, opts: { public?: boolean; name?: string } = {}): Promise<string> {
  const type = (file as File).type || "application/octet-stream";
  if (!ALLOWED.includes(type)) throw new Error("This file type is not allowed. Use a photo (JPG/PNG) or PDF.");
  if (file.size > MAX_BYTES) throw new Error("File is too big (max 10 MB).");
  const ext = ((file as File).name?.split(".").pop() || type.split("/")[1] || "bin").toLowerCase().replace(/[^a-z0-9]/g, "");
  const path = `${folder}/${opts.name ?? randomUUID()}.${ext}`;
  const bucket = opts.public ? PUBLIC_BUCKET : PRIVATE_BUCKET;
  const { error } = await supabaseAdmin().storage.from(bucket).upload(path, file, { contentType: type, upsert: true });
  if (error) throw new Error("Upload failed: " + error.message);
  return opts.public ? `public:${path}` : path;
}

export async function uploadBuffer(buf: Buffer, path: string, contentType: string): Promise<string> {
  const { error } = await supabaseAdmin().storage.from(PRIVATE_BUCKET).upload(path, buf, { contentType, upsert: true });
  if (error) throw new Error("Upload failed: " + error.message);
  return path;
}

/** URL to show a stored file. Public product photos: CDN URL. Private files: signed link valid 1 hour. */
export async function fileUrl(path: string | null | undefined): Promise<string | null> {
  if (!path) return null;
  if (path.startsWith("public:")) return publicUrl(path);
  const { data } = await supabaseAdmin().storage.from(PRIVATE_BUCKET).createSignedUrl(path, 3600);
  return data?.signedUrl ?? null;
}

/** Short-lived link to one private file; null when the file is not there. */
export async function signedUrl(path: string, seconds = 60): Promise<string | null> {
  const { data, error } = await supabaseAdmin().storage.from(PRIVATE_BUCKET).createSignedUrl(path, seconds);
  return error ? null : data?.signedUrl ?? null;
}

/** One-time link the browser uses to send ONE file straight into private storage (not through the app server). */
export async function signedUploadUrl(path: string): Promise<string> {
  const { data, error } = await supabaseAdmin().storage.from(PRIVATE_BUCKET).createSignedUploadUrl(path);
  if (error || !data?.signedUrl) throw new Error("Upload could not start: " + (error?.message ?? "no link"));
  return data.signedUrl;
}

/**
 * One-time ticket the browser uses to send ONE picture straight into the public picture storage (not through the
 * app server, which takes 4.5 MB at most per save; lesson L-031). The server checks the stored file afterwards.
 */
export async function signedPublicUpload(path: string): Promise<{ bucket: string; path: string; token: string }> {
  const { data, error } = await supabaseAdmin().storage.from(PUBLIC_BUCKET).createSignedUploadUrl(path);
  if (error || !data?.token) throw new Error("Upload could not start: " + (error?.message ?? "no link"));
  return { bucket: PUBLIC_BUCKET, path, token: data.token };
}

/** Removes public pictures (used when a picture that arrived breaks the rules). Errors are logged, not hidden. */
export async function removePublicFiles(paths: string[]): Promise<void> {
  const { error } = await supabaseAdmin().storage.from(PUBLIC_BUCKET).remove(paths);
  if (error) console.error("removePublicFiles failed", paths, error.message);
}

/** Removes private files (used when a file that arrived breaks the rules). Errors are logged, not hidden. */
export async function removePrivateFiles(paths: string[]): Promise<void> {
  const { error } = await supabaseAdmin().storage.from(PRIVATE_BUCKET).remove(paths);
  if (error) console.error("removePrivateFiles failed", paths, error.message);
}

export function publicUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  const p = path.replace(/^public:/, "");
  return `${env.supabaseUrl}/storage/v1/object/public/${PUBLIC_BUCKET}/${p}`;
}
