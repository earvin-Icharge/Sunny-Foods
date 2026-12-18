"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useAction } from "@/components/ui/useAction";
import type { DriverChoice, DriverDetails } from "@/lib/drivers";
import { assignDriver, saveBirInvoice, setOrderStatus } from "../actions";
import { send } from "@/lib/send";

/** Status buttons for one order (Spec 7.5 status flow). */
export function OrderActions({ orderId, status, method, canConfirm, canPack, canDispatch, canComplete, canCancel, driverReady = true }: {
  orderId: string; status: string; method: string; canConfirm: boolean; canPack: boolean; canDispatch: boolean; canComplete: boolean; canCancel: boolean; driverReady?: boolean;
}) {
  const t = useTranslations("orders");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <div className="flex flex-wrap gap-2">
      {status === "new" && canConfirm && (
        <button className="btn-primary" disabled={pending} onClick={() => run(() => send(setOrderStatus, orderId, "confirmed"), { success: t("confirmed"), undo: true })}>✓ {t("confirm")}</button>
      )}
      {(status === "confirmed" || status === "packing") && canPack && <Link className="btn-primary" href={`/staff/packing/${orderId}`}>📦 {status === "packing" ? t("continuePacking") : t("startPacking")}</Link>}
      {status === "packed" && method !== "pickup" && canDispatch && (
        <button className="btn-primary" disabled={pending || !driverReady} title={driverReady ? undefined : t("driverNeeded")}
          onClick={() => run(() => send(setOrderStatus, orderId, "out_for_delivery"), { success: t("dispatched") })}>🚚 {driverReady ? t("dispatch") : t("driverDetailsFirst")}</button>
      )}
      {((status === "packed" && method === "pickup") || status === "out_for_delivery") && canDispatch && (
        <Link className="btn-primary" href={`/staff/deliveries?order=${orderId}`}>{method === "pickup" ? t("markPickedUp") : t("markDelivered")}</Link>
      )}
      {status === "delivered" && canComplete && (
        <button className="btn-secondary" disabled={pending} onClick={() => run(() => send(setOrderStatus, orderId, "completed"))}>{t("complete")}</button>
      )}
      {!["delivered", "completed", "cancelled"].includes(status) && canCancel && (
        <button className="btn-secondary text-st-problem" onClick={() => setCancelOpen(true)}>{t("cancelOrder")}</button>
      )}
      {cancelOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={() => setCancelOpen(false)}>
          <div className="card w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-bold">{t("cancelOrder")}</h3>
            <p className="mt-1 text-sm text-brown/70">{t("cancelHelp")}</p>
            <textarea className="input mt-3 py-3" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={t("cancelReason")} autoFocus />
            <div className="mt-4 flex justify-end gap-2">
              <button className="btn-ghost" onClick={() => setCancelOpen(false)}>{tc("back")}</button>
              <button className="btn-danger" disabled={!reason.trim() || pending}
                onClick={() => run(() => send(setOrderStatus, orderId, "cancelled", reason), { success: t("cancelled"), onDone: () => setCancelOpen(false) })}>{t("cancelOrder")}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function AssignDriverForm({ orderId, drivers, current, date }: { orderId: string; drivers: DriverChoice[]; current: DriverDetails; date: string }) {
  const t = useTranslations("orders");
  const { run, pending } = useAction();
  const [f, setF] = useState({ driverId: current.driverId ?? "", name: current.name, phone: current.phone, vehicle: current.vehicle, plate: current.plate });
  const [day, setDay] = useState(date);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  // Picking a staff driver fills in their name, mobile and last car; "hired driver" clears the boxes to type in.
  const pick = (id: string) => {
    const d = drivers.find((x) => x.id === id);
    setF(d ? { driverId: id, name: d.name, phone: d.phone, vehicle: d.vehicle, plate: d.plate } : { driverId: "", name: "", phone: "", vehicle: "", plate: "" });
  };
  const changed = f.driverId !== (current.driverId ?? "") || f.name !== current.name || f.phone !== current.phone || f.vehicle !== current.vehicle || f.plate !== current.plate || day !== date;
  return (
    <div className="grid gap-3 rounded-xl bg-cream-light p-3">
      <label><span className="label">{t("driver")}</span>
        <select className="input" value={f.driverId} onChange={(e) => pick(e.target.value)}>
          <option value="">{t("hiredDriver")}</option>
          {drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select></label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className="label">{t("driverName")} *</span><input className="input" value={f.name} onChange={set("name")} autoComplete="off" /></label>
        <label><span className="label">{t("driverPhone")} *</span><input className="input" type="tel" inputMode="tel" value={f.phone} onChange={set("phone")} autoComplete="off" /></label>
        <label><span className="label">{t("vehicle")}</span><input className="input" value={f.vehicle} onChange={set("vehicle")} placeholder={t("vehicleHint")} autoComplete="off" /></label>
        <label><span className="label">{t("plateNo")} *</span><input className="input uppercase" value={f.plate} onChange={set("plate")} autoComplete="off" /></label>
        <label><span className="label">{t("deliveryDate")}</span><input className="input" type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label>
      </div>
      <p className="text-xs text-brown/60">{t("driverNeeded")}</p>
      <div><button className="btn-secondary" disabled={!f.name.trim() || !changed || pending}
        onClick={() => run(() => send(assignDriver, orderId, { ...f, date: day }), { success: t("driverAssigned") })}>{pending ? "…" : t("saveDriver")}</button></div>
    </div>
  );
}

export function BirInvoiceField({ orderId, value }: { orderId: string; value: string }) {
  const t = useTranslations("orders");
  const tc = useTranslations("common");
  const { run, pending } = useAction();
  const [v, setV] = useState(value);
  return (
    <div className="flex items-end gap-2">
      <label className="flex-1"><span className="label">{t("birInvoiceNo")}</span><input className="input" value={v} onChange={(e) => setV(e.target.value)} /></label>
      <button className="btn-secondary" disabled={pending || v === value} onClick={() => run(() => send(saveBirInvoice, orderId, v), { undo: true })}>{tc("save")}</button>
    </div>
  );
}
