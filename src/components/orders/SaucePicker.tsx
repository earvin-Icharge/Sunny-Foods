"use client";
import { useTranslations } from "next-intl";
import { qty as fmtQty } from "@/lib/format";

export type SauceOption = { id: string; name: string; available: number | null };

/** Sauce packs sent as a list: only the sauces with a number above 0. */
export function sauceList(give: boolean, value: Record<string, number>, sauces: SauceOption[]) {
  if (!give) return [];
  return sauces.filter((s) => (value[s.id] ?? 0) > 0).map((s) => ({ product_id: s.id, qty: value[s.id] }));
}

/** Free sauce packs for one order: give or not, and how many packs of each sauce (staff app only). */
export function SaucePicker({ sauces, give, onGive, value, onChange }: {
  sauces: SauceOption[]; give: boolean; onGive: (v: boolean) => void;
  value: Record<string, number>; onChange: (id: string, n: number) => void;
}) {
  const t = useTranslations("orders");
  const total = sauceList(give, value, sauces).reduce((a, s) => a + s.qty, 0);
  const set = (id: string, n: number) => onChange(id, Math.max(0, Math.floor(Number.isFinite(n) ? n : 0)));
  const choice = (on: boolean) => `min-h-12 flex-1 rounded-xl px-4 py-2 font-semibold ring-1 ${give === on ? "bg-sunny text-white ring-sunny" : "bg-white text-brown ring-brown/20 hover:bg-cream"}`;
  return (
    <div data-sauce-picker data-sauce-on={give ? "yes" : "no"}>
      <p className="mb-3 text-sm text-brown/70">{t("sauceHelp")}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" data-sauce-give="no" aria-pressed={!give} className={choice(false)} onClick={() => onGive(false)}>{t("sauceNo")}</button>
        <button type="button" data-sauce-give="yes" aria-pressed={give} className={choice(true)} onClick={() => onGive(true)}>{t("sauceYes")}</button>
      </div>
      {give && (
        <>
          <ul className="mt-3 grid gap-2">
            {sauces.map((s) => {
              const q = value[s.id] ?? 0;
              const short = s.available !== null && q > Math.max(s.available, 0);
              return (
                <li key={s.id} data-sauce-row={s.id} className="rounded-xl bg-cream-light p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold">{s.name}</div>
                      {s.available !== null && <div className="text-xs text-brown/60" data-sauce-available={Math.max(s.available, 0)}>{t("sauceAvailable", { n: fmtQty(Math.max(s.available, 0)) })}</div>}
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" className="btn-secondary btn-sm w-12" data-sauce-minus onClick={() => set(s.id, q - 1)} disabled={q <= 0}>−</button>
                      <input type="number" inputMode="numeric" min="0" step="1" className="input min-h-10 w-20 text-center" data-sauce-qty value={q || ""}
                        placeholder="0" aria-label={s.name} onChange={(e) => set(s.id, Number(e.target.value))} />
                      <button type="button" className="btn-secondary btn-sm w-12" data-sauce-plus onClick={() => set(s.id, q + 1)}>+</button>
                    </div>
                  </div>
                  {short && <p className="mt-1 text-xs font-semibold text-st-problem" data-sauce-short>⚠ {t("sauceShort", { n: fmtQty(Math.max(s.available ?? 0, 0)) })}</p>}
                </li>
              );
            })}
          </ul>
          <p className="mt-3 font-bold" data-sauce-total={total}>{t("sauceTotal", { n: total })}</p>
        </>
      )}
    </div>
  );
}
