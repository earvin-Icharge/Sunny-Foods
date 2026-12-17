-- =====================================================================
-- 0037 (2026-12-17): Earvin: "Stop Inactive agents too."
--
-- Before: an agent set to Inactive by the boss kept the agent app read-only (he saw his pages, he changed nothing).
-- Now: the agent app is closed for him at once, the same as for a resigned agent after his last working day (0036).
-- He can still log in, but every page shows "Agent portal closed" and the database gives him nothing.
-- When the boss sets him back to Active the agent app opens again at once: nothing is written into his record
-- (the nightly job locks resigned agents only, as before).
--
-- "Stopped" is still asked in ONE place, app.agent_stopped(); app.agent_me() and app.my_agent_id() (0036) use it,
-- so this is the only function that changes.
-- =====================================================================

create or replace function app.agent_stopped(a app.agents)
returns boolean
language sql stable set search_path = app, public as $$
  select a.portal_locked_at is not null
      or a.status = 'inactive'
      or (a.status = 'resigned' and (a.last_working_day is null or a.last_working_day < app.today()))
$$;

comment on function app.agent_stopped(app.agents) is
  'True when the agent app is closed for this agent: locked, set to Inactive, or resigned and the last working day is over.';

-- ---------------------------------------------------------------------
-- The six older "statement" functions asked only "is there an agent record?" and left the stop to the pages.
-- They now refuse a stopped agent themselves, like the newer ones (agent_customer_get, agent_add_customer, ...):
-- one added check each ("or a.portal_locked_at is not null"), nothing else changed.
-- Texts below are the database's own (pg_get_functiondef) with that one check added.
-- Guard: smoke.sql fails when any function that asks app.agent_me() does not refuse a locked agent.
-- ---------------------------------------------------------------------

CREATE OR REPLACE FUNCTION app.agent_home()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare a app.agents := app.agent_me(); v_sales numeric; v_target numeric; v_next date;
begin
  if a.id is null or a.portal_locked_at is not null then raise exception 'Not an agent.' using errcode = 'P0001'; end if;
  select coalesce(sum(o.commission_base), 0) into v_sales from app.orders o
    where o.deleted_at is null and o.status <> 'cancelled'
      and date_trunc('month', o.created_at at time zone 'Asia/Manila') = date_trunc('month', now() at time zone 'Asia/Manila')
      and (o.agent_id = a.id or o.customer_id = any (app.agent_customer_ids(a.id)));
  select target_amount into v_target from app.agent_targets where agent_id = a.id and deleted_at is null
    and month = date_trunc('month', now() at time zone 'Asia/Manila')::date;
  v_next := case when extract(day from app.today()) <= 15 then date_trunc('month', app.today())::date + 15
                 else (date_trunc('month', app.today()) + interval '1 month')::date end;
  return jsonb_build_object(
    'agent', jsonb_build_object('id', a.id, 'name', a.name, 'type', a.type, 'status', a.status, 'referral_code', a.referral_code,
       'referral_active', a.referral_active, 'last_working_day', a.last_working_day,
       'read_only', a.status = 'resigned' and a.last_working_day < app.today()),
    'month_sales', v_sales,
    'commission_earned', (select coalesce(sum(amount), 0) from app.commissions where agent_id = a.id and status in ('earned','approved')
       and date_trunc('month', earned_at at time zone 'Asia/Manila') = date_trunc('month', now() at time zone 'Asia/Manila')),
    'commission_pending', (select coalesce(sum(amount), 0) from app.commissions where agent_id = a.id and status = 'pending'),
    'commission_unpaid', (select coalesce(sum(amount), 0) from app.commissions where agent_id = a.id and status in ('earned','approved')),
    'next_payout_date', v_next,
    'target', v_target,
    'permissions', jsonb_build_object('order', app.field('ag_act_order'), 'refer', app.field('ag_act_refer'),
       'voucher', app.field('ag_act_voucher'), 'reports', app.field('ag_act_reports'), 'leaderboard', app.field('ag_leaderboard'),
       'customer', app.field('ag_customer'), 'orders', app.field('ag_orders'), 'commission', app.field('ag_commission'),
       'prices', app.field('ag_prices'), 'stock', app.field('ag_stock'))
  );
end $function$;

