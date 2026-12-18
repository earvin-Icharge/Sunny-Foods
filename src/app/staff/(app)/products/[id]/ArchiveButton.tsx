"use client";
import { useTranslations } from "next-intl";
import { useAction } from "@/components/ui/useAction";
import { setArchived } from "../actions";
import { send } from "@/lib/send";

export function ArchiveButton({ id, archived }: { id: string; archived: boolean }) {
  const t = useTranslations("products");
  const { run, pending } = useAction();
  return (
    <button className="btn-secondary btn-sm" data-archive={archived ? "off" : "on"} disabled={pending} onClick={() => run(() => send(setArchived, id, !archived), { undo: true })}>
      {archived ? t("unarchive") : t("archive")}
    </button>
  );
}
