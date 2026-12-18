"use client";
import { useTranslations } from "next-intl";
import { useAction } from "@/components/ui/useAction";
import { ConfirmButton } from "@/components/ui/ConfirmButton";
import { setArchived, setPaused } from "./actions";
import { send } from "@/lib/send";

export function PauseButton({ id, paused }: { id: string; paused: boolean }) {
  const t = useTranslations("vouchers");
  const { run, pending } = useAction();
  return <button className="btn-secondary btn-sm" disabled={pending} onClick={() => run(() => send(setPaused, id, !paused), { undo: true })}>{paused ? `▶ ${t("resume")}` : `⏸ ${t("pause")}`}</button>;
}

export function ArchiveVoucherButton({ id, archived }: { id: string; archived: boolean }) {
  const t = useTranslations("vouchers");
  const { run, pending } = useAction();
  return <ConfirmButton testId="archive" className="btn-secondary btn-sm" disabled={pending} skip={archived} message={t("archiveConfirm")}
    onConfirm={() => run(() => send(setArchived, id, !archived), { undo: true })}>{archived ? t("unarchive") : t("archive")}</ConfirmButton>;
}