CREATE OR REPLACE FUNCTION app.agent_customers_list()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare a app.agents := app.agent_me(); v_lvl text := app.field('ag_customer');
begin
  if a.id is null or a.portal_locked_at is not null then raise exception 'Not an agent.' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', c.id, 'name', c.name, 'business_type', c.business_type, 'status', c.status,
      'contact_person', case when v_lvl in ('contact','address','balance') then c.contact_person end,
      'phone', case when v_lvl in ('contact','address','balance') then c.phone end,
      'address', case when v_lvl in ('address','balance') then c.address end,
      'balance', case when v_lvl = 'balance' then app.customer_balance(c.id) end,
      'last_order_at', (select max(created_at) from app.orders o where o.customer_id = c.id and o.deleted_at is null and o.status <> 'cancelled'),
      'month_sales', (select coalesce(sum(commission_base), 0) from app.orders o where o.customer_id = c.id and o.deleted_at is null
          and o.status <> 'cancelled' and date_trunc('month', o.created_at at time zone 'Asia/Manila') = date_trunc('month', now() at time zone 'Asia/Manila')),
      'inactive_30', coalesce((select max(created_at) from app.orders o where o.customer_id = c.id and o.deleted_at is null
          and o.status <> 'cancelled') < now() - interval '30 days', true)
    ) order by c.name)
    from app.customers c where c.id = any (app.agent_customer_ids(a.id)) and c.deleted_at is null), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION app.agent_orders(p_month date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare a app.agents := app.agent_me(); v_full boolean := app.field('ag_orders') = 'full';
begin
  if a.id is null or a.portal_locked_at is not null then raise exception 'Not an agent.' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', o.id, 'order_no', o.order_no, 'customer_id', o.customer_id, 'customer_name', c.name, 'status', o.status,
      'source', o.source, 'delivery_date', o.delivery_date, 'created_at', o.created_at, 'payment_status', o.payment_status,
      'total', case when v_full then o.total end,
      'items', case when v_full then (select jsonb_agg(jsonb_build_object('product_name', i.product_name, 'qty', i.qty, 'unit', i.unit,
          'line_total', i.line_total, 'is_free', i.is_free) order by i.sort) from app.order_items i where i.order_id = o.id and i.deleted_at is null) end
    ) order by o.created_at desc)
    from app.orders o join app.customers c on c.id = o.customer_id
    where o.deleted_at is null and (o.agent_id = a.id or o.customer_id = any (app.agent_customer_ids(a.id)))
      and (p_month is null or date_trunc('month', o.created_at at time zone 'Asia/Manila') = date_trunc('month', p_month))), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION app.agent_commissions(p_month date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare a app.agents := app.agent_me(); v_breakdown boolean := app.field('ag_commission') = 'breakdown';
begin
  if a.id is null or a.portal_locked_at is not null then raise exception 'Not an agent.' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'lines', coalesce((select jsonb_agg(jsonb_build_object('id', cm.id, 'order_no', o.order_no, 'customer_name', c.name,
        'created_at', cm.created_at, 'status', cm.status, 'amount', cm.amount, 'void_reason', cm.void_reason,
        'base_amount', case when v_breakdown then cm.base_amount end,
        'rate', case when v_breakdown then cm.rate end, 'rate_kind', case when v_breakdown then cm.rate_kind end,
        'share_pct', case when v_breakdown then cm.share_pct end,
        'transferred', cm.transferred_from_agent_id is not null) order by cm.created_at desc)
      from app.commissions cm join app.orders o on o.id = cm.order_id join app.customers c on c.id = cm.customer_id
      where cm.agent_id = a.id and (p_month is null or date_trunc('month', cm.created_at at time zone 'Asia/Manila') = date_trunc('month', p_month))), '[]'::jsonb),
    'adjustments', coalesce((select jsonb_agg(jsonb_build_object('id', ad.id, 'amount', ad.amount, 'reason', ad.reason, 'status', ad.status,
        'created_at', ad.created_at) order by ad.created_at desc)
      from app.commission_adjustments ad where ad.agent_id = a.id and ad.status <> 'voided'), '[]'::jsonb));
end $function$;

CREATE OR REPLACE FUNCTION app.agent_payouts()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare a app.agents := app.agent_me();
begin
  if a.id is null or a.portal_locked_at is not null then raise exception 'Not an agent.' using errcode = 'P0001'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'period_start', p.period_start, 'period_end', p.period_end,
      'gross', p.gross, 'adjustments', p.adjustments, 'net', p.net, 'paid_at', p.paid_at, 'method', p.method,
      'reference', p.reference, 'proof_path', p.proof_path) order by p.paid_at desc)
    from app.commission_payouts p where p.agent_id = a.id and p.status = 'paid'), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION app.agent_leaderboard()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare a app.agents := app.agent_me(); v_mode text := app.field('ag_leaderboard'); v jsonb;
