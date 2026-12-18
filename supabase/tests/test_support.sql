-- =====================================================================
-- TEST COPIES ONLY (loaded by supabase/tests/load.sh after the migrations; never applied to the real database).
-- Since 0046 (0.13.0) finished packs come only from Pack meat, which needs a raw batch, a pack weight and the
-- packaging of each product. Older tests only need "some packs in stock": test_support.stock_packs gives them
-- that in one step, the way app.stock_in('product', ...) did before 0046 (same arguments, same rights check).
-- =====================================================================
create schema if not exists test_support;
grant usage on schema test_support to authenticated;

create or replace function test_support.stock_packs(p_product uuid, p_batch_no text, p_production date, p_expiry date,
  p_location text, p_qty numeric, p_notes text default null) returns uuid
language plpgsql security definer set search_path = app, public as $$
declare v_batch uuid;
begin
  if not app.can('inventory', 2::smallint) then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  if p_qty <= 0 then raise exception 'Quantity must be more than 0.' using errcode = 'P0001'; end if;
  insert into app.batches (item_type, product_id, batch_no, production_date, expiry_date, location, received_qty, notes)
  values ('product', p_product, p_batch_no, p_production, p_expiry, coalesce(p_location, 'freezer_1'), p_qty, p_notes)
  returning id into v_batch;
  insert into app.stock_movements (item_type, product_id, batch_id, qty, kind, reason)
  values ('product', p_product, v_batch, p_qty, 'stock_in', p_notes);
  return v_batch;
end $$;
grant execute on function test_support.stock_packs(uuid, text, date, date, text, numeric, text) to authenticated;
