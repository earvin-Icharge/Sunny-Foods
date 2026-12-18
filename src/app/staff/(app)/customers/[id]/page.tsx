import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { requirePerm } from "@/lib/auth";
import { readAs } from "@/lib/actions";
import { can, fieldOn } from "@/lib/perms";
import { date, localName, nameWithWeight, peso } from "@/lib/format";
import { fileUrl } from "@/lib/storage";
import { PageHeader } from "@/components/ui/PageHeader";
import { OwnRecordCard } from "@/components/boss/OwnRecordCard";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { AuditHistory } from "@/components/ui/AuditHistory";
import { ConfirmDelete } from "@/components/ui/ConfirmDelete";
import { CustomerForm } from "../CustomerForm";
import { PackagingBlock } from "@/components/packaging/PackagingBlock";
import { UsualPackagingAdd } from "@/components/packaging/UsualPackagingAdd";
import { packagingMaterials, pkLines, readPackaging } from "@/lib/packaging";
import { AddressesPanel, AgentLink, ApprovePanel, EmployeeLimits, PriceRequests, SpecialPrices, StatusButton, UsersPanel } from "./Panels";

export default async function CustomerPage({ params }: PageProps<"/staff/customers/[id]">) {
  const { id } = await params;
  const user = await requirePerm("internal", "customers");
  const t = await getTranslations("customers");
  const tp = await getTranslations("packaging");
  const locale = await getLocale();
  const isBoss = can(user.perms, "customers", 5);
  const showPrice = fieldOn(user.perms, "price");
  const data = await readAs(user, async (tx) => {
    const [c] = await tx`select * from app.v_customers where id = ${id}`;
    if (!c) return null;
    const tiers = showPrice ? await tx`select id, name from app.price_tiers where deleted_at is null and active and key <> 'regular' order by name` : [];
    const agents = isBoss ? await tx`select id, name, type from app.agents where deleted_at is null and status = 'active' order by name` : [];
    const prices = isBoss && showPrice ? await tx`
      select p.id, p.name, p.name_zh_hans, p.name_zh_hant, p.name_tl, p.pack_weight_g, p.default_price,
        (select pf.unit_price from app.price_for(${id}::uuid, p.id) pf) as effective,
        (select cp.price from app.customer_prices cp where cp.customer_id = ${id} and cp.product_id = p.id and cp.deleted_at is null) as special,
        (select pf.source from app.price_for(${id}::uuid, p.id) pf) as source
      from app.products p where p.deleted_at is null and p.archived_at is null order by p.name` : [];
    // discussed prices an agent sent that still wait for the boss (migration 0035); staff who may not read agents get no name
    const priceReqs = showPrice ? await tx`
      select r.id, r.price, a.name as agent_name, p.name, p.name_zh_hans, p.name_zh_hant, p.name_tl, p.pack_weight_g, p.default_price,
        (select pf.unit_price from app.price_for(${id}::uuid, p.id) pf) as current
      from app.customer_price_requests r join app.products p on p.id = r.product_id left join app.agents a on a.id = r.agent_id
      where r.customer_id = ${id} and r.status = 'pending' and r.deleted_at is null order by p.name` : [];
    const users = await tx`select p.id, p.full_name, p.email, p.active, cu.is_primary from app.customer_users cu join app.profiles p on p.id = cu.profile_id
      where cu.customer_id = ${id} and cu.deleted_at is null order by cu.is_primary desc, p.full_name`;
    const addresses = await tx`select * from app.customer_addresses where customer_id = ${id} and deleted_at is null order by is_default desc, label`;
    const limits = c.is_employee_account ? await tx`select l.id, l.monthly_amount, l.monthly_packs, p.name as product, p.pack_weight_g from app.employee_limits l
      left join app.products p on p.id = l.product_id where l.customer_id = ${id} and l.deleted_at is null order by p.name nulls first` : [];
    const products = c.is_employee_account ? await tx`select id, name, pack_weight_g from app.products where deleted_at is null and active order by name` : [];
    const orders = can(user.perms, "orders") ? await tx`select id, order_no, status, payment_status, total, created_at from app.v_orders
      where customer_id = ${id} and deleted_at is null order by created_at desc limit 10` : [];
    const [staff] = c.employee_profile_id ? await tx`select full_name, active from app.profiles where id = ${c.employee_profile_id as string}` : [];
    // usual packaging (0.12.0): products with a packaging of this customer's own, or a change that waits for the boss
    const pkIds = (await tx`select distinct product_id from app.packaging_changes
      where kind = 'customer' and customer_id = ${id} and status in ('approved', 'pending') and deleted_at is null`).map((r) => String(r.product_id));
    const pk = Object.entries(await readPackaging(tx, locale, id, pkIds, null)).filter(([, x]) => x.source === "customer" || x.pendingUsual);
    const pkEdit = can(user.perms, "customers", 4) && !c.anonymized_at && !c.is_employee_account;
    const pkProducts = pkEdit ? await tx`select p.id, p.name, p.name_zh_hans, p.name_zh_hant, p.name_tl, p.pack_weight_g,
        coalesce((select jsonb_agg(jsonb_build_object('material_id', r.material_id, 'amount', r.qty_per_unit, 'per_packs', 1,
          'name', m.name, 'name_zh_hans', m.name_zh_hans, 'name_zh_hant', m.name_zh_hant, 'name_tl', m.name_tl, 'unit', m.unit) order by m.name)
          from app.product_packaging r join app.packaging_materials m on m.id = r.material_id
          where r.product_id = p.id and r.stage = 'order' and r.deleted_at is null), '[]'::jsonb) as standard  -- the usual packaging of an order (0046)
      from app.products p where p.deleted_at is null and p.archived_at is null and p.active order by p.name` : [];
    const pkNames = pkIds.length ? await tx`select id, name, name_zh_hans, name_zh_hant, name_tl, pack_weight_g from app.products where id = any(${pkIds}::uuid[])` : [];
    const materials = pkEdit ? await packagingMaterials(tx, locale) : [];
    return { c, tiers, agents, prices, priceReqs, users, addresses, limits, products, orders, staff, pk, pkEdit, pkProducts, pkNames, materials };
  });
  if (!data) notFound();
  const { c } = data;
  const tiers = data.tiers.map((x) => ({ id: String(x.id), name: String(x.name) }));
  const permitUrl = c.permit_path ? await fileUrl(c.permit_path as string) : null;
  const canEdit = can(user.perms, "customers", 3) && !c.anonymized_at;
  return (
    <>
      <PageHeader title={String(c.name)} subtitle={<>{t(`status_${c.status}`)}{c.is_employee_account ? ` · ${t("employee")}` : ""}{c.code ? ` · ${c.code}` : ""}</>}
        back="/staff/customers" actions={canEdit && <>
          <StatusButton id={id} status={String(c.status)} />
          {can(user.perms, "customers", 4) && <ConfirmDelete table="customers" id={id} name={String(c.name)} />}
        </>} />

      <OwnRecordCard user={user} kind="customer" recordId={id} usable={!c.is_employee_account && !c.anonymized_at} />

      {data.priceReqs.length > 0 && (
        <PriceRequests customerId={id} canDecide={isBoss}
          agent={[...new Set(data.priceReqs.map((r) => String(r.agent_name ?? c.agent_name ?? "")))].filter(Boolean).join(", ")}
          rows={data.priceReqs.map((r) => ({ id: String(r.id), name: nameWithWeight(localName(r, locale), r.pack_weight_g as number | null), regular: r.default_price as number | null,
            current: r.current as number | null, asked: Number(r.price) }))} />
      )}

      {c.status === "pending" && can(user.perms, "customers", 3) && (
        <ApprovePanel id={id} terms={String(c.payment_terms)} tierId={String(c.price_tier_id ?? "")} tiers={tiers}
          permitUrl={permitUrl} referral={(c.referral_code_used as string) ?? null}
          prices={data.priceReqs.length === 0 ? undefined : isBoss ? "boss" : "wait"} />
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {fieldOn(user.perms, "customer_balance") && <div className="card"><div className="text-sm text-brown/60">{t("balance")}</div><div className={`text-xl font-bold ${Number(c.balance) > 0 ? "text-st-problem" : ""}`}>{peso(c.balance as number)}</div></div>}
        <div className="card"><div className="text-sm text-brown/60">{t("priceTier")}</div><div className="font-bold">{String(c.price_tier_name ?? t("regularPrice"))}</div></div>
        <div className="card"><div className="text-sm text-brown/60">{t("paymentTerms")}</div><div className="font-bold">{t(`pt_${c.payment_terms}`)}</div></div>
        <div className="card"><div className="text-sm text-brown/60">{t("agent")}</div><div className="font-bold">{String(c.agent_name ?? t("houseAccount"))}</div></div>
      </div>

      {c.is_employee_account && data.staff && (
        <p className="card mb-5 text-sm">👤 {t("linkedStaff")}: <b>{String(data.staff.full_name)}</b> {!data.staff.active && <span className="text-st-problem">({t("staffInactive")})</span>}</p>
      )}

      <CustomerForm customer={c} tiers={tiers} canEdit={canEdit} canSetTier={isBoss && showPrice}
        showContact={fieldOn(user.perms, "customer_contact")} showAddress={fieldOn(user.perms, "customer_address")} />

      {isBoss && (
        <section className="mt-8">
          <h2 className="mb-2 text-xl font-bold">{t("agent")}</h2>
          <p className="mb-2 text-sm text-brown/70">{t("agentHelp")}</p>
          <AgentLink customerId={id} agentId={String(c.agent_id ?? "")} agents={data.agents.map((a) => ({ id: String(a.id), name: `${a.name} (${a.type})` }))} />
        </section>
      )}

      <section className="mt-8">
        <h2 className="mb-2 text-xl font-bold">{t("users")}</h2>
        <UsersPanel customerId={id} canAdd={can(user.perms, "customers", 2) && c.status !== "suspended"} canRemove={canEdit}
          users={data.users.map((u) => ({ id: String(u.id), name: String(u.full_name), email: String(u.email ?? ""), primary: Boolean(u.is_primary), active: Boolean(u.active) }))} />
      </section>

      {fieldOn(user.perms, "customer_address") && (
        <section className="mt-8">
          <h2 className="mb-2 text-xl font-bold">{t("addresses")}</h2>
          <AddressesPanel customerId={id} canEdit={canEdit}
            rows={data.addresses.map((a) => ({ id: String(a.id), label: String(a.label), address: String(a.address), isDefault: Boolean(a.is_default), lat: a.lat as number | null, lng: a.lng as number | null }))} />
        </section>
      )}

      {c.is_employee_account && (
        <section className="mt-8">
          <h2 className="mb-2 text-xl font-bold">{t("employeeLimits")}</h2>
          <EmployeeLimits customerId={id} canEdit={isBoss}
            rows={data.limits.map((l) => ({ id: String(l.id), product: l.product ? nameWithWeight(String(l.product), l.pack_weight_g as number | null) : null, amount: l.monthly_amount as number | null, packs: l.monthly_packs as number | null }))}
            products={data.products.map((p) => ({ id: String(p.id), name: nameWithWeight(String(p.name), p.pack_weight_g as number | null) }))} />
        </section>
      )}

      {(data.pk.length > 0 || data.pkEdit) && (
        <section className="mt-8" data-usual-packaging>
          <h2 className="mb-1 text-xl font-bold">📦 {tp("usualTitle")}</h2>
          <p className="mb-2 text-sm text-brown/70">{tp("usualHelp")}</p>
          <div className="grid gap-2">
            {data.pk.map(([pid, x]) => {
              const pr = data.pkNames.find((n) => String(n.id) === pid);
              return (
                <PackagingBlock key={pid} kind="customer" customerId={id} productId={pid} orderId={null}
                  productName={pr ? nameWithWeight(localName(pr, locale), pr.pack_weight_g as number | null) : ""}
                  source={x.source} note={x.note} lines={x.lines} change={x.change} pending={x.pendingUsual}
                  materials={data.materials} canEdit={data.pkEdit} isBoss={isBoss} />
              );
            })}
            {data.pkEdit && (
              <UsualPackagingAdd customerId={id} isBoss={isBoss} materials={data.materials}
                products={data.pkProducts.filter((x) => !data.pk.some(([pid]) => pid === String(x.id))).map((x) => ({
                  id: String(x.id), name: nameWithWeight(localName(x, locale), x.pack_weight_g as number | null), standard: pkLines(x.standard, locale) }))} />
            )}
          </div>
        </section>
      )}

      {data.prices.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 text-xl font-bold">{t("specialPrices")}</h2>
          <SpecialPrices customerId={id} rows={data.prices.map((p) => ({
            productId: String(p.id), name: nameWithWeight(localName(p, locale), p.pack_weight_g as number | null), regular: p.default_price as number,
            tier: p.source === "special" ? null : (p.effective as number), special: p.special === null ? null : Number(p.special),
          }))} />
        </section>
      )}

      {data.orders.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 text-xl font-bold">{t("recentOrders")}</h2>
          <div className="grid gap-2">
            {data.orders.map((o) => (
              <Link key={String(o.id)} href={`/staff/orders/${o.id}`} className="card flex flex-wrap items-center gap-3">
                <b className="flex-1">{String(o.order_no)} <span className="font-normal text-brown/60">· {date(o.created_at as string, locale)}</span></b>
                {o.total !== null && <span>{peso(o.total as number)}</span>}
                <StatusBadge status={String(o.status)} /><StatusBadge kind="payment" status={String(o.payment_status)} />
              </Link>
            ))}
          </div>
        </section>
      )}
      <AuditHistory user={user} table="customers" id={id} />
    </>
  );
}
