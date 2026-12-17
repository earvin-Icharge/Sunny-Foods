-- 0041 The pack weight wherever a product is named (Earvin, 2026-12-17: "Show the weight wherever it should
-- be seen, check the app properly and don't miss it any more").
-- 0.10.1 and 0.10.2 added the weight to product lists and order lines. A full list of every place that names
-- a product found these still without it: the home page (low stock, expiring batches), the sauce packs,
-- the stock alerts and the packed-quantity notification, three reports and the order errors.
-- Rule from now on (smoke.sql checks it): a function that gives out a product's name gives its pack weight
-- in grams beside it (pack_weight_g). The words ("1 kg") are made in the app (src/lib/format.ts), never here.
-- Each function below is its loaded definition with only the weight added.

-- the weight of a record shown by its label (Trash, delete requests): only products have one
create or replace function app.record_pack_weight(p_table text, p_id uuid) returns numeric
language sql stable security definer set search_path = app, public as $$
  select case when p_table = 'products' and app.is_staff()
    then (select p.pack_weight_g from app.products p where p.id = p_id) end
$$;
revoke execute on function app.record_pack_weight(text, uuid) from public;
grant execute on function app.record_pack_weight(text, uuid) to authenticated;

-- home page: low stock and expiring batches
CREATE OR REPLACE FUNCTION app.dashboard()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare
  v_days int := app.setting_num('expiry_alert_days', 14)::int;
  -- a driver = may see deliveries, but only their own (no deliveries right at all is NOT a driver)
  v_driver boolean := app.can('deliveries', 1::smallint) and app.scope('deliveries') = 'own';
  v_overview boolean := app.can('dashboard', 3::smallint);   -- Boss / Admin
  v_money boolean := app.field_on('sales_totals');           -- money stats
begin
  if not app.is_staff() then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'driver', v_driver,
    'to_pack', case when app.can('packing', 1::smallint) or v_overview then
        (select count(*) from app.orders where deleted_at is null and status in ('confirmed','packing')) end,
    'new_orders', case when v_overview then (select count(*) from app.orders where deleted_at is null and status = 'new') end,
    'to_deliver', case when v_overview or v_driver then
        (select count(*) from app.orders o where o.deleted_at is null and o.status in ('packed','out_for_delivery')
          and (not v_driver or exists (select 1 from app.deliveries d where d.order_id = o.id and d.driver_id = auth.uid()))) end,
    'unpaid_amount', case when v_money then
        (select coalesce(sum(total - paid_amount), 0) from app.orders where deleted_at is null and status <> 'cancelled' and payment_status <> 'paid') end,
    'today_sales', case when v_money then
        (select coalesce(sum(total), 0) from app.orders where deleted_at is null and status <> 'cancelled'
          and (created_at at time zone 'Asia/Manila')::date = app.today()) end,
    'low_stock', case when app.can('inventory', 1::smallint) or app.can('products', 1::smallint) then coalesce((
        select jsonb_agg(jsonb_build_object('type', 'product', 'id', p.id, 'name', p.name, 'pack_weight_g', p.pack_weight_g, 'qty', case when app.field_on('stock_qty') then app.product_stock(p.id) end, 'level', p.low_stock_level))
        from app.products p where p.active and p.deleted_at is null and p.low_stock_level > 0 and app.product_stock(p.id) <= p.low_stock_level), '[]'::jsonb)
      || coalesce((select jsonb_agg(jsonb_build_object('type', 'material', 'id', m.id, 'name', m.name, 'qty', case when app.field_on('stock_qty') then app.material_stock(m.id) end, 'level', m.low_stock_level))
        from app.packaging_materials m where m.active and m.deleted_at is null and m.low_stock_level > 0 and app.material_stock(m.id) <= m.low_stock_level), '[]'::jsonb) end,
    'expiring', case when app.can('inventory', 1::smallint) then coalesce((
        select jsonb_agg(jsonb_build_object('batch_id', s.batch_id, 'batch_no', s.batch_no, 'product', p.name, 'pack_weight_g', p.pack_weight_g, 'expiry_date', s.expiry_date,
          'qty', case when app.field_on('stock_qty') then s.qty end, 'location', s.location) order by s.expiry_date)
        from app.v_batch_stock s join app.products p on p.id = s.product_id
        where s.qty > 0 and s.expiry_date is not null and s.expiry_date <= app.today() + v_days), '[]'::jsonb) end,
    'overdue', case when v_money and app.can('payments', 1::smallint) and app.scope('payments') = 'all' then coalesce((
        select jsonb_agg(jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'customer', c.name, 'due_date', o.due_date,
          'balance', case when app.field_on('customer_balance') then o.total - o.paid_amount end) order by o.due_date)
        from app.orders o join app.customers c on c.id = o.customer_id
        where o.deleted_at is null and o.payment_status = 'overdue'), '[]'::jsonb) end,
    'pending_customers', case when v_overview and app.can('customers', 3::smallint) then
        (select count(*) from app.customers where status = 'pending' and deleted_at is null) end,
    'pending_proofs', case when v_overview and app.can('payments', 3::smallint) then
        (select count(*) from app.payment_proofs where status = 'pending' and deleted_at is null) end,
    'pending_deletes', case when v_overview and app.can('trash', 5::smallint) then
        (select count(*) from app.delete_requests where status = 'pending' and deleted_at is null) end,
    'flagged_discounts', case when v_overview and app.can('orders', 5::smallint) then
        (select count(*) from app.orders where manual_discount_flagged and deleted_at is null and status <> 'cancelled') end
  );
