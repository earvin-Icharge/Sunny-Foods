"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useAction } from "@/components/ui/useAction";
import { qty as fmt } from "@/lib/format";
import { send } from "@/lib/send";
import { decidePackaging, requestPackaging, type PackagingLine } from "@/app/staff/(app)/packaging/actions";

/** A material line as the screens show it (the name is already in the reader's language). */
export type PkLine = { material_id: string; amount: number; per_packs: number; name: string; unit: string };
export type PkChange = { id: string; to_standard: boolean; note: string | null; lines: PkLine[]; requestedBy: string | null; decidedBy: string | null; when: string } | null;
export type PkMaterial = { id: string; name: string; unit: string };
export type PkSource = "standard" | "customer" | "order";

/** How many of a material one order line needs: ceil(packs × amount ÷ packs it is for), as the database works it out. */
export function neededFor(packs: number, l: { amount: number; per_packs: number }) {
  return Math.ceil(Math.round((packs * l.amount / l.per_packs) * 1000) / 1000);
}

export function SourceBadge({ source }: { source: PkSource }) {
  const t = useTranslations("packaging");
  const tone = source === "order" ? "bg-st-problem/15 text-st-problem" : source === "customer" ? "bg-gold/30 text-brown" : "bg-brown/10 text-brown/70";
  return <span data-pk-badge={source} className={`rounded px-2 py-0.5 text-xs font-bold ${tone}`}>
    {source === "order" ? `${t("changed")} · ${t("thisOrderOnly")}` : source === "customer" ? t("customer") : t("standard")}</span>;
}

export function PkLines({ lines, packs }: { lines: PkLine[]; packs?: number | null }) {
  const t = useTranslations("packaging");
  if (lines.length === 0) return <p className="text-sm text-brown/60">{t("noMaterials")}</p>;
  return (
    <ul className="grid gap-0.5 text-sm">
      {lines.map((l) => (
        <li key={l.material_id} data-pk-line={l.material_id}>
          • {t("line", { amount: fmt(l.amount), name: l.name, per: l.per_packs })}
          {packs ? <b data-pk-needed={neededFor(packs, l)}> — {t("needed", { n: neededFor(packs, l) })} {l.unit}</b> : null}
        </li>
      ))}
    </ul>
  );
}

/** A change that waits for the boss: what was asked, by whom, and (for the boss) Approve / Reject. */
export function PendingBox({ change, canDecide, help, packs }: { change: NonNullable<PkChange>; canDecide: boolean; help: string; packs?: number | null }) {
  const t = useTranslations("packaging");
  const { run, pending } = useAction();
  return (
    <div data-pk-pending={change.id} className="grid gap-2 rounded-lg border-2 border-dashed border-gold bg-gold/10 p-2">
      <b className="text-sm">⏳ {t("waits")}{change.requestedBy ? ` · ${t("askedBy", { who: change.requestedBy })}` : ""}</b>
      <div className="text-sm"><span className="font-semibold">{t("asked")}:</span> {change.to_standard ? <span data-pk-asked-standard>{t("toStandardAsked")}</span> : null}</div>
      {!change.to_standard && <PkLines lines={change.lines} packs={packs} />}
      {!change.to_standard && change.note ? <p className="text-sm"><b>{t("note")}:</b> {change.note}</p> : null}
      {canDecide ? (
        <div className="flex flex-wrap gap-2">
          <button type="button" data-pk-approve className="btn-primary btn-sm" disabled={pending}
            onClick={() => run(() => send(decidePackaging, change.id, true), { success: t("approvedMsg") })}>✓ {t("approve")}</button>
          <button type="button" data-pk-reject className="btn-secondary btn-sm" disabled={pending}
            onClick={() => run(() => send(decidePackaging, change.id, false), { success: t("rejectedMsg") })}>{t("reject")}</button>
        </div>
      ) : <p data-pk-boss-only className="text-sm font-semibold text-st-problem">{help}</p>}
    </div>
  );
}

type Row = { key: number; material_id: string; amount: string; per_packs: string };

/**
 * The packaging of one product: in use now, who changed it, what waits for the boss, and the form to change it.
 * kind "order": this order only (packs = the quantity ordered); kind "customer": the customer's usual packaging.
 */