begin
  if a.id is null or a.portal_locked_at is not null or v_mode = 'hidden' then return '[]'::jsonb; end if;
  with sales as (
    select ag.id, ag.name, coalesce(sum(o.commission_base), 0) as sales
    from app.agents ag
    left join app.orders o on o.agent_id = ag.id and o.deleted_at is null and o.status <> 'cancelled'
      and date_trunc('month', o.created_at at time zone 'Asia/Manila') = date_trunc('month', now() at time zone 'Asia/Manila')
    where ag.status = 'active' and ag.deleted_at is null
    group by ag.id),
  ranked as (select *, rank() over (order by sales desc) as rnk from sales)
  select jsonb_agg(jsonb_build_object('rank', rnk, 'name', case when v_mode = 'full' or id = a.id then name end,
     'sales', case when v_mode = 'full' or id = a.id then sales end, 'me', id = a.id) order by rnk)
  into v from ranked where v_mode = 'full' or id = a.id;
  return coalesce(v, '[]'::jsonb);
end $function$;

-- The product list for the agent app (prices and stock) is refused too when there is no working agent record:
-- one added line, nothing else changed.
CREATE OR REPLACE FUNCTION app.portal_catalog(p_customer uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare
  v_area text := app.my_area(); c app.customers;
  v_prices text; v_stock text; v_cats jsonb; v_products text;
begin
  select * into c from app.customers where id = p_customer;
  if v_area = 'portal' then
    if not (p_customer = any (app.my_customer_ids())) then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
    v_prices := case when c.status = 'approved' then 'customer' else 'hidden' end;
    v_stock := 'badge'; v_products := 'all';
  elsif v_area = 'agent' then
    if app.my_agent_id() is null then raise exception 'Not allowed.' using errcode = 'P0001'; end if;   -- a stopped agent (0037), or no agent record
    if p_customer is not null and not (p_customer = any (app.agent_customer_ids(app.my_agent_id()))) then
      raise exception 'Not allowed.' using errcode = 'P0001';
    end if;
    v_prices := app.field('ag_prices'); v_stock := app.field('ag_stock'); v_products := app.field('ag_products');
    v_cats := coalesce(nullif(app.field('ag_categories'), '')::jsonb, '[]'::jsonb);
    if p_customer is null and v_prices = 'customer' then v_prices := 'regular'; end if;
  elsif v_area = 'internal' then
    v_prices := case when app.field_on('price') then 'customer' else 'hidden' end;
    v_stock := case when app.field_on('stock_qty') then 'exact' else 'badge' end; v_products := 'all';
  else
    -- not logged in / unknown: browse without prices
    v_prices := 'hidden'; v_stock := 'badge'; v_products := 'all';
  end if;

  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', p.id, 'sku', p.sku, 'name', p.name, 'name_zh_hans', p.name_zh_hans, 'name_zh_hant', p.name_zh_hant, 'name_tl', p.name_tl,
      'description', p.description, 'description_zh_hans', p.description_zh_hans, 'description_zh_hant', p.description_zh_hant,
      'description_tl', p.description_tl,
      'category_id', p.category_id, 'category', cat.name, 'category_zh_hans', cat.name_zh_hans, 'category_zh_hant', cat.name_zh_hant,
      'category_tl', cat.name_tl, 'category_sort', cat.sort,
      'photo_path', p.photo_path, 'unit', p.unit, 'pack_weight_g', p.pack_weight_g, 'storage', p.storage,
      'price', case v_prices when 'hidden' then null when 'regular' then p.default_price
                 else (select unit_price from app.price_for(p_customer, p.id)) end,
      'regular_price', case when v_prices = 'hidden' then null else p.default_price end,
      'stock_badge', case when v_stock = 'hidden' then null else app.stock_badge(p.id) end,
      'stock_qty', case when v_stock = 'exact' then greatest(app.product_stock(p.id) - app.product_reserved(p.id), 0) end
    ) order by cat.sort, p.name)
    from app.products p left join app.categories cat on cat.id = p.category_id
    where p.active and p.deleted_at is null and p.archived_at is null
      and (v_products = 'all' or p.category_id in (select (x #>> '{}')::uuid from jsonb_array_elements(v_cats) x))
  ), '[]'::jsonb);
end $function$;
