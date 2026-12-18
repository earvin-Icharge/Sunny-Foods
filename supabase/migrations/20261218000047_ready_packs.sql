-- 0047 Ready packs at Stock in (v0.13.1; asked by Earvin, 2026-12-18:
-- "there should also be choices to add directly packed meat ... not everything is from raw meats to packaging").
-- Answers: boss, office and warehouse (inventory level 2, as Stock in); for good, not only the old stock;
-- the packaging was already used, so packaging stock does not change; no approval.
-- Only app.stock_in changes: packs come in as their own batch with a 'stock_in' movement (as before 0046);
-- packs made from raw meat still come only from Pack meat (kind 'packed').

create or replace function app.stock_in(p_item_type text, p_item uuid, p_batch_no text, p_production date, p_expiry date,
  p_location text, p_qty numeric, p_notes text default null) returns uuid
language plpgsql security definer set search_path = app, public as $$
declare v_batch uuid;
begin
  if not app.can('inventory', 2::smallint) then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  if p_item_type not in ('product', 'raw', 'material') then raise exception 'Invalid kind.' using errcode = 'P0001'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'Quantity must be more than 0.' using errcode = 'P0001'; end if;
  if p_item_type = 'product' then
    if not exists (select 1 from app.products where id = p_item and deleted_at is null) then
      raise exception 'Product not found.' using errcode = 'P0001';
    end if;
    -- packs are whole packs, as in Pack meat
    if p_qty <> trunc(p_qty) then raise exception 'Enter whole packs (1 or more).' using errcode = 'P0001'; end if;
  end if;
  if p_item_type = 'raw' and not exists (select 1 from app.raw_items where id = p_item and deleted_at is null) then
    raise exception 'Choose a raw meat or sauce.' using errcode = 'P0001';
  end if;
  if p_item_type = 'material' and not exists (select 1 from app.packaging_materials where id = p_item and deleted_at is null) then
    raise exception 'Choose a packaging material for each line.' using errcode = 'P0001';
  end if;
  insert into app.batches (item_type, product_id, raw_item_id, material_id, batch_no, production_date, expiry_date, location, received_qty, notes)
  values (p_item_type, case when p_item_type = 'product' then p_item end, case when p_item_type = 'raw' then p_item end,
          case when p_item_type = 'material' then p_item end,
          p_batch_no, p_production, p_expiry, coalesce(p_location, 'freezer_1'), p_qty, p_notes)
  returning id into v_batch;
  insert into app.stock_movements (item_type, product_id, raw_item_id, material_id, batch_id, qty, kind, reason)
  values (p_item_type, case when p_item_type = 'product' then p_item end, case when p_item_type = 'raw' then p_item end,
          case when p_item_type = 'material' then p_item end, v_batch, p_qty, 'stock_in', p_notes);
  return v_batch;
end $$;
