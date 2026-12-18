-- =====================================================================
-- REMOVE THE AGENT-APP SAMPLE DATA (loaded by supabase/sample/sample_agent_demo.sql).
-- Removes for good only what that script added: the SAMPLE customers (with their addresses and
-- agent links), the SAMPLE orders (with items, packing, deliveries, payments, commissions),
-- the SAMPLE stock batches and their stock lines, notifications about them, the sample prices
-- (only where the sample price is still there) and the "SAMPLE DATA" strip.
-- Keeps everything else: products, agents (also the boss's own agent record), staff, settings, and real
-- customers without orders (e.g. customers an agent added, waiting for approval; Earvin, 2026-12-15).
-- Every delete below is limited to the sample customers, orders and batches.
--
-- Safety: one transaction; it stops and changes nothing when
--   - the agent sample data is not loaded, or
--   - any order or stock batch exists that is NOT a sample one (real work started:
--     then the sample rows must be removed by hand with care), or
--   - a payout, transfer, settlement or stock count was made (they may hold sample commissions).
-- Any row it misses makes the database refuse the delete (links between tables), so nothing half-done stays.
-- Take a backup first.
-- =====================================================================
do $$
declare
  s jsonb := app.setting('sample_data');
  v_c uuid[]; v_o uuid[]; v_b text[]; v_bid uuid[]; v_loaded timestamptz; n bigint;
begin
  if s is null or s ->> 'kind' is distinct from 'agent_demo' then
    raise exception 'Stopped: the agent sample data is not loaded. Nothing was changed.';
  end if;
  v_c := array(select (x #>> '{}')::uuid from jsonb_array_elements(s -> 'customers') x);
  v_o := array(select (x #>> '{}')::uuid from jsonb_array_elements(s -> 'orders') x);
  v_b := array(select x #>> '{}' from jsonb_array_elements(s -> 'batches') x);
  v_bid := array(select id from app.batches where batch_no = any(v_b));
  v_loaded := (s ->> 'loaded_at')::timestamptz;

  if exists (select 1 from app.customers where not (id = any(v_c))) then
    raise notice 'keeping % customer(s) that are not sample ones (they have no orders)',
      (select count(*) from app.customers where not (id = any(v_c)));
  end if;
  if exists (select 1 from app.orders where not (customer_id = any(v_c))) then
    raise exception 'Stopped: there are orders for customers that are not sample ones. Nothing was changed.';
  end if;
  if exists (select 1 from app.batches where not (id = any(v_bid))) then
    raise exception 'Stopped: there is stock that is not sample stock. Nothing was changed.';
  end if;
  if exists (select 1 from app.commission_payouts) or exists (select 1 from app.commission_transfers)
     or exists (select 1 from app.agent_settlements) or exists (select 1 from app.stock_count_lines)
     or exists (select 1 from app.customer_users where customer_id = any(v_c)) then
    raise exception 'Stopped: a payout, transfer, settlement, stock count or customer login was made. Nothing was changed.';
  end if;

  perform set_config('app.allow_purge', 'on', true);   -- real delete on business tables, this transaction only

  -- every order now on the system is a sample one (checked above), including any order placed later for a sample customer
  v_o := array(select id from app.orders where customer_id = any(v_c));
  delete from app.order_packing_items where order_id = any(v_o);   -- packaging copied at Start packing (0045)
  delete from app.packaging_changes where order_id = any(v_o) or customer_id = any(v_c);   -- packaging changes (0045)
  delete from app.order_packing_checks where order_id = any(v_o);
  delete from app.order_discounts where order_id = any(v_o);
  delete from app.voucher_redemptions where order_id = any(v_o);
  delete from app.payment_proofs where order_id = any(v_o);
  delete from app.commission_adjustments where commission_id in (select id from app.commissions where order_id = any(v_o));
  delete from app.commissions where order_id = any(v_o);
  delete from app.payments where order_id = any(v_o);
  delete from app.deliveries where order_id = any(v_o);
  delete from app.stock_movements where order_id = any(v_o) or batch_id = any(v_bid);
  delete from app.order_items where order_id = any(v_o);
  delete from app.orders where id = any(v_o);
  get diagnostics n = row_count; raise notice 'removed % sample orders', n;
  delete from app.batches where id = any(v_bid);
  get diagnostics n = row_count; raise notice 'removed % sample stock batches', n;

  delete from app.cart_items where customer_id = any(v_c);
  delete from app.customer_prices where customer_id = any(v_c);
  delete from app.employee_limits where customer_id = any(v_c);
  delete from app.customer_addresses where customer_id = any(v_c);
  delete from app.agent_customers where customer_id = any(v_c);
  delete from app.customers where id = any(v_c);
  get diagnostics n = row_count; raise notice 'removed % sample customers', n;

  delete from app.notifications where created_at >= v_loaded and (
      data ->> 'customer_id' = any(v_c::text[]) or data ->> 'order_id' = any(v_o::text[])
      or link like any (array(select '%' || x || '%' from unnest(v_c::text[] || v_o::text[]) x))
      or title like '%SAMPLE%' or body like '%SAMPLE%'
      -- low-stock alerts made by the sample low-stock levels (their titles name the product, not SAMPLE)
      or (kind = 'low_stock' and data ->> 'key' in (select 'p:' || p.id from app.products p
            join jsonb_to_recordset(s -> 'prices') x(sku text, price numeric, low numeric) on x.sku = p.sku where x.low > 0)));

  -- sample prices and low-stock levels back to 0, only where the sample value is still there
  update app.products p set default_price = 0, low_stock_level = 0
    from jsonb_to_recordset(s -> 'prices') x(sku text, price numeric, low numeric)
    where p.sku = x.sku and p.default_price = x.price and p.low_stock_level = x.low;
  get diagnostics n = row_count; raise notice 'sample price set back to 0 on % product(s)', n;

  delete from app.app_settings where key = 'sample_data';
  if not exists (select 1 from app.orders) then perform setval('app.order_no_seq', 1, false); end if;

  -- history lines about the removed rows
  delete from app.audit_log where record_id::text = any(v_c::text[] || v_o::text[] || v_bid::text[])
     or (table_name = 'app_settings' and record_id::text = 'sample_data');
  raise notice 'Agent sample data removed.';
end $$;
