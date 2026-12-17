-- 0.10.2  The pack weight on every order line.
--
-- Earvin, 17 Dec 2026: "show the weight on orders, packing lists and receipts too" (after 0.10.1 put the pack
--   weight beside the price on the product lists; the same product is sold in two pack sizes).
--
-- How it is stored: an order line already keeps its own copy of the product's name, code, unit and price as they
--   were when the order was made. The pack weight (grams) is kept the same way, in app.order_items.pack_weight_g,
--   so an old order, packing list or receipt keeps the weight that was sold, also when the product's weight is
--   changed later. Empty = the product had no weight saved (the screens then show none; 0 and "nothing" stay apart).
-- Who fills it: one trigger on the table, so every way a line is made (customer, agent and staff orders, an edited
--   order, free sauce packs) gets it; no order function is changed.
-- The screens build the words ("500 g", "1 kg") from the number (src/lib/format.ts); nothing a person reads is
--   saved by the database (lesson L-044).

-- 1. the column: empty for a product without a weight
alter table app.order_items add column pack_weight_g numeric(10,2) default null;
comment on column app.order_items.pack_weight_g is 'Pack weight in grams, copied from the product when the line was made. Empty = the product had none.';

-- 2. every new line takes the product's weight as it is at that moment
create or replace function app.order_item_pack_weight()
returns trigger
language plpgsql
security definer
set search_path to 'app', 'public'
as $function$
begin
  if new.pack_weight_g is null then
    select p.pack_weight_g into new.pack_weight_g from app.products p where p.id = new.product_id;
  end if;
  return new;
end $function$;
create trigger order_items_pack_weight before insert on app.order_items
  for each row execute function app.order_item_pack_weight();

-- 3. lines made before today: the product's weight of today is the best that is known
update app.order_items i set pack_weight_g = p.pack_weight_g
from app.products p
where p.id = i.product_id and i.pack_weight_g is null and p.pack_weight_g is not null;

-- 4. the order-line view the screens read (same columns as before; the weight is added at the end)
create or replace view app.v_order_items with (security_invoker = true) as
 SELECT i.id,
    i.order_id,
    i.product_id,
    i.product_name,
    i.sku,
    i.unit,
    i.qty,
    i.packed_qty,
    i.is_free,
    i.free_reason,
    i.sort,
    i.vat_type,
    i.price_source,
        CASE
            WHEN app.field_on('price'::text) OR app.my_area() = 'portal'::text THEN i.regular_price
            ELSE NULL::numeric
        END AS regular_price,
        CASE
            WHEN app.field_on('price'::text) OR app.my_area() = 'portal'::text THEN i.unit_price
            ELSE NULL::numeric
        END AS unit_price,
        CASE
            WHEN app.field_on('price'::text) OR app.my_area() = 'portal'::text THEN i.line_subtotal
            ELSE NULL::numeric
        END AS line_subtotal,
        CASE
            WHEN app.field_on('price'::text) OR app.my_area() = 'portal'::text THEN i.line_total
            ELSE NULL::numeric
        END AS line_total,
        CASE
            WHEN app.field_on('price'::text) OR app.my_area() = 'portal'::text THEN i.line_discount
            ELSE NULL::numeric
        END AS line_discount,
        CASE
            WHEN app.field_on('price'::text) OR app.my_area() = 'portal'::text THEN i.net_amount
            ELSE NULL::numeric
        END AS net_amount,
    p.photo_path,
    p.storage,
    p.name_zh_hans,
    p.name_zh_hant,
    p.name_tl,
    i.deleted_at,
    i.pack_weight_g
   FROM app.order_items i
     JOIN app.products p ON p.id = i.product_id;

-- 5. the agent's order list: each line carries its weight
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
          'line_total', i.line_total, 'is_free', i.is_free, 'pack_weight_g', i.pack_weight_g) order by i.sort) from app.order_items i where i.order_id = o.id and i.deleted_at is null) end
    ) order by o.created_at desc)
    from app.orders o join app.customers c on c.id = o.customer_id
    where o.deleted_at is null and (o.agent_id = a.id or o.customer_id = any (app.agent_customer_ids(a.id)))
      and (p_month is null or date_trunc('month', o.created_at at time zone 'Asia/Manila') = date_trunc('month', p_month))), '[]'::jsonb);
end $function$

;
