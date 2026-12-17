"use client";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";

/**
 * A button that asks "are you sure?" in the app's own box before it acts (G14, rule #119: the browser's own
 * yes/no box can fail inside the Android app). The box opens over the whole screen (portal to the page body,
 * lesson OH-002). Its OK button repeats the button's own words; Cancel, Escape or a tap outside closes it.
 * `skip`: act at once without asking (e.g. "Unarchive" needs no question).
 * `disabled`: the screen's "saving" flag. After OK the box STAYS where it is, switched off, until the save has ended.
 * It must not vanish under the finger: on a phone the box sits over the bottom menu, and the second tap of a double
 * tap opened another page (found 2026-12-17; guards: t32, t33, t53, scripts/check-double-tap.mjs).
 */
export function ConfirmButton({ message, onConfirm, skip, className, disabled, testId, children }: {
  message: string; onConfirm: () => void; skip?: boolean; className?: string; disabled?: boolean; testId?: string; children: ReactNode;
}) {
  const t = useTranslations("common");
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(false);   // OK was tapped; the box waits for the save to end
  // OK and the "saving" flag arrive in the same screen update, so: OK tapped and nothing is being saved = the save
  // has ended (or none was started). Close the box now.
  if (sent && !disabled) { setSent(false); setOpen(false); }
  useEffect(() => {
    if (!open || sent) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, sent]);
  return (
    <>
      <button type="button" data-confirm-button={testId} className={className} disabled={disabled}
        onClick={() => (skip ? onConfirm() : setOpen(true))}>{children}</button>
      {open && createPortal(
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={() => { if (!sent) setOpen(false); }}>
          <div data-confirm-box role="dialog" aria-modal="true" className="card w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <p className="text-base">{message}</p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" data-confirm-cancel className="btn-ghost" disabled={sent} onClick={() => setOpen(false)} autoFocus>{t("cancel")}</button>
              <button type="button" data-confirm-ok className="btn-primary" disabled={disabled || sent}
                onClick={() => { setSent(true); onConfirm(); }}>{children}</button>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
