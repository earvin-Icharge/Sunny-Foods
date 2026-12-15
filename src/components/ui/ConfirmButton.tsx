"use client";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";

/**
 * A button that asks "are you sure?" in the app's own box before it acts (G14, rule #119: the browser's own
 * yes/no box can fail inside the Android app). The box opens over the whole screen (portal to the page body,
 * lesson OH-002). Its OK button repeats the button's own words; Cancel, Escape or a tap outside closes it.
 * `skip`: act at once without asking (e.g. "Unarchive" needs no question).
 */
export function ConfirmButton({ message, onConfirm, skip, className, disabled, testId, children }: {
  message: string; onConfirm: () => void; skip?: boolean; className?: string; disabled?: boolean; testId?: string; children: ReactNode;
}) {
  const t = useTranslations("common");
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return (
    <>
      <button type="button" data-confirm-button={testId} className={className} disabled={disabled}
        onClick={() => (skip ? onConfirm() : setOpen(true))}>{children}</button>
      {open && createPortal(
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={() => setOpen(false)}>
          <div data-confirm-box role="dialog" aria-modal="true" className="card w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <p className="text-base">{message}</p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" data-confirm-cancel className="btn-ghost" onClick={() => setOpen(false)} autoFocus>{t("cancel")}</button>
              <button type="button" data-confirm-ok className="btn-primary" disabled={disabled}
                onClick={() => { setOpen(false); onConfirm(); }}>{children}</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
