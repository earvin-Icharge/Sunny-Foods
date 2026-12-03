import type { Tx } from "@/lib/db";

/** A staff driver as the office picks them; car and plate come from their last delivery. */
export type DriverChoice = { id: string; name: string; phone: string; vehicle: string; plate: string };
/** The driver and car saved on one delivery (staff or hired). */
export type DriverDetails = { driverId: string | null; name: string; phone: string; vehicle: string; plate: string };

export async function driverChoices(tx: Tx): Promise<DriverChoice[]> {
  const rows = await tx`select p.id, p.full_name, coalesce(nullif(p.phone, ''), l.driver_phone) as phone, l.vehicle, l.plate_no
    from app.profiles p
    left join lateral (select d.driver_phone, d.vehicle, d.plate_no from app.deliveries d
      where d.driver_id = p.id and d.deleted_at is null and (d.vehicle is not null or d.plate_no is not null)
      order by coalesce(d.delivered_at, d.created_at) desc limit 1) l on true
    where p.role_key = 'driver' and p.active and p.deleted_at is null order by p.full_name`;
  return rows.map((r) => ({ id: String(r.id), name: String(r.full_name ?? ""), phone: String(r.phone ?? ""), vehicle: String(r.vehicle ?? ""), plate: String(r.plate_no ?? "") }));
}

export function driverDetails(o: Record<string, unknown>): DriverDetails {
  return { driverId: (o.driver_id as string) ?? null, name: String(o.driver_name ?? ""), phone: String(o.driver_phone ?? ""),
    vehicle: String(o.vehicle ?? ""), plate: String(o.plate_no ?? "") };
}

/** Name, mobile and plate are needed before the order can be sent out (database rule 0025). */
export const readyToSend = (d: Pick<DriverDetails, "name" | "phone" | "plate">) => Boolean(d.name.trim() && d.phone.trim() && d.plate.trim());
