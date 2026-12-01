-- =====================================================================
-- 0022 PROCESS FLOW FIXES (decided by Earvin with the boss, 2026-12-01)
--  1. Short packing: the bill follows the PACKED quantity.
--  2. Order cut-off (default 12:00 noon, Manila) + earliest delivery day,
--     both in Settings. Applies to customer and agent orders, not staff.
--  3. Warehouse may hand over PICKUP orders.
--  4. Reminder when a new order waits unconfirmed.
--  5. Prepaid orders (bank transfer / GCash / Maya) below an amount set in
--     Settings must be paid and verified before packing (off until set).
--  6. A new CREDIT order from a customer with an overdue bill is flagged
--     to the boss (not blocked).
-- Existing functions are changed with app._patch_function: it swaps one
-- exact piece of the function's text and stops the migration if that
-- piece is not found exactly once, so nothing can be changed by accident.
-- =====================================================================

alter table app.orders
  add column if not exists overdue_flagged boolean not null default false,
  add column if not exists rebilled_at timestamptz,
  add column if not exists new_reminded_at timestamptz;

insert into app.app_settings (key, value, description) values
  ('order_cutoff_time', '"12:00"', 'Customer/agent orders after this time (Manila) get one more day before delivery. Empty = no cut-off.'),
  ('order_lead_days', '1', 'Days between ordering (before the cut-off) and the earliest delivery day. 0 = same day.'),
  ('prepaid_verify_below', 'null', 'Bank transfer / GCash / Maya orders below this amount (PHP) must be paid and verified before packing. Empty = off.'),
  ('new_order_reminder_minutes', '30', 'Remind the office when a new order has waited this many minutes. 0 = off.')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- Helper: change one exact piece of an existing function.
-- ---------------------------------------------------------------------
create or replace function app._patch_function(p_fn regprocedure, p_old text, p_new text) returns void
language plpgsql as $$
declare v_def text := pg_get_functiondef(p_fn); v_hits int;
begin
  v_hits := (length(v_def) - length(replace(v_def, p_old, ''))) / length(p_old);
  if v_hits <> 1 then
    raise exception 'Patch for % must match exactly once, found % time(s): %', p_fn, v_hits, left(p_old, 80);
  end if;
  execute replace(v_def, p_old, p_new);
end $$;
revoke execute on function app._patch_function(regprocedure, text, text) from public, authenticated;

-- ---------------------------------------------------------------------
-- 1. BILL THE PACKED QUANTITY
-- Each line is re-costed at its own saved prices for the packed quantity;
-- its discount shrinks in the same proportion. Order totals, VAT and the
-- discount lines are rebuilt from the lines with the VAT settings saved on
-- the order. The delivery fee does not change. Commissions are recalculated.
-- ---------------------------------------------------------------------
create or replace function app.rebill_packed(p_order uuid) returns jsonb
language plpgsql security definer set search_path = app, public as $$
declare
  o app.orders; s jsonb;
  v_old_total numeric; v_old_disc numeric; v_new_disc numeric; v_left numeric; d record;
  v_subtotal numeric; v_net numeric; v_exempt numeric; v_vatable numeric; v_vat numeric; v_total numeric;
  v_rate numeric; v_incl boolean; v_before boolean; v_fee_vatable boolean;
