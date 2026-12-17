-- 0.10.0  Free sauce packs on an order.
--
-- Earvin, 17 Dec 2026: while a customer's order is handled, office staff choose to give sauce packs or not, and type
--   how many. The packs are free and are counted from the stock of the sauces themselves.
--
-- How it is stored: a sauce pack is one more line of the order (app.order_items) with price 0, is_free = true and
--   price_source = 'sauce'. Because it is an ordinary order line, everything that already works for order lines
--   works for it: the stock is held while the order is New / Confirmed / Packing (app.product_reserved), it is on
--   the packing list (app.build_packing_checks) and the stock is taken out when the order is packed
--   (app.mark_packed). Regular price and line amounts are 0, so the subtotal, discounts, VAT, total, commission and
--   re-billing of the order do not change.
-- Which products can be given: products of a category marked is_sauce ("Sauces" from the start). Only the Owner
--   can change that mark.
-- Who can give: office staff only (staff app, orders level 2 when placing an order, level 3 on an existing order,
--   the same levels as placing and editing an order). Agents and customers only see the packs on the order.
-- When: while the order is New or Confirmed (before packing starts), the same as editing an order.
-- No words for people are saved by the database (lesson L-044): refused saves return a code; the screens show
--   the text from messages/<language>.

-- 1. which products can be given as free sauce packs
alter table app.categories add column is_sauce boolean not null default false;
comment on column app.categories.is_sauce is 'Products of this category can be given free with an order (sauce packs). Only the Owner can change it.';
update app.categories set is_sauce = true where name = 'Sauces' and deleted_at is null;

create or replace function app.guard_category_sauce()
returns trigger
language plpgsql
security definer
set search_path to 'app', 'public'
as $function$
begin
  if auth.uid() is null or app.is_owner() then return new; end if;
  if (tg_op = 'INSERT' and new.is_sauce) or (tg_op = 'UPDATE' and new.is_sauce is distinct from old.is_sauce) then
    raise exception 'Only the Owner can choose which products are given free.' using errcode = 'P0001';
  end if;
  return new;
end $function$;
create trigger categories_sauce_guard before insert or update on app.categories
  for each row execute function app.guard_category_sauce();

-- 2. a sauce pack is an order line with its own mark
alter table app.order_items drop constraint order_items_price_source_check;
alter table app.order_items add constraint order_items_price_source_check
  check (price_source = any (array['special'::text, 'tier'::text, 'employee'::text, 'regular'::text, 'free'::text, 'sauce'::text]));

-- 3. the sauces the order screens offer, with the stock that is still free (null when the person may not see stock)
create or replace function app.sauce_products()
returns jsonb
language sql
stable
security definer
set search_path to 'app', 'public'
as $function$
  select case when app.is_staff() and app.can('orders', 1::smallint) then (
    select coalesce(jsonb_agg(jsonb_build_object('id', pr.id, 'name', pr.name, 'name_zh_hans', pr.name_zh_hans,
        'name_zh_hant', pr.name_zh_hant, 'name_tl', pr.name_tl, 'sku', pr.sku, 'unit', pr.unit,
        'available', case when app.field_on('stock_qty') then app.product_stock(pr.id) - app.product_reserved(pr.id) end)
      order by c.sort, pr.name), '[]'::jsonb)
    from app.products pr join app.categories c on c.id = pr.category_id
    where c.is_sauce and c.active and c.deleted_at is null and pr.active and pr.deleted_at is null and pr.archived_at is null)
  else '[]'::jsonb end
$function$;