end $function$;

-- free sauce packs: the sauces on offer
CREATE OR REPLACE FUNCTION app.sauce_products()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
  select case when app.is_staff() and app.can('orders', 1::smallint) then (
    select coalesce(jsonb_agg(jsonb_build_object('id', pr.id, 'name', pr.name, 'name_zh_hans', pr.name_zh_hans,
        'name_zh_hant', pr.name_zh_hant, 'name_tl', pr.name_tl, 'sku', pr.sku, 'unit', pr.unit, 'pack_weight_g', pr.pack_weight_g,
        'available', case when app.field_on('stock_qty') then app.product_stock(pr.id) - app.product_reserved(pr.id) end)
      order by c.sort, pr.name), '[]'::jsonb)
    from app.products pr join app.categories c on c.id = pr.category_id
    where c.is_sauce and c.active and c.deleted_at is null and pr.active and pr.deleted_at is null and pr.archived_at is null)
  else '[]'::jsonb end
$function$;

-- stock alerts: low stock and batches about to expire (the words are built in the app)
CREATE OR REPLACE FUNCTION app.job_stock_alerts()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare r record; v_days int := app.setting_num('expiry_alert_days', 14)::int;
begin
  for r in select p.id, p.name, p.pack_weight_g from app.products p where p.active and p.deleted_at is null and p.low_stock_level > 0
           and app.product_stock(p.id) <= p.low_stock_level loop
    perform app.notify_staff_once('inventory', 'low_stock', 'p:' || r.id, 'Low stock: ' || r.name, '/inventory',
      jsonb_build_object('tk', 'low_stock', 'v', jsonb_build_object('name', r.name, 'pack_weight_g', r.pack_weight_g)));
  end loop;
  for r in select m.id, m.name from app.packaging_materials m where m.active and m.deleted_at is null and m.low_stock_level > 0
           and app.material_stock(m.id) <= m.low_stock_level loop
    perform app.notify_staff_once('inventory', 'low_stock', 'm:' || r.id, 'Low packaging stock: ' || r.name, '/inventory',
      jsonb_build_object('tk', 'low_stock_packaging', 'v', jsonb_build_object('name', r.name)));
  end loop;
  for r in select s.batch_id, s.batch_no, p.name, p.pack_weight_g, s.expiry_date from app.v_batch_stock s join app.products p on p.id = s.product_id
           where s.qty > 0 and s.expiry_date <= app.today() + v_days loop
    perform app.notify_staff_once('inventory', 'batch_expiring', 'b:' || r.batch_id,
      'Batch ' || r.batch_no || ' (' || r.name || ') expires ' || to_char(r.expiry_date, 'Mon DD'), '/inventory/batches',
      jsonb_build_object('tk', 'batch_expiring', 'v', jsonb_build_object('batch', r.batch_no, 'name', r.name, 'pack_weight_g', r.pack_weight_g, 'date', r.expiry_date)));
  end loop;
end $function$;