begin
  select * into o from app.orders where id = p_order and deleted_at is null for update;
  if o.id is null then raise exception 'Order not found.' using errcode = 'P0001'; end if;
  if not exists (select 1 from app.order_items where order_id = p_order and deleted_at is null
                 and packed_qty is not null and packed_qty <> qty) then
    return jsonb_build_object('changed', false, 'total', o.total);
  end if;
  v_old_total := o.total;
  s := coalesce(o.calc_snapshot -> 'settings', '{}'::jsonb);
  v_rate := coalesce((s ->> 'vat_rate')::numeric, app.setting_num('vat_rate', 0.12));
  v_incl := coalesce((s ->> 'prices_include_vat')::boolean, app.setting_bool('prices_include_vat', true));
  v_before := coalesce((s ->> 'discount_before_vat')::boolean, app.setting_bool('discount_before_vat', true));
  v_fee_vatable := coalesce((s ->> 'delivery_fee_vatable')::boolean, app.setting_bool('delivery_fee_vatable', true));

  select coalesce(sum(line_discount), 0) into v_old_disc from app.order_items where order_id = p_order and deleted_at is null;

  -- lines: packed quantity at the saved prices
  update app.order_items i set
    line_subtotal = round(i.regular_price * i.packed_qty, 2),
    line_total = round(i.unit_price * i.packed_qty, 2),
    line_discount = least(round(i.line_discount * i.packed_qty / i.qty, 2), round(i.unit_price * i.packed_qty, 2)),
    net_amount = round(i.unit_price * i.packed_qty, 2)
               - least(round(i.line_discount * i.packed_qty / i.qty, 2), round(i.unit_price * i.packed_qty, 2))
  where i.order_id = p_order and i.deleted_at is null and i.packed_qty is not null and i.packed_qty <> i.qty and i.qty > 0;

  select coalesce(sum(line_discount), 0), coalesce(sum(line_subtotal), 0) into v_new_disc, v_subtotal
    from app.order_items where order_id = p_order and deleted_at is null;

  -- discount lines shown on the order: price-list discounts and free goods come straight from the lines
  update app.order_discounts od set amount = coalesce((
      select sum(i.line_subtotal - i.line_total) from app.order_items i
      where i.order_id = p_order and i.deleted_at is null and not i.is_free and i.price_source = od.kind), 0)
    where od.order_id = p_order and od.deleted_at is null and od.kind in ('special', 'tier', 'employee');
  update app.order_discounts od set amount = coalesce((
      select sum(i.line_subtotal) from app.order_items i
      where i.order_id = p_order and i.deleted_at is null and i.is_free and i.free_reason = od.label), 0)
    where od.order_id = p_order and od.deleted_at is null and od.kind = 'free_goods';
  -- voucher + manual discounts together must equal the discounts left on the lines
  v_left := v_new_disc;
  for d in select id, amount, row_number() over (order by amount, id) as rn, count(*) over () as n
           from app.order_discounts where order_id = p_order and deleted_at is null and kind in ('voucher', 'manual')
           order by amount, id loop
    if d.rn = d.n then
      update app.order_discounts set amount = greatest(v_left, 0) where id = d.id;           -- biggest takes the rounding
    else
      update app.order_discounts set amount = case when v_old_disc > 0 then round(d.amount * v_new_disc / v_old_disc, 2) else 0 end
        where id = d.id returning amount into d.amount;
      v_left := v_left - d.amount;
    end if;
  end loop;

  -- VAT, the same way app.quote_order does it (step 6)
  select coalesce(sum(net_amount), 0), coalesce(sum(case when vat_type = 'exempt' then net_amount else 0 end), 0),
         coalesce(sum(case when vat_type = 'vatable' then (case when v_before then net_amount else line_total end) else 0 end), 0)
    into v_net, v_exempt, v_vatable from app.order_items where order_id = p_order and deleted_at is null;
  if v_fee_vatable then v_vatable := v_vatable + o.delivery_fee; else v_exempt := v_exempt + o.delivery_fee; end if;
  if v_incl then
    v_vat := round(v_vatable - v_vatable / (1 + v_rate), 2);
    v_vatable := round(v_vatable - v_vat, 2);
    v_total := v_net + o.delivery_fee;
  else
    v_vat := round(v_vatable * v_rate, 2);
    v_total := v_net + o.delivery_fee + v_vat;
  end if;

  update app.orders set
    subtotal = v_subtotal,
    tier_discount = coalesce((select sum(amount) from app.order_discounts where order_id = p_order and deleted_at is null
                              and kind in ('special', 'tier', 'employee')), 0),
    voucher_discount = coalesce((select sum(amount) from app.order_discounts where order_id = p_order and deleted_at is null
                                 and kind in ('voucher', 'free_goods')), 0),
    manual_discount = coalesce((select sum(amount) from app.order_discounts where order_id = p_order and deleted_at is null
                                and kind = 'manual'), 0),
    vatable_sales = v_vatable, vat_exempt_sales = v_exempt, vat_amount = v_vat,
    total = round(v_total, 2), commission_base = round(v_net, 2), rebilled_at = now(),
    calc_snapshot = coalesce(calc_snapshot, '{}'::jsonb) || jsonb_build_object('rebilled',
      jsonb_build_object('at', now(), 'total_before', v_old_total, 'total_after', round(v_total, 2)))
  where id = p_order;

  perform app.calc_commissions(p_order);
  perform app.refresh_payment_status(p_order);
  return jsonb_build_object('changed', true, 'total_before', v_old_total, 'total', round(v_total, 2));
