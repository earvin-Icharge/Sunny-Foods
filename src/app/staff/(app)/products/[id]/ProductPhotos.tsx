"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useAction } from "@/components/ui/useAction";
import { useToast } from "@/components/ui/Toast";
import { supabaseBrowser } from "@/lib/supabase/client";
import { addProductPhoto, chooseProductPhoto, startProductPhoto } from "../actions";
import { MAX_PHOTO_MB } from "../photos";
import { send } from "@/lib/send";

const SEND_TIMEOUT_MS = 120_000; // a slow phone line: give up with a message, never hang

/**
 * The saved photos of a product (migration 0042). One is shown to customers and staff ("In use"); the others stay
 * saved, so the boss can go back to an earlier one. A new photo goes from the browser straight to the photo
 * storage with a one-time ticket (never through the app server, lesson L-031); the server then checks what arrived.
 */
export function ProductPhotos({ productId, photos, canEdit }: {
  productId: string; canEdit: boolean; photos: { id: string; url: string; inUse: boolean }[];
}) {
  const t = useTranslations("products");
  const { run, pending } = useAction();
  const toast = useToast();
  const [sending, setSending] = useState(false);
  const busy = pending || sending;

  async function add(file: File) {
    setSending(true);
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const start = await send(startProductPhoto, productId, { type: file.type, size: file.size });
      if (!start.ok) { toast.show(start.error, "error"); return; }
      const { bucket, path, token } = start.data;
      const sent = await Promise.race([
        supabaseBrowser().storage.from(bucket).uploadToSignedUrl(path, token, file, { contentType: file.type }),
        new Promise<{ error: Error }>((done) => { timer = setTimeout(() => done({ error: new Error("timed out") }), SEND_TIMEOUT_MS); }),
      ]);
      if (sent.error) {
        console.error("Product photo: sending the file failed", sent.error);
        toast.show(t("photoSendFailed"), "error");
        return;
      }
      run(() => send(addProductPhoto, productId, path), { success: t("photoAdded"), undo: true });
    } catch (e) {
      console.error("Product photo: sending the file failed", e);
      toast.show(t("photoSendFailed"), "error");
    } finally {
      clearTimeout(timer);
      setSending(false);
    }
  }

  return (
    <div className="card" data-product-photos>
      {photos.length === 0 && <p className="text-brown/60" data-no-photo>{t("photosNone")}</p>}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {photos.map((p) => (
          <li key={p.id} data-photo={p.id} data-in-use={p.inUse ? "yes" : "no"}
            className={`rounded-xl border-2 p-2 ${p.inUse ? "border-sunny bg-sunny/10" : "border-brown/15 bg-white"}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p.url} alt="" className="aspect-square w-full rounded-lg object-cover" />
            {p.inUse
              ? <p className="mt-2 text-center text-sm font-bold text-sunny">✓ {t("photoInUse")}</p>
              : canEdit && (
                <button type="button" className="btn-secondary btn-sm mt-2 w-full" disabled={busy} data-use-photo
                  onClick={() => run(() => send(chooseProductPhoto, productId, p.id), { success: t("photoChanged"), undo: true })}>
                  {t("photoUse")}
                </button>
              )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <div className="mt-4">
          <label className={`btn-primary inline-flex cursor-pointer ${busy ? "pointer-events-none opacity-60" : ""}`}>
            {sending ? t("photoSending") : `+ ${t("photoAdd")}`}
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} data-add-photo
              onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void add(f); }} />
          </label>
          <p className="mt-2 text-sm text-brown/60">{t("photoAddHelp", { mb: MAX_PHOTO_MB })}</p>
        </div>
      )}
    </div>
  );
}