-- packed-quantity notification to the boss: each changed line
CREATE OR REPLACE FUNCTION app.mark_packed(p_order uuid, p_photo text DEFAULT NULL::text, p_packed jsonb DEFAULT '{}'::jsonb, p_confirm_qty_change boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare
  o app.orders; i record; ch record; v_qty numeric; v_left numeric; b record; r record; v_changed text := ''; v_bill jsonb; v_parts jsonb := '[]'::jsonb;
begin
  select * into o from app.orders where id = p_order and deleted_at is null for update;
  if o.status <> 'packing' then raise exception 'This order is not being packed.' using errcode = 'P0001'; end if;
  if not app.can('packing', 3::smallint) then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  if exists (select 1 from app.order_packing_checks where order_id = p_order and deleted_at is null and not checked) then
    raise exception 'Tick every packing item first.' using errcode = 'P0001';
  end if;
  for i in select * from app.order_items where order_id = p_order and deleted_at is null loop
    v_qty := coalesce((p_packed ->> i.id::text)::numeric, i.qty);
    if v_qty <> i.qty then
      if not p_confirm_qty_change then
        raise exception 'Packed quantity is different from the order. Please confirm.' using errcode = 'P0002';
      end if;
      v_changed := v_changed || i.product_name || ': ' || i.qty || ' → ' || v_qty || '; ';
      v_parts := v_parts || jsonb_build_array(jsonb_build_object('k', 'packed_line', 'v', jsonb_build_object('name', i.product_name, 'pack_weight_g', i.pack_weight_g, 'from', i.qty, 'to', v_qty)));
    end if;
    update app.order_items set packed_qty = v_qty where id = i.id;
    -- product stock out: picked batches first, then FEFO, then unbatched
    v_left := v_qty;
    for ch in select * from app.order_packing_checks where order_item_id = i.id and check_type = 'pick'
              and deleted_at is null and batch_id is not null loop
      exit when v_left <= 0;
      insert into app.stock_movements (item_type, product_id, batch_id, qty, kind, order_id, reason)
      values ('product', i.product_id, ch.batch_id, -least(ch.required_qty, v_left), 'order_out', p_order, o.order_no);
      v_left := v_left - least(ch.required_qty, v_left);
    end loop;
    if v_left > 0 then
      for b in select * from app.fefo_pick(i.product_id, v_left) loop
        insert into app.stock_movements (item_type, product_id, batch_id, qty, kind, order_id, reason)
        values ('product', i.product_id, b.batch_id, -b.take_qty, 'order_out', p_order, o.order_no);
        v_left := v_left - b.take_qty;
      end loop;
    end if;
    if v_left > 0 then
      insert into app.stock_movements (item_type, product_id, qty, kind, order_id, reason)
      values ('product', i.product_id, -v_left, 'order_out', p_order, o.order_no || ' (no batch)');
    end if;
    -- packaging auto-deduct from recipe
    for r in select * from app.product_packaging where product_id = i.product_id and deleted_at is null loop
      insert into app.stock_movements (item_type, material_id, qty, kind, order_id, reason)
      values ('material', r.material_id, -ceil(v_qty * r.qty_per_unit), 'order_out', p_order, o.order_no);
    end loop;
  end loop;
  update app.orders set status = 'packed', packed_at = now(), packed_by = auth.uid(),
    packing_photo_path = coalesce(p_photo, packing_photo_path) where id = p_order;
  if v_changed <> '' then
    v_bill := app.rebill_packed(p_order);
    select * into o from app.orders where id = p_order;
    v_changed := v_changed || 'Total: ' || to_char((v_bill ->> 'total_before')::numeric, 'FM999,999,990.00')
      || ' → ' || to_char(o.total, 'FM999,999,990.00')
      || case when o.paid_amount > o.total then '. PAID MORE THAN THE NEW TOTAL by '
           || to_char(o.paid_amount - o.total, 'FM999,999,990.00') || ' — refund or credit the customer.' else '' end;
    v_parts := v_parts || jsonb_build_array(jsonb_build_object('k', 'packed_total', 'v', jsonb_build_object(
        'before', to_char((v_bill ->> 'total_before')::numeric, 'FM999,999,990.00'), 'after', to_char(o.total, 'FM999,999,990.00'))))
      || case when o.paid_amount > o.total then jsonb_build_array(jsonb_build_object('k', 'packed_paid_more', 'v',
           jsonb_build_object('amount', to_char(o.paid_amount - o.total, 'FM999,999,990.00')))) else '[]'::jsonb end;
    perform app.notify_staff('orders', 5::smallint, 'packed_qty_changed', 'Packed quantity changed on ' || o.order_no,
      v_changed, '/orders/' || p_order, jsonb_build_object('order_id', p_order, 'tk', 'packed_qty_changed', 'v', jsonb_build_object('no', o.order_no), 'b', v_parts));
    perform app.notify_customer(o.customer_id, 'order_changed', 'Order ' || o.order_no || ': packed quantity changed, total updated',
      null, '/orders/' || p_order, jsonb_build_object('order_id', p_order, 'tk', 'order_changed_packed', 'v', jsonb_build_object('no', o.order_no)));
  end if;
end $function$;

-- reports: sales by product (one row per pack weight sold), stock, spoilage
CREATE OR REPLACE FUNCTION app.report(p_kind text, p_from date, p_to date, p_group text DEFAULT 'day'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare v jsonb;
begin
  perform app.assert_reports();
  if p_kind = 'sales_by_period' then
    select jsonb_agg(r order by r.period) into v from (
      select to_char(date_trunc(p_group, o.created_at at time zone 'Asia/Manila'), 'YYYY-MM-DD') as period,
        count(*) as orders, sum(o.subtotal) as subtotal, sum(o.tier_discount + o.voucher_discount + o.manual_discount) as discounts,
        sum(o.delivery_fee) as delivery_fees, sum(o.vat_amount) as vat, sum(o.total) as total
      from app.orders o where o.deleted_at is null and o.status <> 'cancelled'
        and (o.created_at at time zone 'Asia/Manila')::date between p_from and p_to
      group by 1) r;
  elsif p_kind = 'sales_by_product' then
    select jsonb_agg(r order by r.net desc) into v from (
      select i.sku, i.product_name as product, i.pack_weight_g, sum(i.qty) as qty, sum(i.net_amount) as net,
        case when app.field_on('cost') then sum(i.qty * coalesce(p.cost, 0)) end as cost,
        case when app.field_on('cost') then sum(i.net_amount) - sum(i.qty * coalesce(p.cost, 0)) end as margin
      from app.order_items i join app.orders o on o.id = i.order_id join app.products p on p.id = i.product_id
      where o.deleted_at is null and i.deleted_at is null and o.status <> 'cancelled'
        and (o.created_at at time zone 'Asia/Manila')::date between p_from and p_to
      group by i.sku, i.product_name, i.pack_weight_g) r;
  elsif p_kind = 'sales_by_customer' then
    select jsonb_agg(r order by r.total desc) into v from (
      select c.name as customer, count(*) as orders, sum(o.total) as total, sum(o.total - o.paid_amount) as unpaid
      from app.orders o join app.customers c on c.id = o.customer_id
      where o.deleted_at is null and o.status <> 'cancelled' and (o.created_at at time zone 'Asia/Manila')::date between p_from and p_to
      group by c.name) r;
  elsif p_kind = 'sales_by_agent' then
    select jsonb_agg(r order by r.sales desc) into v from (
      select coalesce(a.name, 'House (no agent)') as agent, count(*) as orders, sum(o.commission_base) as sales, sum(o.total) as total
      from app.orders o left join app.agents a on a.id = o.agent_id
      where o.deleted_at is null and o.status <> 'cancelled' and (o.created_at at time zone 'Asia/Manila')::date between p_from and p_to
      group by a.name) r;
  elsif p_kind = 'discounts' then
    select jsonb_agg(r order by r.month, r.amount desc) into v from (
      select to_char(date_trunc('month', o.created_at at time zone 'Asia/Manila'), 'YYYY-MM') as month, d.kind,
        d.label, d.code, count(*) as uses, sum(d.amount) as amount
      from app.order_discounts d join app.orders o on o.id = d.order_id
      where d.deleted_at is null and o.deleted_at is null and o.status <> 'cancelled'
        and (o.created_at at time zone 'Asia/Manila')::date between p_from and p_to
      group by 1, d.kind, d.label, d.code) r;
  elsif p_kind = 'employee_purchases' then
    select jsonb_agg(r order by r.employee) into v from (
      select c.name as employee, coalesce(p.full_name, '') as staff_profile, count(*) as orders, sum(o.total) as total,
        sum(case when o.payment_method = 'salary_deduction' then o.total - o.paid_amount else 0 end) as salary_deduction
      from app.orders o join app.customers c on c.id = o.customer_id left join app.profiles p on p.id = c.employee_profile_id
      where c.is_employee_account and o.deleted_at is null and o.status <> 'cancelled'
        and (o.created_at at time zone 'Asia/Manila')::date between p_from and p_to
      group by c.name, p.full_name) r;
  elsif p_kind = 'commissions' then
    select jsonb_agg(r order by r.agent) into v from (
      select a.name as agent,
        sum(cm.amount) filter (where cm.status = 'pending') as pending,
        sum(cm.amount) filter (where cm.status = 'earned') as earned,
        sum(cm.amount) filter (where cm.status = 'approved') as approved,
        sum(cm.amount) filter (where cm.status = 'paid') as paid,
        sum(cm.amount) filter (where cm.status = 'voided') as voided
      from app.commissions cm join app.agents a on a.id = cm.agent_id
      where (cm.created_at at time zone 'Asia/Manila')::date between p_from and p_to
      group by a.name) r;
  elsif p_kind = 'unpaid' then
    select jsonb_agg(r order by r.due_date nulls last) into v from (
      select o.order_no, c.name as customer, o.total, o.paid_amount, o.total - o.paid_amount as balance, o.payment_status,
        o.payment_method, o.due_date, o.delivered_at::date as delivered
      from app.orders o join app.customers c on c.id = o.customer_id
      where o.deleted_at is null and o.status <> 'cancelled' and o.payment_status <> 'paid') r;
  elsif p_kind = 'stock' then
    select jsonb_agg(r order by r.type, r.name) into v from (
      select 'product' as type, p.sku as code, p.name, p.pack_weight_g, app.product_stock(p.id) as qty, p.unit,
        case when app.field_on('cost') then app.product_stock(p.id) * coalesce(p.cost, 0) end as stock_value
      from app.products p where p.deleted_at is null
      union all
      select 'material', m.code, m.name, null::numeric, app.material_stock(m.id), m.unit,
        case when app.field_on('cost') then app.material_stock(m.id) * coalesce(m.cost, 0) end
      from app.packaging_materials m where m.deleted_at is null) r;
  elsif p_kind = 'spoilage' then
    select jsonb_agg(r order by r.date desc) into v from (
      select (sm.created_at at time zone 'Asia/Manila')::date as date, coalesce(p.name, m.name) as item, p.pack_weight_g, sm.qty, sm.reason,
        b.batch_no, case when app.field_on('cost') then -sm.qty * coalesce(p.cost, m.cost, 0) end as value
      from app.stock_movements sm left join app.products p on p.id = sm.product_id
        left join app.packaging_materials m on m.id = sm.material_id left join app.batches b on b.id = sm.batch_id
      where sm.kind = 'spoilage' and sm.status = 'posted' and (sm.created_at at time zone 'Asia/Manila')::date between p_from and p_to) r;
  else
    raise exception 'Unknown report.' using errcode = 'P0001';
  end if;
  return coalesce(v, '[]'::jsonb);
end $function$;

-- order price: every line, error and warning that names a product
CREATE OR REPLACE FUNCTION app.quote_order(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare
  v_customer uuid := (p ->> 'customer_id')::uuid;
  v_order uuid := nullif(p ->> 'order_id', '')::uuid;
  v_code text := nullif(trim(p ->> 'voucher_code'), '');
  v_method text := coalesce(p ->> 'delivery_method', 'own_truck');
  c app.customers;
  v_lines jsonb; v_errors jsonb := '[]'::jsonb; v_warnings jsonb := '[]'::jsonb;
  v_subtotal numeric; v_items_total numeric; v_fee numeric; v_fee_final numeric;
  v_discounts jsonb := '[]'::jsonb;
  v_applied jsonb := '[]'::jsonb; v_voucher_result jsonb; v_ev jsonb; v_auto record;
  v_best jsonb; v_best_amt numeric := -1;
  v_pd jsonb := '{}'::jsonb; v_free jsonb := '[]'::jsonb; v_order_disc numeric := 0; v_free_delivery boolean := false;
  v_manual numeric := coalesce((p -> 'manual_discount' ->> 'amount')::numeric, 0);
  v_manual_reason text := nullif(trim(p -> 'manual_discount' ->> 'reason'), '');
  v_rate numeric := app.setting_num('vat_rate', 0.12);
  v_incl boolean := app.setting_bool('prices_include_vat', true);
  v_before boolean := app.setting_bool('discount_before_vat', true);
  v_fee_vatable boolean := app.setting_bool('delivery_fee_vatable', true);
  v_net_total numeric; v_vatable numeric; v_exempt numeric; v_vat numeric; v_total numeric;
  v_base_sum numeric; v_alloc_total numeric; v_voucher_disc numeric := 0;
  v_attempts int; v_area text := app.my_area();
  v_vid uuid;
begin
  select * into c from app.customers where id = v_customer and deleted_at is null;
  if c.id is null then
    return jsonb_build_object('ok', false, 'errors', jsonb_build_array(jsonb_build_object('code', 'customer_not_found')));
  end if;
  if jsonb_array_length(coalesce(p -> 'items', '[]'::jsonb)) = 0 then
    v_errors := v_errors || jsonb_build_object('code', 'no_items');
  end if;

  -- 1. lines at customer prices
  select coalesce(jsonb_agg(to_jsonb(x) order by x.sort), '[]'::jsonb) into v_lines from (
    select i.product_id, pr.name as product_name, pr.sku, pr.unit, pr.category_id, pr.pack_weight_g, sum(i.qty) as qty,
           pp.regular_price, pp.unit_price, pp.source as price_source, pp.tier_name,
           round(pp.regular_price * sum(i.qty), 2) as line_subtotal,
           round(pp.unit_price * sum(i.qty), 2) as line_total,
           pr.vat_type, false as is_free, null::text as free_reason, min(i.ord) as sort,
           (pr.active and pr.deleted_at is null and pr.archived_at is null) as available,
           app.product_stock(pr.id) - app.product_reserved(pr.id) as stock_free
    from rows from (jsonb_to_recordset(coalesce(p -> 'items', '[]'::jsonb)) as (product_id uuid, qty numeric)) with ordinality as i(product_id, qty, ord)
    join app.products pr on pr.id = i.product_id
    cross join lateral app.price_for(v_customer, i.product_id) pp
    where i.qty > 0
    group by i.product_id, pr.id, pp.regular_price, pp.unit_price, pp.source, pp.tier_name
  ) x;

  select v_errors || coalesce(jsonb_agg(jsonb_build_object('code', 'product_unavailable', 'product_id', x ->> 'product_id',
         'name', x ->> 'product_name', 'pack_weight_g', x -> 'pack_weight_g')), '[]'::jsonb)
    into v_errors from jsonb_array_elements(v_lines) x where not (x ->> 'available')::boolean;
  select v_warnings || coalesce(jsonb_agg(jsonb_build_object('code', 'low_stock', 'product_id', x ->> 'product_id',
         'name', x ->> 'product_name', 'pack_weight_g', x -> 'pack_weight_g', 'available', greatest((x ->> 'stock_free')::numeric, 0), 'qty', (x ->> 'qty')::numeric)), '[]'::jsonb)
    into v_warnings from jsonb_array_elements(v_lines) x where (x ->> 'qty')::numeric > (x ->> 'stock_free')::numeric;

  select coalesce(sum((x ->> 'line_subtotal')::numeric), 0), coalesce(sum((x ->> 'line_total')::numeric), 0)
    into v_subtotal, v_items_total from jsonb_array_elements(v_lines) x;

  -- price-tier discount lines (special / tier / employee)
  select coalesce(jsonb_agg(jsonb_build_object('kind', d.kind, 'label', d.label, 'amount', d.amount, 'affects_total', true)), '[]'::jsonb)
    into v_discounts
  from (select (x ->> 'price_source') as kind, max(x ->> 'tier_name') as label,
               sum((x ->> 'line_subtotal')::numeric - (x ->> 'line_total')::numeric) as amount
        from jsonb_array_elements(v_lines) x where (x ->> 'price_source') <> 'regular'
        group by (x ->> 'price_source')) d
  where d.amount <> 0;

  -- 2. delivery fee
  v_fee := coalesce((app.setting('delivery_fees') ->> v_method)::numeric, 0);
  if app.setting('free_delivery_over') is not null and jsonb_typeof(app.setting('free_delivery_over')) = 'number'
     and v_items_total >= (app.setting('free_delivery_over') #>> '{}')::numeric then
    v_fee := 0;
  end if;
  v_fee_final := v_fee;

  -- 3. vouchers: typed code first, then automatic vouchers
  if v_code is not null then
    if v_area in ('portal','agent') then
      select count(*) into v_attempts from app.voucher_attempts
        where profile_id = auth.uid() and not ok and at > now() - interval '10 minutes';
      if v_attempts >= app.setting_num('voucher_attempt_limit', 10) then
        v_voucher_result := jsonb_build_object('ok', false, 'reason', 'too_many_attempts', 'code', v_code);
      end if;
    end if;
    if v_voucher_result is null then
      select id into v_vid from app.vouchers where lower(code) = lower(v_code) and deleted_at is null;
      if v_vid is null then
        v_voucher_result := jsonb_build_object('ok', false, 'reason', 'invalid', 'code', v_code);
      else
        v_voucher_result := app.eval_voucher(v_vid, v_customer, v_lines, v_items_total, v_fee, v_order);
      end if;
      if v_area in ('portal','agent') and coalesce((p ->> 'record_attempt')::boolean, false) then
        insert into app.voucher_attempts (profile_id, code, ok) values (auth.uid(), v_code, coalesce((v_voucher_result ->> 'ok')::boolean, false));
      end if;
    end if;
    if (v_voucher_result ->> 'ok')::boolean then v_applied := jsonb_build_array(v_voucher_result); end if;
  end if;

  for v_auto in select id from app.vouchers where code is null and active and not paused and deleted_at is null and archived_at is null loop
    v_ev := app.eval_voucher(v_auto.id, v_customer, v_lines, v_items_total, v_fee, v_order);
    continue when not coalesce((v_ev ->> 'ok')::boolean, false);
    if jsonb_array_length(v_applied) > 0 then
      -- only add if everything already applied is stackable and this one is too
      if (v_ev ->> 'stackable')::boolean and not exists (select 1 from jsonb_array_elements(v_applied) a where not (a ->> 'stackable')::boolean) then
        v_applied := v_applied || v_ev;
      end if;
    else
      if coalesce((v_ev ->> 'discount')::numeric, 0) + coalesce((v_ev ->> 'delivery_discount')::numeric, 0) > v_best_amt then
        v_best := v_ev; v_best_amt := coalesce((v_ev ->> 'discount')::numeric, 0) + coalesce((v_ev ->> 'delivery_discount')::numeric, 0);
      end if;
    end if;
  end loop;
  if jsonb_array_length(v_applied) = 0 and v_best is not null then v_applied := jsonb_build_array(v_best); end if;

  -- combine applied vouchers
  select coalesce(sum(case when a ->> 'type' in ('pct_order','fixed_order') then (a ->> 'discount')::numeric else 0 end), 0),
         coalesce(bool_or(coalesce((a ->> 'free_delivery')::boolean, false)), false)
    into v_order_disc, v_free_delivery from jsonb_array_elements(v_applied) a;
  select coalesce(jsonb_object_agg(k, s), '{}'::jsonb) into v_pd from (
    select e.k, sum((e.val #>> '{}')::numeric) as s
    from jsonb_array_elements(v_applied) a, jsonb_each(coalesce(a -> 'product_discounts', '{}'::jsonb)) as e(k, val)
    group by e.k) z;
  select coalesce(jsonb_agg(f), '[]'::jsonb) into v_free
    from jsonb_array_elements(v_applied) a, jsonb_array_elements(coalesce(a -> 'free_lines', '[]'::jsonb)) f;

  -- add free lines (at P0)
  select v_lines || coalesce(jsonb_agg(jsonb_build_object(
      'product_id', pr.id, 'product_name', pr.name, 'sku', pr.sku, 'unit', pr.unit, 'category_id', pr.category_id, 'pack_weight_g', pr.pack_weight_g,
      'qty', (f ->> 'qty')::numeric, 'regular_price', pr.default_price, 'unit_price', 0, 'price_source', 'free', 'tier_name', null,
      'line_subtotal', round(pr.default_price * (f ->> 'qty')::numeric, 2), 'line_total', 0, 'vat_type', pr.vat_type,
      'is_free', true, 'free_reason', f ->> 'reason', 'sort', 1000, 'available', true, 'stock_free', 0)), '[]'::jsonb)
    into v_lines from jsonb_array_elements(v_free) f join app.products pr on pr.id = (f ->> 'product_id')::uuid
    where (f ->> 'qty')::numeric > 0;
  select coalesce(sum((x ->> 'line_subtotal')::numeric), 0) into v_subtotal from jsonb_array_elements(v_lines) x;

  -- voucher discount lines
  select v_discounts || coalesce(jsonb_agg(jsonb_build_object('kind', 'voucher', 'label', a ->> 'label', 'code', a ->> 'code',
      'voucher_id', a ->> 'voucher_id', 'amount',
      coalesce((a ->> 'discount')::numeric, 0), 'affects_total', true)), '[]'::jsonb)
    into v_discounts from jsonb_array_elements(v_applied) a where a ->> 'type' in ('pct_order','fixed_order','product_discount');
  select v_discounts || coalesce(jsonb_agg(jsonb_build_object('kind', 'free_goods', 'label', a ->> 'label', 'code', a ->> 'code',
      'voucher_id', a ->> 'voucher_id', 'amount',
      (select coalesce(sum((x ->> 'line_subtotal')::numeric), 0) from jsonb_array_elements(v_lines) x
        where (x ->> 'is_free')::boolean and x ->> 'free_reason' = a ->> 'label'), 'affects_total', true)), '[]'::jsonb)
    into v_discounts from jsonb_array_elements(v_applied) a where a ->> 'type' in ('buy_x_get_y','free_item');
  if v_free_delivery then
    v_fee_final := 0;
    select v_discounts || coalesce(jsonb_agg(jsonb_build_object('kind', 'free_delivery', 'label', a ->> 'label', 'code', a ->> 'code',
        'voucher_id', a ->> 'voucher_id', 'amount', v_fee, 'affects_total', false)), '[]'::jsonb)
      into v_discounts from jsonb_array_elements(v_applied) a where a ->> 'type' = 'free_delivery';
  end if;

  -- 4. manual discount (staff only, reason required, flagged for boss review)
  if v_manual > 0 then
    if v_area <> 'internal' or not app.can('orders', 2::smallint) then
      v_errors := v_errors || jsonb_build_object('code', 'manual_discount_not_allowed'); v_manual := 0;
    elsif v_manual_reason is null then
      v_errors := v_errors || jsonb_build_object('code', 'manual_discount_reason_required');
    end if;
  end if;

  -- 5. allocate discounts to lines -> net amounts
  select coalesce(sum(greatest((x ->> 'line_total')::numeric - coalesce((v_pd ->> (x ->> 'product_id'))::numeric, 0), 0)), 0)
    into v_base_sum from jsonb_array_elements(v_lines) x where not (x ->> 'is_free')::boolean;
  v_manual := least(v_manual, greatest(v_base_sum - v_order_disc, 0));
  v_order_disc := least(v_order_disc, v_base_sum);
  v_alloc_total := v_order_disc + v_manual;

  select coalesce(jsonb_agg(z.line || jsonb_build_object(
      'product_disc', z.pd, 'order_disc', z.od, 'line_discount', z.pd + z.od,
      'net', (z.line ->> 'line_total')::numeric - z.pd - z.od) order by (z.line ->> 'sort')::numeric), '[]'::jsonb)
    into v_lines
  from (
    select y.line, y.pd,
      case when y.is_free or v_base_sum = 0 then 0
           when y.rn = 1 then v_alloc_total - coalesce(sum(case when y.is_free then 0 else round(v_alloc_total * y.base / v_base_sum, 2) end)
                 over (), 0) + round(v_alloc_total * y.base / v_base_sum, 2)
           else round(v_alloc_total * y.base / v_base_sum, 2) end as od
    from (
      select x as line, (x ->> 'is_free')::boolean as is_free,
             least(coalesce((v_pd ->> (x ->> 'product_id'))::numeric, 0), (x ->> 'line_total')::numeric) as pd,
             greatest((x ->> 'line_total')::numeric - coalesce((v_pd ->> (x ->> 'product_id'))::numeric, 0), 0) as base,
             row_number() over (order by (x ->> 'is_free')::boolean,
               greatest((x ->> 'line_total')::numeric - coalesce((v_pd ->> (x ->> 'product_id'))::numeric, 0), 0) desc) as rn
      from jsonb_array_elements(v_lines) x
    ) y
  ) z;

  if v_manual > 0 then
    v_discounts := v_discounts || jsonb_build_object('kind', 'manual', 'label', 'Manual discount: ' || coalesce(v_manual_reason, ''),
      'amount', v_manual, 'affects_total', true);
  end if;
  select coalesce(sum((d ->> 'amount')::numeric), 0) into v_voucher_disc
    from jsonb_array_elements(v_discounts) d where d ->> 'kind' in ('voucher','free_goods');

  -- 6. VAT (per item, from its VAT type) — D4 settings
  select coalesce(sum((x ->> 'net')::numeric), 0),
         coalesce(sum(case when x ->> 'vat_type' = 'exempt' then (x ->> 'net')::numeric else 0 end), 0)
    into v_net_total, v_exempt from jsonb_array_elements(v_lines) x;
  select coalesce(sum(case when v_before then (x ->> 'net')::numeric else (x ->> 'line_total')::numeric end), 0)
    into v_vatable from jsonb_array_elements(v_lines) x where x ->> 'vat_type' = 'vatable';
  if v_fee_vatable then v_vatable := v_vatable + v_fee_final; else v_exempt := v_exempt + v_fee_final; end if;
  if v_incl then
    v_vat := round(v_vatable - v_vatable / (1 + v_rate), 2);
    v_vatable := round(v_vatable - v_vat, 2);
    v_total := v_net_total + v_fee_final;
  else
    v_vat := round(v_vatable * v_rate, 2);
    v_total := v_net_total + v_fee_final + v_vat;
  end if;

  return jsonb_build_object(
    'ok', jsonb_array_length(v_errors) = 0,
    'customer_id', v_customer,
    'lines', v_lines,
    'subtotal', v_subtotal,
    'discounts', v_discounts,
    'tier_discount', (select coalesce(sum((d ->> 'amount')::numeric), 0) from jsonb_array_elements(v_discounts) d
                       where d ->> 'kind' in ('special','tier','employee')),
    'voucher_discount', v_voucher_disc,
    'manual_discount', v_manual,
    'manual_discount_reason', v_manual_reason,
    'items_total', v_items_total,
    'delivery_fee', v_fee_final,
    'delivery_fee_before_voucher', v_fee,
    'vatable_sales', v_vatable,
    'vat_exempt_sales', v_exempt,
    'vat_amount', v_vat,
    'total', round(v_total, 2),
    'commission_base', round(v_net_total, 2),
    'voucher', v_voucher_result,
    'applied_vouchers', v_applied,
    'errors', v_errors,
    'warnings', v_warnings,
    'settings', jsonb_build_object('vat_rate', v_rate, 'prices_include_vat', v_incl, 'discount_before_vat', v_before,
       'delivery_fee_vatable', v_fee_vatable)
  );
end $function$;