end $$;
revoke execute on function app.rebill_packed(uuid) from public, authenticated;

-- fixed "PHP per pack" commission rules follow the packed quantity too
select app._patch_function('app.calc_commissions(uuid)'::regprocedure,
  'v_line_amt := round(it.qty * v_rate, 2);',
  'v_line_amt := round(coalesce(it.packed_qty, it.qty) * v_rate, 2);');

-- Mark Packed: when a quantity differs, re-bill, tell the boss the new total and tell the customer
select app._patch_function('app.mark_packed(uuid,text,jsonb,boolean)'::regprocedure,
  'v_changed text := '''';', 'v_changed text := ''''; v_bill jsonb;');
select app._patch_function('app.mark_packed(uuid,text,jsonb,boolean)'::regprocedure,
$old$  if v_changed <> '' then
    perform app.notify_staff('orders', 5::smallint, 'packed_qty_changed', 'Packed quantity changed on ' || o.order_no,
      v_changed, '/orders/' || p_order, jsonb_build_object('order_id', p_order));
  end if;$old$,
$new$  if v_changed <> '' then
    v_bill := app.rebill_packed(p_order);
    select * into o from app.orders where id = p_order;
    v_changed := v_changed || 'Total: ' || to_char((v_bill ->> 'total_before')::numeric, 'FM999,999,990.00')
      || ' → ' || to_char(o.total, 'FM999,999,990.00')
      || case when o.paid_amount > o.total then '. PAID MORE THAN THE NEW TOTAL by '
           || to_char(o.paid_amount - o.total, 'FM999,999,990.00') || ' — refund or credit the customer.' else '' end;
    perform app.notify_staff('orders', 5::smallint, 'packed_qty_changed', 'Packed quantity changed on ' || o.order_no,
      v_changed, '/orders/' || p_order, jsonb_build_object('order_id', p_order));
    perform app.notify_customer(o.customer_id, 'order_changed', 'Order ' || o.order_no || ': packed quantity changed, total updated',
      null, '/orders/' || p_order, jsonb_build_object('order_id', p_order));
  end if;$new$);