-- 4. what is wrong with a list of sauce packs [{product_id, qty}] (codes; empty = nothing wrong)
create or replace function app.sauce_errors(p_items jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'app', 'public'
as $function$
declare v jsonb := '[]'::jsonb;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then return v; end if;
  if not (app.is_staff() and app.can('orders', 2::smallint)) then
    return jsonb_build_array(jsonb_build_object('code', 'sauce_not_allowed'));
  end if;
  if exists (select 1 from jsonb_to_recordset(p_items) as i(product_id uuid, qty numeric)
             where i.qty is null or i.qty <= 0 or i.qty <> trunc(i.qty)) then
    v := v || jsonb_build_object('code', 'sauce_qty_invalid');
  end if;
  if exists (select 1 from jsonb_to_recordset(p_items) as i(product_id uuid, qty numeric)
             where not exists (select 1 from app.products pr join app.categories c on c.id = pr.category_id
               where pr.id = i.product_id and pr.active and pr.deleted_at is null and pr.archived_at is null
                 and c.is_sauce and c.active and c.deleted_at is null)) then
    v := v || jsonb_build_object('code', 'sauce_product_invalid');
  end if;
  return v;
end $function$;

-- 5. save the sauce packs of an order (internal: the callers below check who may do it).
--    One line per sauce. A changed number changes the line; a sauce no longer given is moved to Trash like any order line.
create or replace function app.write_sauce_lines(p_order uuid, p_items jsonb)
returns void
language plpgsql
security definer
set search_path to 'app', 'public'
as $function$
declare v jsonb;   -- one entry per sauce: [{product_id, qty, ord}]
begin
  select coalesce(jsonb_agg(jsonb_build_object('product_id', x.product_id, 'qty', x.qty, 'ord', x.ord)), '[]'::jsonb) into v
  from (select i.product_id, sum(i.qty) as qty, min(i.ord)::int as ord
        from rows from (jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as (product_id uuid, qty numeric)) with ordinality as i(product_id, qty, ord)
        where i.qty > 0 group by i.product_id) x;

  update app.order_items i set deleted_at = now()
  where i.order_id = p_order and i.deleted_at is null and i.price_source = 'sauce'
    and not exists (select 1 from jsonb_to_recordset(v) as s(product_id uuid, qty numeric, ord int) where s.product_id = i.product_id);
  update app.order_items i set qty = s.qty
  from jsonb_to_recordset(v) as s(product_id uuid, qty numeric, ord int)
  where i.order_id = p_order and i.deleted_at is null and i.price_source = 'sauce' and i.product_id = s.product_id and i.qty <> s.qty;
  insert into app.order_items (order_id, product_id, product_name, sku, unit, qty, regular_price, unit_price, price_source,
    line_subtotal, line_total, line_discount, net_amount, vat_type, is_free, free_reason, sort)
  select p_order, pr.id, pr.name, pr.sku, pr.unit, s.qty, 0, 0, 'sauce', 0, 0, 0, 0, pr.vat_type, true, null, 2000 + s.ord
  from jsonb_to_recordset(v) as s(product_id uuid, qty numeric, ord int) join app.products pr on pr.id = s.product_id
  where not exists (select 1 from app.order_items i where i.order_id = p_order and i.deleted_at is null
                    and i.price_source = 'sauce' and i.product_id = s.product_id);
end $function$;
revoke execute on function app.write_sauce_lines(uuid, jsonb) from public, authenticated;

-- 6. give / change / remove the sauce packs of an existing order (the panel on the staff order page)
create or replace function app.set_order_sauce(p_order uuid, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path to 'app', 'public'
as $function$
declare o app.orders; v_errors jsonb;
begin
  select * into o from app.orders where id = p_order and deleted_at is null for update;
  if o.id is null then raise exception 'Order not found.' using errcode = 'P0001'; end if;
  if not (app.is_staff() and app.can('orders', 3::smallint) and app.in_scope('orders', o.placed_by)) then
    raise exception 'Not allowed.' using errcode = 'P0001';
  end if;
  if o.status not in ('new','confirmed') then
    raise exception 'Sauce packs can be changed only while the order is New or Confirmed.' using errcode = 'P0001';
  end if;
  v_errors := app.sauce_errors(coalesce(p_items, '[]'::jsonb));
  if jsonb_array_length(v_errors) > 0 then return jsonb_build_object('ok', false, 'errors', v_errors); end if;
  perform app.write_sauce_lines(p_order, coalesce(p_items, '[]'::jsonb));
  return jsonb_build_object('ok', true, 'errors', '[]'::jsonb);
end $function$;

-- 7. re-pricing an order (place / edit) keeps its sauce packs: they are not part of the price calculation
CREATE OR REPLACE FUNCTION app.write_order_lines(p_order uuid, q jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare o app.orders; d jsonb;
begin
  select * into o from app.orders where id = p_order;
  update app.order_items set deleted_at = now() where order_id = p_order and deleted_at is null and price_source <> 'sauce';
  update app.order_discounts set deleted_at = now() where order_id = p_order and deleted_at is null;
  update app.voucher_redemptions set status = 'voided' where order_id = p_order and status = 'active';

  insert into app.order_items (order_id, product_id, product_name, sku, unit, qty, regular_price, unit_price, price_source,
    line_subtotal, line_total, line_discount, net_amount, vat_type, is_free, free_reason, sort)
  select p_order, (x ->> 'product_id')::uuid, x ->> 'product_name', x ->> 'sku', x ->> 'unit', (x ->> 'qty')::numeric,
    (x ->> 'regular_price')::numeric, (x ->> 'unit_price')::numeric, x ->> 'price_source',
    (x ->> 'line_subtotal')::numeric, (x ->> 'line_total')::numeric, (x ->> 'line_discount')::numeric, (x ->> 'net')::numeric,
    x ->> 'vat_type', (x ->> 'is_free')::boolean, x ->> 'free_reason', (x ->> 'sort')::int
  from jsonb_array_elements(q -> 'lines') x;

  for d in select * from jsonb_array_elements(q -> 'discounts') loop
    insert into app.order_discounts (order_id, kind, label, voucher_id, code, amount, affects_total)
    values (p_order, d ->> 'kind', coalesce(d ->> 'label', d ->> 'kind'), nullif(d ->> 'voucher_id', '')::uuid, d ->> 'code',
            (d ->> 'amount')::numeric, coalesce((d ->> 'affects_total')::boolean, true));
  end loop;
  insert into app.voucher_redemptions (voucher_id, order_id, customer_id, amount)
  select (a ->> 'voucher_id')::uuid, p_order, o.customer_id,
    coalesce((a ->> 'discount')::numeric, 0) + coalesce((a ->> 'delivery_discount')::numeric, 0)
  from jsonb_array_elements(q -> 'applied_vouchers') a;

  update app.orders set
    subtotal = (q ->> 'subtotal')::numeric, tier_discount = (q ->> 'tier_discount')::numeric,
    voucher_discount = (q ->> 'voucher_discount')::numeric, manual_discount = (q ->> 'manual_discount')::numeric,
    manual_discount_reason = q ->> 'manual_discount_reason',
    manual_discount_flagged = (q ->> 'manual_discount')::numeric > 0,
    delivery_fee = (q ->> 'delivery_fee')::numeric, vatable_sales = (q ->> 'vatable_sales')::numeric,
    vat_exempt_sales = (q ->> 'vat_exempt_sales')::numeric, vat_amount = (q ->> 'vat_amount')::numeric,
    total = (q ->> 'total')::numeric, commission_base = (q ->> 'commission_base')::numeric,
    calc_snapshot = jsonb_build_object('settings', q -> 'settings', 'discounts', q -> 'discounts',
      'applied_vouchers', q -> 'applied_vouchers', 'at', now())
  where id = p_order;
end $function$;

-- 8. a new staff order can carry sauce packs: p -> 'free_sauce' = [{product_id, qty}]
CREATE OR REPLACE FUNCTION app.place_order(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare
  v_customer uuid := (p ->> 'customer_id')::uuid;
  v_source text := app.order_source_for(v_customer);
  q jsonb; v_errors jsonb; c app.customers; v_id uuid; v_no text; v_addr text; v_lat numeric; v_lng numeric;
  v_pay text := p ->> 'payment_method'; v_overdue numeric;
begin
  if v_source is null then raise exception 'You cannot place orders for this customer.' using errcode = 'P0001'; end if;
  select * into c from app.customers where id = v_customer;
  q := app.quote_order(p || jsonb_build_object('record_attempt', false));
  v_errors := coalesce(q -> 'errors', '[]'::jsonb) || app.validate_order_rules(p, q, v_source);
  if jsonb_typeof(q -> 'voucher') = 'object' and not coalesce((q -> 'voucher' ->> 'ok')::boolean, false) then
    v_errors := v_errors || jsonb_build_object('code', 'voucher_' || (q -> 'voucher' ->> 'reason'));
  end if;
  if jsonb_typeof(p -> 'free_sauce') = 'array' then v_errors := v_errors || app.sauce_errors(p -> 'free_sauce'); end if;
  if jsonb_array_length(v_errors) > 0 then
    return jsonb_build_object('ok', false, 'errors', v_errors, 'quote', q);
  end if;
  if v_pay is null then v_pay := case when c.payment_terms in ('credit_7','credit_15','credit_30') then c.payment_terms else 'cod' end; end if;

  -- delivery address
  if nullif(p ->> 'address_id', '') is not null then
    select address, lat, lng into v_addr, v_lat, v_lng from app.customer_addresses
      where id = (p ->> 'address_id')::uuid and customer_id = v_customer and deleted_at is null;
  end if;
  v_addr := coalesce(v_addr, nullif(p ->> 'delivery_address', ''), c.address);
  v_lat := coalesce(v_lat, nullif(p ->> 'lat', '')::numeric, c.lat);
  v_lng := coalesce(v_lng, nullif(p ->> 'lng', '')::numeric, c.lng);
  if p ->> 'delivery_method' = 'pickup' then v_addr := coalesce(app.setting('pickup_address') #>> '{}', 'Pickup'); end if;

  insert into app.orders (customer_id, source, placed_by, agent_id, delivery_date, time_window, delivery_method, courier_name,
    delivery_address, lat, lng, payment_method, notes, internal_notes)
  values (v_customer, v_source, auth.uid(),
    case when v_source = 'agent' then app.my_agent_id() else c.agent_id end,
    nullif(p ->> 'delivery_date', '')::date, p ->> 'time_window', coalesce(p ->> 'delivery_method', c.default_delivery_method),
    p ->> 'courier_name', v_addr, v_lat, v_lng, v_pay, p ->> 'notes',
    case when v_source = 'staff' then p ->> 'internal_notes' end)
  returning id, order_no into v_id, v_no;

  perform app.write_order_lines(v_id, q);
  if jsonb_typeof(p -> 'free_sauce') = 'array' then perform app.write_sauce_lines(v_id, p -> 'free_sauce'); end if;
  perform app.calc_commissions(v_id);

  if v_source = 'staff' and (p ->> 'confirm_now')::boolean then
    update app.orders set status = 'confirmed', confirmed_at = now(), confirmed_by = auth.uid() where id = v_id;
  end if;
  if (q ->> 'manual_discount')::numeric > 0 then
    perform app.notify_staff('orders', 5::smallint, 'manual_discount', 'Manual discount on ' || v_no,
      q ->> 'manual_discount_reason', '/orders/' || v_id, jsonb_build_object('order_id', v_id, 'amount', q ->> 'manual_discount', 'tk', 'manual_discount', 'v', jsonb_build_object('no', v_no)));
  end if;
  if v_source in ('portal','agent') then
    perform app.notify_staff('orders', 1::smallint, 'new_order', 'New order ' || v_no || ' — ' || c.name,
      to_char((q ->> 'total')::numeric, 'FM999,999,990.00'), '/orders/' || v_id, jsonb_build_object('order_id', v_id, 'sound', true, 'tk', 'new_order', 'v', jsonb_build_object('no', v_no, 'customer', c.name)));
  end if;
  if v_pay like 'credit_%' and exists (select 1 from app.orders x where x.customer_id = v_customer and x.deleted_at is null
       and x.status <> 'cancelled' and x.id <> v_id
       and (x.payment_status = 'overdue' or (x.payment_status <> 'paid' and x.due_date < app.today()))) then
    update app.orders set overdue_flagged = true where id = v_id;
    v_overdue := (select coalesce(sum(x.total - x.paid_amount), 0) from app.orders x
        where x.customer_id = v_customer and x.deleted_at is null and x.status <> 'cancelled' and x.id <> v_id
          and (x.payment_status = 'overdue' or (x.payment_status <> 'paid' and x.due_date < app.today())));
    perform app.notify_staff('orders', 5::smallint, 'overdue_customer_order', 'Overdue customer ordered on credit: ' || c.name,
      'Order ' || v_no || ' · unpaid overdue: ' || to_char(v_overdue, 'FM999,999,990.00'),
      '/orders/' || v_id, jsonb_build_object('order_id', v_id, 'tk', 'overdue_customer_order', 'v', jsonb_build_object('customer', c.name), 'b', jsonb_build_array(jsonb_build_object('k', 'overdue_customer_order_body', 'v', jsonb_build_object('no', v_no, 'amount', to_char(v_overdue, 'FM999,999,990.00'))))));
  end if;
  if app.payment_first_needed(v_id) then
    perform app.notify_customer(v_customer, 'payment_first', 'Order ' || v_no || ': please pay and upload your proof',
      'We pack this order after your payment is verified.', '/orders/' || v_id, jsonb_build_object('order_id', v_id,
      'tk', 'payment_first', 'v', jsonb_build_object('no', v_no), 'b', jsonb_build_array(jsonb_build_object('k', 'payment_first_body'))));
  end if;
  if v_source in ('staff','agent') then
    perform app.notify_customer(v_customer, 'order_placed_for_you', 'Order ' || v_no || ' was placed for you', null,
      '/orders/' || v_id, jsonb_build_object('order_id', v_id, 'tk', 'order_placed_for_you', 'v', jsonb_build_object('no', v_no)));
  end if;
  return jsonb_build_object('ok', true, 'order_id', v_id, 'order_no', v_no, 'quote', q);
end $function$;

-- 9. editing an order: the sauce packs change only when the list is sent (p ? 'free_sauce'); otherwise they stay
CREATE OR REPLACE FUNCTION app.edit_order(p_order uuid, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare o app.orders; q jsonb; v_errors jsonb;
begin
  select * into o from app.orders where id = p_order and deleted_at is null;
  if o.id is null then raise exception 'Order not found.' using errcode = 'P0001'; end if;
  if not (app.is_staff() and app.can('orders', 3::smallint) and app.in_scope('orders', o.placed_by)) then
    raise exception 'Not allowed.' using errcode = 'P0001';
  end if;
  if o.status not in ('new','confirmed') then raise exception 'Only New or Confirmed orders can be edited.' using errcode = 'P0001'; end if;
  if not (p ? 'voucher_code') then
    p := p || jsonb_build_object('voucher_code', (select code from app.order_discounts where order_id = p_order
      and deleted_at is null and code is not null limit 1));
  end if;
  q := app.quote_order(p || jsonb_build_object('customer_id', o.customer_id, 'order_id', p_order,
    'delivery_method', coalesce(p ->> 'delivery_method', o.delivery_method)));
  v_errors := coalesce(q -> 'errors', '[]'::jsonb);
  if jsonb_typeof(p -> 'free_sauce') = 'array' then v_errors := v_errors || app.sauce_errors(p -> 'free_sauce'); end if;
  if jsonb_array_length(v_errors) > 0 then return jsonb_build_object('ok', false, 'errors', v_errors, 'quote', q); end if;
  perform app.write_order_lines(p_order, q);
  if jsonb_typeof(p -> 'free_sauce') = 'array' then perform app.write_sauce_lines(p_order, p -> 'free_sauce'); end if;
  update app.orders set
    delivery_date = coalesce(nullif(p ->> 'delivery_date', '')::date, delivery_date),
    time_window = coalesce(p ->> 'time_window', time_window),
    delivery_method = coalesce(p ->> 'delivery_method', delivery_method),
    payment_method = coalesce(p ->> 'payment_method', payment_method),
    courier_name = coalesce(p ->> 'courier_name', courier_name),
    internal_notes = coalesce(p ->> 'internal_notes', internal_notes),
    changed_by_staff = true
  where id = p_order;
  perform app.calc_commissions(p_order);
  perform app.notify_customer(o.customer_id, 'order_changed', 'Order ' || o.order_no || ' was updated by Sunny Foods',
    p ->> 'change_note', '/orders/' || p_order, jsonb_build_object('order_id', p_order, 'tk', 'order_changed', 'v', jsonb_build_object('no', o.order_no)));
  return jsonb_build_object('ok', true, 'quote', q);
end $function$;
