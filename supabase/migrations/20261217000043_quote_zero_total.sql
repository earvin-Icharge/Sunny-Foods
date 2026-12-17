-- 0043 Order price: an order whose paid lines add up to ₱0 no longer stops with "division by zero" (0.11.0).
--
-- Found 2026-12-17 by the full browser run (t51 stopped once; it had passed before). Since the first build
-- (migration 0007), app.quote_order shares the order discount across the lines with
--     case when ... v_base_sum = 0 then 0 when ... sum(round(v_alloc_total * base / v_base_sum, 2)) over () ...
-- A CASE does not protect a division inside a window sum: the database works out the window sum for every row
-- before it looks at the CASE. The first runs on a connection passed, because the database plans them with the
-- real values and drops the unused branch; after about five runs it keeps one plan for all values, and an order
-- whose paid lines add up to 0 (for example only a product priced ₱0) failed with "division by zero".
-- Fix: the division itself is safe (nullif). Nothing else in the function is changed: the text below is the
-- function as loaded after migration 0041, with "/ v_base_sum" replaced by "/ nullif(v_base_sum, 0)" (3 places).
-- For every order that worked before, the answer is the same.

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
           when y.rn = 1 then v_alloc_total - coalesce(sum(case when y.is_free then 0 else round(v_alloc_total * y.base / nullif(v_base_sum, 0), 2) end)
                 over (), 0) + round(v_alloc_total * y.base / nullif(v_base_sum, 0), 2)
           else round(v_alloc_total * y.base / nullif(v_base_sum, 0), 2) end as od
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