-- ---------------------------------------------------------------------
-- 2. ORDER CUT-OFF + EARLIEST DELIVERY DAY
-- Before the cut-off: earliest = today + lead days. After: one day more.
-- ---------------------------------------------------------------------
create or replace function app.earliest_delivery_date(p_now timestamptz default now()) returns date
language plpgsql stable security definer set search_path = app, public as $$
declare
  v_cut text := nullif(trim(coalesce(app.setting('order_cutoff_time') #>> '{}', '')), '');
  v_lead int := greatest(app.setting_num('order_lead_days', 1), 0)::int;
  v_local timestamp := p_now at time zone 'Asia/Manila';
begin
  if v_cut is null then return v_local::date; end if;          -- no cut-off set: rule is off
  return v_local::date + v_lead + case when v_local::time >= v_cut::time then 1 else 0 end;
end $$;

select app._patch_function('app.validate_order_rules(jsonb,jsonb,text,uuid)'::regprocedure,
$old$      v_errors := v_errors || jsonb_build_object('code', 'date_in_past');
    elsif extract(dow$old$,
$new$      v_errors := v_errors || jsonb_build_object('code', 'date_in_past');
    elsif p_source in ('portal','agent') and v_date < app.earliest_delivery_date() then
      v_errors := v_errors || jsonb_build_object('code', 'date_too_soon', 'earliest', app.earliest_delivery_date(),
        'cutoff', app.setting('order_cutoff_time') #>> '{}');
    elsif extract(dow$new$);

select app._patch_function('app.checkout_options(uuid)'::regprocedure,
$old$      'today', app.today(),$old$,
$new$      'today', app.today(),
      'earliest_date', app.earliest_delivery_date(),
      'cutoff_time', app.setting('order_cutoff_time') #>> '{}',
      'lead_days', app.setting_num('order_lead_days', 1),
      'prepaid_verify_below', app.setting('prepaid_verify_below'),$new$);

-- ---------------------------------------------------------------------
-- 3. WAREHOUSE HANDS OVER PICKUP ORDERS (anyone who may pack)
-- ---------------------------------------------------------------------
select app._patch_function('app.mark_delivered(uuid,text,numeric,text)'::regprocedure,
$old$  if not app.can('deliveries', 3::smallint) then raise exception 'Not allowed.' using errcode = 'P0001'; end if;$old$,
$new$  if not (app.can('deliveries', 3::smallint) or (o.delivery_method = 'pickup' and app.can('packing', 3::smallint))) then
    raise exception 'Not allowed.' using errcode = 'P0001';
  end if;
  if coalesce(p_cod, 0) > 0 and not app.can('payments', 2::smallint) then
    raise exception 'You cannot record cash. Ask the office to record the payment.' using errcode = 'P0001';
  end if;$new$);

-- ---------------------------------------------------------------------
-- 4. REMINDER: NEW ORDERS WAITING TO BE CONFIRMED
-- One reminder after the set minutes, repeated every 12 hours while still New.
-- ---------------------------------------------------------------------
create or replace function app.job_remind_new_orders() returns int
language plpgsql security definer set search_path = app, public as $$
declare v_min int := app.setting_num('new_order_reminder_minutes', 30)::int; r record; v_n int := 0;
begin
  if v_min <= 0 then return 0; end if;
  for r in select o.id, o.order_no, o.created_at, c.name from app.orders o join app.customers c on c.id = o.customer_id
           where o.status = 'new' and o.deleted_at is null
             and o.created_at < now() - make_interval(mins => v_min)
             and (o.new_reminded_at is null or o.new_reminded_at < now() - interval '12 hours')
           order by o.created_at loop
    perform app.notify_staff('orders', 3::smallint, 'new_order_waiting', 'Still waiting: order ' || r.order_no || ' — ' || r.name,
      'Placed ' || to_char(r.created_at at time zone 'Asia/Manila', 'Mon DD, HH12:MI AM') || '. Please confirm or cancel it.',
      '/orders/' || r.id, jsonb_build_object('order_id', r.id, 'sound', true));
    update app.orders set new_reminded_at = now() where id = r.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke execute on function app.job_remind_new_orders() from public, authenticated;

select app._patch_function('app.run_daily_jobs()'::regprocedure,
  'perform app.job_lock_agents();', 'perform app.job_lock_agents();
  perform app.job_remind_new_orders();');

do $cron$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('sunny-new-order-reminder', '*/10 * * * *', 'select app.job_remind_new_orders()');
  end if;
exception when others then
  raise notice 'Supabase Cron not set up (%). The daily job sends the reminder instead.', sqlerrm;
end $cron$;

-- ---------------------------------------------------------------------
-- 5. PAYMENT FIRST for small prepaid orders (Settings: prepaid_verify_below)
-- Boss / Admin (orders level 5) may start packing anyway.
-- ---------------------------------------------------------------------
create or replace function app.payment_first_needed(p_order uuid) returns boolean
language sql stable security definer set search_path = app, public as $$
  select coalesce((
    select o.payment_method in ('bank_transfer', 'gcash', 'maya') and o.payment_status <> 'paid'
       and jsonb_typeof(app.setting('prepaid_verify_below')) = 'number'
       and o.total < (app.setting('prepaid_verify_below') #>> '{}')::numeric
    from app.orders o where o.id = p_order), false)
$$;

select app._patch_function('app.set_order_status(uuid,text,text)'::regprocedure,
$old$    perform app.build_packing_checks(p_order);$old$,
$new$    if app.payment_first_needed(p_order) and not app.can('orders', 5::smallint) then
      raise exception 'Payment first: this order must be paid and verified before packing.' using errcode = 'P0001';
    end if;
    perform app.build_packing_checks(p_order);$new$);

-- ---------------------------------------------------------------------
-- 6. OVERDUE CUSTOMER + NEW CREDIT ORDER -> flagged to the boss
--    (and tell the customer when a small prepaid order needs payment first)
-- ---------------------------------------------------------------------
select app._patch_function('app.place_order(jsonb)'::regprocedure,
$old$  if v_source in ('staff','agent') then
    perform app.notify_customer(v_customer, 'order_placed_for_you'$old$,
$new$  if v_pay like 'credit_%' and exists (select 1 from app.orders x where x.customer_id = v_customer and x.deleted_at is null
       and x.status <> 'cancelled' and x.id <> v_id
       and (x.payment_status = 'overdue' or (x.payment_status <> 'paid' and x.due_date < app.today()))) then
    update app.orders set overdue_flagged = true where id = v_id;
    perform app.notify_staff('orders', 5::smallint, 'overdue_customer_order', 'Overdue customer ordered on credit: ' || c.name,
      'Order ' || v_no || ' · unpaid overdue: ' || to_char((select coalesce(sum(x.total - x.paid_amount), 0) from app.orders x
        where x.customer_id = v_customer and x.deleted_at is null and x.status <> 'cancelled' and x.id <> v_id
          and (x.payment_status = 'overdue' or (x.payment_status <> 'paid' and x.due_date < app.today()))), 'FM999,999,990.00'),
      '/orders/' || v_id, jsonb_build_object('order_id', v_id));
  end if;
  if app.payment_first_needed(v_id) then
    perform app.notify_customer(v_customer, 'payment_first', 'Order ' || v_no || ': please pay and upload your proof',
      'We pack this order after your payment is verified.', '/orders/' || v_id, jsonb_build_object('order_id', v_id));
  end if;
  if v_source in ('staff','agent') then
    perform app.notify_customer(v_customer, 'order_placed_for_you'$new$);

-- ---------------------------------------------------------------------
-- Orders view: new columns at the end (flag, re-billed mark, payment-first mark)
-- ---------------------------------------------------------------------
create or replace view app.v_orders with (security_invoker = true) as
select o.id, o.order_no, o.customer_id, c.name as customer_name, o.source, o.placed_by, o.agent_id, ag.name as agent_name,
  o.status, o.cancel_reason, o.delivery_date, o.time_window, o.delivery_method, o.courier_name,
  case when app.field_on('customer_address') then o.delivery_address end as delivery_address,
  case when app.field_on('customer_address') then o.lat end as lat,
  case when app.field_on('customer_address') then o.lng end as lng,
  case when app.field_on('customer_contact') then c.phone end as customer_phone,
  case when app.field_on('customer_contact') then c.contact_person end as contact_person,
  o.payment_method, o.payment_status, o.due_date,
  case when app.field_on('price') then o.subtotal end as subtotal,
  case when app.field_on('price') then o.tier_discount end as tier_discount,
  case when app.field_on('price') then o.voucher_discount end as voucher_discount,
  case when app.field_on('price') then o.manual_discount end as manual_discount,
  o.manual_discount_reason, o.manual_discount_flagged,
  case when app.field_on('price') then o.delivery_fee end as delivery_fee,
  case when app.field_on('price') then o.vatable_sales end as vatable_sales,
  case when app.field_on('price') then o.vat_exempt_sales end as vat_exempt_sales,
  case when app.field_on('price') then o.vat_amount end as vat_amount,
  case when app.field_on('price') then o.total end as total,
  case when app.field_on('payment_details') or app.field_on('price') then o.paid_amount end as paid_amount,
  case when app.field_on('commission_rates') or app.can('agents', 1::smallint) then o.commission_base end as commission_base,
  o.notes, o.internal_notes, o.bir_invoice_no, o.changed_by_staff,
  o.confirmed_at, o.packed_at, o.packing_photo_path, o.delivered_at, o.completed_at, o.cancelled_at,
  d.driver_id, dp.full_name as driver_name, d.status as delivery_status, d.scheduled_date, d.proof_path as delivery_proof_path,
  d.cod_collected,
  o.created_at, o.updated_at, o.deleted_at,
  o.overdue_flagged, o.rebilled_at,
  (o.status in ('new', 'confirmed') and app.payment_first_needed(o.id)) as payment_first
from app.orders o
join app.customers c on c.id = o.customer_id
left join app.agents ag on ag.id = o.agent_id
left join app.deliveries d on d.order_id = o.id and d.deleted_at is null
left join app.profiles dp on dp.id = d.driver_id;
