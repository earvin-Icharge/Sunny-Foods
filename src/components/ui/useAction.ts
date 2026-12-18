"use client";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useToast } from "./Toast";
import type { ActionResult } from "@/lib/actions";

/**
 * Call a Server Action, show a toast (with Undo when possible), refresh the page.
 * ALWAYS send a save with its key: run(() => send(saveSomething, a, b)) (src/lib/send.ts; rule #67/#85).
 * When no answer arrives (connection lost), send() answers a refused save with the "no internet connection"
 * message: the screen stays as it is, and tapping again does not save twice.
 */
export function useAction() {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const toast = useToast();
  const t = useTranslations("common");
  // One save at a time per screen part (rule #67/#85): a second tap while a save is on its way does nothing,
  // also on a button that was not switched off. Guards: scripts/check-double-tap.mjs, scripts/e2e/t53.
  const saving = useRef(false);
  function run<T>(fn: () => Promise<ActionResult<T>>, opts: { success?: string; undo?: boolean; onDone?: (data: T) => void; refresh?: boolean } = {}) {
    if (saving.current) return;
    saving.current = true;
    setError(null);
    start(async () => {
      let r: ActionResult<T>;
      try { r = await fn(); } finally { saving.current = false; }
      if (!r.ok) {
        setError(r.error);
        toast.show(r.error, "error");
        return;
      }
      toast.show(opts.success ?? t("saved"), "ok", opts.undo ? r.auditId : undefined);
      if (opts.refresh !== false) router.refresh();
      opts.onDone?.(r.data);
    });
  }
  /**
   * For <form onSubmit={submit((fd) => send(saveSomething, fd), opts)}>: sends the form and empties it only after a save
   * that worked. NEVER give a form a function in `action`: React then empties the form after every try, so a refused
   * save loses everything the person typed (gap G12; guard: scripts/check-app-guards.mjs).
   */
  function submit<T>(fn: (fd: FormData) => Promise<ActionResult<T>>, opts: { success?: string; undo?: boolean; onDone?: (data: T) => void; refresh?: boolean } = {}) {
    return (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const form = e.currentTarget;
      const fd = new FormData(form);
      // the button that was tapped counts as a field too (as it does for a plain form)
      const button = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
      if (button?.name) fd.append(button.name, button.value);
      run(() => fn(fd), { ...opts, onDone: (d) => { form.reset(); opts.onDone?.(d); } });
    };
  }
  return { run, submit, pending, error };
}