export function PackagingBlock(p: {
  kind: "customer" | "order"; customerId: string; productId: string; orderId: string | null; productName: string; packs?: number | null;
  source: PkSource; note: string | null; lines: PkLine[]; change: PkChange; pending: PkChange; otherPending?: PkChange;
  materials: PkMaterial[]; canEdit: boolean; isBoss: boolean; canDecideOther?: boolean; startOpen?: boolean; onClose?: () => void;
}) {
  const t = useTranslations("packaging");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const start = p.pending && !p.pending.to_standard ? p.pending : null;
  const first = (start?.lines ?? p.lines).map((l, k) => ({ key: k, material_id: l.material_id, amount: String(l.amount), per_packs: String(l.per_packs) }));
  const [open, setOpen] = useState(Boolean(p.startOpen));
  const [rows, setRows] = useState<Row[]>(first);
  const [note, setNote] = useState(start?.note ?? p.note ?? "");
  const [next, setNext] = useState(first.length);
  const mine = p.kind === "order" ? "order" : "customer";
  const success = p.isBoss ? t("savedMsg") : t("sentMsg");

  function save(standard: boolean) {
    const lines: PackagingLine[] = rows.map((r) => ({ material_id: r.material_id, amount: r.amount, per_packs: r.per_packs }));
    run(() => send(requestPackaging, { kind: p.kind, customerId: p.customerId, productId: p.productId, orderId: p.orderId, standard, lines, note }),
      { success, onDone: () => { setOpen(false); p.onClose?.(); } });
  }
  const used = new Set(rows.map((r) => r.material_id));

  return (
    <div data-packaging={p.productId} data-pk-source={p.source} className="grid gap-2 rounded-xl bg-cream-light p-3">
      <div className="flex flex-wrap items-center gap-2">
        <b className="min-w-0 flex-1">{p.productName}{p.packs ? <span className="font-normal text-brown/60"> × {fmt(p.packs)}</span> : null}</b>
        <SourceBadge source={p.source} />
      </div>
      <PkLines lines={p.lines} packs={p.packs} />
      {p.note ? <p data-pk-note-shown className="text-sm"><b>{t("note")}:</b> {p.note}</p> : null}
      {p.change && p.source === mine && p.change.requestedBy ? (
        <p className="text-xs text-brown/60">{t("changedBy", { who: p.change.requestedBy })}
          {p.change.decidedBy && p.change.decidedBy !== p.change.requestedBy ? ` · ${t("approvedBy", { who: p.change.decidedBy })}` : ""} · {p.change.when}</p>
      ) : null}
      {p.pending && <PendingBox change={p.pending} canDecide={p.isBoss} packs={p.packs} help={p.kind === "order" ? t("waitsOrder") : t("waitsUsual")} />}
      {p.otherPending && <PendingBox change={p.otherPending} canDecide={Boolean(p.canDecideOther)} packs={p.packs} help={t("waitsUsual")} />}

      {p.canEdit && !open && (
        <div className="flex flex-wrap gap-2">
          <button type="button" data-pk-edit className="btn-secondary btn-sm" onClick={() => setOpen(true)}>✏️ {t("change")}</button>
          {p.source === mine && (
            <button type="button" data-pk-standard className="btn-ghost btn-sm" disabled={pending} onClick={() => save(true)}>
              ↺ {p.kind === "order" ? t("backToUsual") : t("backToStandard")}</button>
          )}
        </div>
      )}
      {p.canEdit && open && (
        <div data-pk-form className="grid gap-2 rounded-lg border border-brown/15 bg-white p-2">
          {rows.map((r) => (
            <div key={r.key} data-pk-row className="flex flex-wrap items-end gap-2">
              <label className="grid min-w-0 flex-1 basis-44 gap-1 text-xs font-semibold">
                <span className="sr-only">{t("chooseMaterial")}</span>
                <select data-pk-material className="input" value={r.material_id}
                  onChange={(e) => setRows((x) => x.map((y) => y.key === r.key ? { ...y, material_id: e.target.value } : y))}>
                  <option value="">{t("chooseMaterial")}</option>
                  {p.materials.filter((m) => m.id === r.material_id || !used.has(m.id)).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                </select>
              </label>
              <label className="grid w-24 gap-1 text-xs font-semibold">{t("amount")}
                <input data-pk-amount className="input" type="number" inputMode="decimal" min="0.001" step="any" value={r.amount}
                  onChange={(e) => setRows((x) => x.map((y) => y.key === r.key ? { ...y, amount: e.target.value } : y))} />
              </label>
              <label className="grid w-28 gap-1 text-xs font-semibold">{t("perPacks")}
                <input data-pk-per className="input" type="number" inputMode="numeric" min="1" step="1" value={r.per_packs}
                  onChange={(e) => setRows((x) => x.map((y) => y.key === r.key ? { ...y, per_packs: e.target.value } : y))} />
              </label>
              <button type="button" data-pk-remove className="btn-ghost btn-sm" aria-label={t("remove")}
                onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))}>✕</button>
            </div>
          ))}
          {rows.length < 20 && (
            <button type="button" data-pk-add className="btn-ghost btn-sm justify-self-start"
              onClick={() => { setRows((x) => [...x, { key: next, material_id: "", amount: "1", per_packs: "1" }]); setNext((n) => n + 1); }}>+ {t("addMaterial")}</button>
          )}
          <label className="grid gap-1 text-sm font-semibold">{t("note")}
            <textarea data-pk-note className="input min-h-16" maxLength={500} value={note} placeholder={t("notePlaceholder")} onChange={(e) => setNote(e.target.value)} />
          </label>
          <div className="flex flex-wrap justify-end gap-2">
            <button type="button" className="btn-ghost" disabled={pending} onClick={() => { setOpen(false); setRows(first); setNote(start?.note ?? p.note ?? ""); p.onClose?.(); }}>{tc("cancel")}</button>
            <button type="button" data-pk-save className="btn-primary" disabled={pending} onClick={() => save(false)}>{pending ? "…" : t("save")}</button>
          </div>
        </div>
      )}
    </div>
  );
}
