"use client";
import { useTranslations } from "next-intl";
import { useAction } from "@/components/ui/useAction";
import { setOwnRecord } from "@/app/actions/own-record";
import { send } from "@/lib/send";

/** Link / unlink button of the boss's own agent or customer record (double-tap safe: off while saving). */
export function OwnRecordButton({ kind, recordId, mine }: { kind: "agent" | "customer"; recordId: string; mine: boolean }) {
  const t = useTranslations("bossApps");
  const { run, pending } = useAction();
  return (
    <button type="button" data-own-record={mine ? "remove" : "use"} className={mine ? "btn-secondary btn-sm" : "btn-primary btn-sm"} disabled={pending}
      onClick={() => run(() => send(setOwnRecord, kind, recordId, !mine), { success: t(mine ? "removed" : "linked") })}>
      {mine ? t("remove") : t(`${kind}Use`)}
    </button>
  );
}
