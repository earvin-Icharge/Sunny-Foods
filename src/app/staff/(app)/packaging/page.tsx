import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { requirePerm } from "@/lib/auth";
import { readAs } from "@/lib/actions";
import { can } from "@/lib/perms";
import { localName, nameWithWeight } from "@/lib/format";
import { PageHeader, Empty } from "@/components/ui/PageHeader";
import { PendingBox, PkLines, SourceBadge } from "@/components/packaging/PackagingBlock";
import { readPackaging } from "@/lib/packaging";

export async function generateMetadata() {
  return { title: (await getTranslations("titles"))("packaging") };
}

/**
 * Packaging changes office staff made that wait for the boss (0.12.0): a customer's usual packaging, or one order
 * (only while the order is New or Confirmed). The boss approves or rejects each one; others see that it waits.
 */
export default async function PackagingWaiting() {
  const user = await requirePerm("internal", "orders");
  const t = await getTranslations("packaging");
  const locale = await getLocale();
  const rows = await readAs(user, async (tx) => {
    const list = await tx`select q.id, q.kind, q.customer_id, q.product_id, q.order_id, o.order_no, c.name as customer_name,
        p.name, p.name_zh_hans, p.name_zh_hant, p.name_tl, p.pack_weight_g,
        (select coalesce(sum(i.qty), 0) from app.order_items i where i.order_id = q.order_id and i.product_id = q.product_id and i.deleted_at is null) as packs
      from app.packaging_changes q join app.customers c on c.id = q.customer_id join app.products p on p.id = q.product_id
      left join app.orders o on o.id = q.order_id
      where q.status = 'pending' and q.deleted_at is null and (q.kind = 'customer' or o.status in ('new', 'confirmed'))
      order by q.created_at`;
    const out = [];
    for (const r of list) {
      const pk = (await readPackaging(tx, locale, String(r.customer_id), [String(r.product_id)], (r.order_id as string | null) ?? null))[String(r.product_id)];
      out.push({ r, pk });
    }
    return out;
  });
  return (
    <>
      <PageHeader title={t("waitingTitle")} back="/staff" />
      {rows.length === 0 ? <Empty>{t("waitingNone")}</Empty> : (
        <div className="grid gap-3">
          {rows.map(({ r, pk }) => {
            const order = r.kind === "order";
            const pending = order ? pk.pendingOrder : pk.pendingUsual;
            if (!pending) return null;
            const packs = order ? Number(r.packs) : null;
            return (
              <div key={String(r.id)} data-pk-waiting={String(r.id)} className="card grid gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <b className="min-w-0 flex-1">{nameWithWeight(localName(r, locale), r.pack_weight_g as number | null)}{packs ? ` × ${packs}` : ""}</b>
                  <span className="text-sm font-semibold">{order ? t("thisOrderOnly") : t("usualTitle")}</span>
                </div>
                <div className="text-sm">
                  {order ? <Link className="font-semibold text-sunny" href={`/staff/orders/${r.order_id}`}>{String(r.order_no)}</Link> : null}
                  {order ? " · " : ""}<Link className="font-semibold text-sunny" href={`/staff/customers/${r.customer_id}`}>{String(r.customer_name)}</Link>
                </div>
                <div className="grid gap-1 rounded-lg bg-cream-light p-2">
                  <div className="flex flex-wrap items-center gap-2 text-sm"><span className="font-semibold">{t("now")}:</span> <SourceBadge source={pk.source} /></div>
                  <PkLines lines={pk.lines} packs={packs} />
                </div>
                <PendingBox change={pending} packs={packs} canDecide={can(user.perms, order ? "orders" : "customers", 5)}
                  help={order ? t("waitsOrder") : t("waitsUsual")} />
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
