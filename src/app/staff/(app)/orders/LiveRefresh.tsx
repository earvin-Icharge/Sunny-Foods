"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { liveClient } from "@/lib/supabase/client";

/** Refreshes the list when a new order arrives (live), with a 10-second fallback check. */
export function LiveRefresh({ userId, kinds = ["new_order", "order_cancelled_by_customer", "change_request"] }: { userId: string; kinds?: string[] }) {
  const router = useRouter();
  const key = kinds.join(",");
  useEffect(() => {
    const watch = key.split(",");
    // live: join only after the connection carries the person's login (see liveClient)
    let gone = false;
    let leave = () => {};
    liveClient().then((sb) => {
      if (!sb || gone) return;
      const channel = sb
        .channel(`orders-live-${userId}`)
        .on("postgres_changes", { event: "INSERT", schema: "app", table: "notifications", filter: `user_id=eq.${userId}` },
          (payload: { new: Record<string, unknown> }) => { if (watch.includes(String(payload.new.kind))) router.refresh(); })
        .subscribe((status: string, err?: Error) => { if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") console.error("Live orders:", status, err); });
      leave = () => { sb.removeChannel(channel); };
      if (gone) leave();
    }).catch((e) => console.error("Live orders could not start", e));
    const timer = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, 10000);
    return () => { gone = true; clearInterval(timer); leave(); };
  }, [userId, router, key]);
  return null;
}
