-- =====================================================================
-- 0046 PACK MEAT (0.13.0): raw meat in kg -> packs, with the packaging counted
-- (Earvin, 2026-12-18: "We want to capture how many meats are packed using certain packaging. We want to monitor
-- the use of packaging also." Flow: Stock in -> total weight of meat -> what meat to make -> pack weight ->
-- packaging used (must be in stock) -> how many packs and which packaging were used -> date and batch no. ->
-- view of the meat inventory. His answers: raw meat is stocked in kg; the vacuum bag, label and sticker are used
-- when the meat is packed; the left-over goes back to raw stock; sauces follow the same flow; "Meat and packing
-- should always go hand in hand": Pack meat for warehouse, office and boss; "we always do the packing" (no stock
-- in of finished packs); the warehouse types the expiry of the packs; only the boss enters and knows the price
-- of raw meat; office gets the same stock rights as the warehouse (Pack meat + Stock in + Adjust).)
--
-- A. New kind of stock 'raw' (app.raw_items, kind meat or sauce, counted in kg). Each product says which raw
--    item it is cut from (products.raw_item_id).
-- B. Stock in takes raw items (kg) and packaging only. Finished packs come only from Pack meat (app.pack_meat),
--    which in one step takes the raw kg out, puts the packs in a new batch, and takes the packaging out.
--    Packing waste is recorded as spoilage of the raw item; what is left over stays in the raw batch.
-- C. The product's packaging list has two parts (product_packaging.stage): 'pack' = used at Pack meat
--    (vacuum bag, label, sticker), 'order' = used when an order is packed (carton, ice pack). The existing lists
--    are the packing-time items, so they become 'pack'. The usual packaging of an order line (0.12.0
--    packaging_for, "Standard") is now the 'order' part only; customer and one-order packaging stay as they are.
-- D. The price of raw meat per kg is in app.raw_batch_costs: only the Owner reads or writes it (RLS and
--    app.set_raw_cost). Reports use it only for the Owner.
-- E. Nobody writes batches or stock movements directly any more: every writer is a security-definer function.
-- F. Office inventory access 1 -> 3 (same as the warehouse; big adjustments still wait for the boss).
-- G. Words a person reads are made in the app from text keys (notify.json, errors/server.json).
-- =====================================================================

-- A. Raw items --------------------------------------------------------
create table app.raw_items (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  name_zh_hans text, name_zh_hant text, name_tl text,
  kind text not null default 'meat' check (kind in ('meat', 'sauce')),
  storage text not null default 'frozen' check (storage in ('frozen', 'chilled', 'room')),
  low_stock_level numeric(12,3) not null default 0 check (low_stock_level >= 0),
  active boolean not null default true
);
select app.make_business_table('raw_items');
create policy raw_items_staff_read on app.raw_items for select to authenticated
  using (app.is_staff() and (app.can('products', 1::smallint) or app.can('inventory', 1::smallint) or app.can('packing', 1::smallint)));
create policy raw_items_staff_insert on app.raw_items for insert to authenticated
  with check (app.is_staff() and app.can('products', 2::smallint));
create policy raw_items_staff_update on app.raw_items for update to authenticated
  using (app.is_staff() and app.can('products', 3::smallint)) with check (app.is_staff() and app.can('products', 3::smallint));

alter table app.products add column raw_item_id uuid references app.raw_items (id);
create index products_raw_item_idx on app.products (raw_item_id) where deleted_at is null;

alter table app.product_packaging add column stage text not null default 'pack' check (stage in ('pack', 'order'));

-- stock tables learn the third kind
alter table app.batches add column raw_item_id uuid references app.raw_items (id);
alter table app.batches drop constraint batches_item_type_check, drop constraint batches_check;
alter table app.batches add constraint batches_item_type_check check (item_type in ('product', 'material', 'raw')),
  add constraint batches_check check (
    (item_type = 'product' and product_id is not null and material_id is null and raw_item_id is null)
    or (item_type = 'material' and material_id is not null and product_id is null and raw_item_id is null)
    or (item_type = 'raw' and raw_item_id is not null and product_id is null and material_id is null));
create index batches_raw_idx on app.batches (raw_item_id, expiry_date) where raw_item_id is not null;

alter table app.stock_count_lines add column raw_item_id uuid references app.raw_items (id);
alter table app.stock_count_lines drop constraint stock_count_lines_item_type_check;
alter table app.stock_count_lines add constraint stock_count_lines_item_type_check check (item_type in ('product', 'material', 'raw'));

-- B. Pack runs --------------------------------------------------------
create table app.pack_runs (
  id uuid primary key default gen_random_uuid(),
  run_no text not null unique,
  raw_item_id uuid not null references app.raw_items (id),
  raw_batch_id uuid not null references app.batches (id),
  product_id uuid not null references app.products (id),
  batch_id uuid not null references app.batches (id),          -- the new batch of packs
  weight_taken_kg numeric(12,3) not null check (weight_taken_kg > 0),
  packs integer not null check (packs > 0),
  pack_weight_g numeric(10,2) not null check (pack_weight_g > 0),
  packed_kg numeric(12,3) not null check (packed_kg > 0),
  waste_kg numeric(12,3) not null default 0 check (waste_kg >= 0),
  back_kg numeric(12,3) not null default 0 check (back_kg >= 0),   -- left over, stays in the raw batch
  production_date date not null,
  expiry_date date not null,
  location text not null,
  notes text check (notes is null or length(notes) <= 500),
  check (packed_kg + waste_kg + back_kg = weight_taken_kg),
  check (expiry_date >= production_date)
);
select app.make_business_table('pack_runs');
create policy pack_runs_read on app.pack_runs for select to authenticated
  using (app.is_staff() and (app.can('inventory', 1::smallint) or app.can('packing', 1::smallint)));
revoke insert, update, delete, truncate on app.pack_runs from authenticated;
create index pack_runs_created_idx on app.pack_runs (created_at desc);

alter table app.stock_movements add column raw_item_id uuid references app.raw_items (id),
  add column pack_run_id uuid references app.pack_runs (id);
alter table app.stock_movements drop constraint stock_movements_item_type_check, drop constraint stock_movements_kind_check;
alter table app.stock_movements add constraint stock_movements_item_type_check check (item_type in ('product', 'material', 'raw')),
  add constraint stock_movements_kind_check check (kind in ('stock_in', 'order_out', 'adjustment', 'spoilage', 'return', 'count', 'packed')),
  add constraint stock_movements_item_check check (
    (item_type = 'product' and product_id is not null and material_id is null and raw_item_id is null)
    or (item_type = 'material' and material_id is not null and product_id is null and raw_item_id is null)
    or (item_type = 'raw' and raw_item_id is not null and product_id is null and material_id is null)),
  add constraint stock_movements_packed_check check ((kind = 'packed') = (pack_run_id is not null) or kind = 'spoilage');
create index stock_movements_raw_idx on app.stock_movements (raw_item_id) where status = 'posted';
create index stock_movements_run_idx on app.stock_movements (pack_run_id) where pack_run_id is not null;

create or replace function app.stock_movements_immutable() returns trigger
language plpgsql as $$
begin
  if old.qty <> new.qty or old.product_id is distinct from new.product_id or old.material_id is distinct from new.material_id
     or old.raw_item_id is distinct from new.raw_item_id or old.pack_run_id is distinct from new.pack_run_id
     or old.batch_id is distinct from new.batch_id or old.kind <> new.kind then
    raise exception 'Stock movements cannot be edited. Add a new adjustment instead.' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- D. Price of raw meat: the Owner only ------------------------------------
create table app.raw_batch_costs (
  batch_id uuid primary key references app.batches (id),
  cost_per_kg numeric(12,2) check (cost_per_kg is null or cost_per_kg >= 0)
);
select app.make_business_table('raw_batch_costs', false);   -- no change history: only the boss may see the price
create policy raw_batch_costs_owner_read on app.raw_batch_costs for select to authenticated using (app.is_owner());
revoke insert, update, delete, truncate on app.raw_batch_costs from authenticated;

create or replace function app.set_raw_cost(p_batch uuid, p_cost numeric) returns void
language plpgsql security definer set search_path = app, public as $$
begin
  if not app.is_owner() then raise exception 'Only the boss can enter the price of raw meat.' using errcode = 'P0001'; end if;
  if not exists (select 1 from app.batches where id = p_batch and item_type = 'raw' and deleted_at is null) then
    raise exception 'Choose a raw meat or sauce batch.' using errcode = 'P0001';
  end if;
  if p_cost is not null and p_cost < 0 then raise exception 'The price cannot be below 0.' using errcode = 'P0001'; end if;
  insert into app.raw_batch_costs (batch_id, cost_per_kg) values (p_batch, p_cost)
  on conflict (batch_id) do update set cost_per_kg = excluded.cost_per_kg;
end $$;
revoke execute on function app.set_raw_cost(uuid, numeric) from public, anon;
grant execute on function app.set_raw_cost(uuid, numeric) to authenticated;

-- E. Nobody writes stock directly (every writer below is security definer) -----
drop policy batches_staff_insert on app.batches;
drop policy sm_insert on app.stock_movements;
revoke insert, delete, truncate on app.batches from authenticated;
revoke insert, update, delete, truncate on app.stock_movements from authenticated;

-- view: + raw_item_id (added at the end)
create or replace view app.v_batch_stock as
 select b.id as batch_id, b.item_type, b.product_id, b.material_id, b.batch_no, b.production_date, b.expiry_date, b.location,
    coalesce(sum(m.qty) filter (where m.status = 'posted'), 0::numeric) as qty,
    b.raw_item_id
   from app.batches b
     left join app.stock_movements m on m.batch_id = b.id and m.deleted_at is null
  where b.deleted_at is null
  group by b.id;

create or replace function app.raw_stock(p_raw uuid) returns numeric
language sql stable security definer set search_path = app, public as $$
  select coalesce(sum(qty), 0) from app.stock_movements
  where raw_item_id = p_raw and status = 'posted' and deleted_at is null
$$;

-- Stock in: raw (kg) and packaging only ---------------------------------
create or replace function app.stock_in(p_item_type text, p_item uuid, p_batch_no text, p_production date, p_expiry date,
  p_location text, p_qty numeric, p_notes text default null) returns uuid
language plpgsql security definer set search_path = app, public as $$
declare v_batch uuid;
begin
  if not app.can('inventory', 2::smallint) then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  if p_item_type = 'product' then
    raise exception 'Meat and sauce packs are made with Pack meat, not with Stock in.' using errcode = 'P0001';
  end if;
  if p_item_type not in ('raw', 'material') then raise exception 'Invalid kind.' using errcode = 'P0001'; end if;
  if p_qty is null or p_qty <= 0 then raise exception 'Quantity must be more than 0.' using errcode = 'P0001'; end if;
  if p_item_type = 'raw' and not exists (select 1 from app.raw_items where id = p_item and deleted_at is null) then
    raise exception 'Choose a raw meat or sauce.' using errcode = 'P0001';
  end if;
  if p_item_type = 'material' and not exists (select 1 from app.packaging_materials where id = p_item and deleted_at is null) then
    raise exception 'Choose a packaging material for each line.' using errcode = 'P0001';
  end if;
  insert into app.batches (item_type, raw_item_id, material_id, batch_no, production_date, expiry_date, location, received_qty, notes)
  values (p_item_type, case when p_item_type = 'raw' then p_item end, case when p_item_type = 'material' then p_item end,
          p_batch_no, p_production, p_expiry, coalesce(p_location, 'freezer_1'), p_qty, p_notes)
  returning id into v_batch;
  insert into app.stock_movements (item_type, raw_item_id, material_id, batch_id, qty, kind, reason)
  values (p_item_type, case when p_item_type = 'raw' then p_item end, case when p_item_type = 'material' then p_item end,
          v_batch, p_qty, 'stock_in', p_notes);
  return v_batch;
end $$;

-- Pack meat --------------------------------------------------------------
create or replace function app.pack_meat(p_raw_batch uuid, p_product uuid, p_weight_kg numeric, p_packs integer,
  p_waste_kg numeric, p_batch_no text, p_production date, p_expiry date, p_location text, p_notes text default null)
returns uuid
language plpgsql security definer set search_path = app, public as $$
declare
  rb app.batches; p app.products; v_left numeric; v_packed numeric; v_waste numeric := coalesce(p_waste_kg, 0);
  v_day date := coalesce(p_production, app.today()); v_batch uuid; v_run uuid; v_run_no text; v_batch_no text;
  v_loc text := coalesce(nullif(trim(p_location), ''), 'freezer_1'); l record; v_n int;
begin
  if not app.can('inventory', 2::smallint) then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  -- one pack run at a time per raw batch (two people packing the same raw batch cannot take more than it has)
  select * into rb from app.batches where id = p_raw_batch and item_type = 'raw' and deleted_at is null for update;
  if rb.id is null then raise exception 'Choose a raw meat or sauce batch.' using errcode = 'P0001'; end if;
  select * into p from app.products where id = p_product and deleted_at is null;
  if p.id is null then raise exception 'Product not found.' using errcode = 'P0001'; end if;
  if p.raw_item_id is distinct from rb.raw_item_id then
    raise exception 'This product is not cut from that raw meat or sauce.' using errcode = 'P0001';
  end if;
  if coalesce(p.pack_weight_g, 0) <= 0 then
    raise exception 'This product has no pack weight. Add it on the product page first.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from app.product_packaging where product_id = p.id and stage = 'pack' and deleted_at is null) then
    raise exception 'This product has no packaging for packing. Add it on the product page first.' using errcode = 'P0001';
  end if;
  if p_weight_kg is null or p_weight_kg <= 0 then raise exception 'Enter the weight taken out (more than 0 kg).' using errcode = 'P0001'; end if;
  if p_packs is null or p_packs < 1 then raise exception 'Enter the packs made (1 or more).' using errcode = 'P0001'; end if;
  if v_waste < 0 then raise exception 'The waste cannot be below 0.' using errcode = 'P0001'; end if;
  v_packed := round(p_packs * p.pack_weight_g / 1000.0, 3);
  if v_packed + v_waste > p_weight_kg then
    raise exception 'The packs and the waste weigh more than the weight taken out.' using errcode = 'P0001';
  end if;
  select coalesce(sum(qty), 0) into v_left from app.stock_movements where batch_id = rb.id and status = 'posted' and deleted_at is null;
  if p_weight_kg > v_left then
    raise exception 'Only % kg is left in this raw batch.', to_char(v_left, 'FM999999990.000') using errcode = 'P0001';
  end if;
  if p_expiry is null then raise exception 'Enter the expiry date of the packs.' using errcode = 'P0001'; end if;
  if p_expiry < v_day then raise exception 'The expiry date cannot be before the packing date.' using errcode = 'P0001'; end if;

  -- packaging: lock the materials (in a fixed order), then check each one is in stock
  perform 1 from app.packaging_materials where id in
    (select material_id from app.product_packaging where product_id = p.id and stage = 'pack' and deleted_at is null)
    order by id for update;
  for l in select pp.material_id, m.code, ceil(p_packs * pp.qty_per_unit) as need
           from app.product_packaging pp join app.packaging_materials m on m.id = pp.material_id
           where pp.product_id = p.id and pp.stage = 'pack' and pp.deleted_at is null order by m.code loop
    if app.material_stock(l.material_id) < l.need then
      raise exception 'Not enough packaging in stock: %.', l.code using errcode = 'P0001';
    end if;
  end loop;

  -- numbers: run PK-yymmdd-N, packs batch P-<sku>-yymmdd-N (when none was typed)
  perform pg_advisory_xact_lock(hashtext('app.pack_runs'));
  select count(*) + 1 into v_n from app.pack_runs where run_no like 'PK-' || to_char(app.today(), 'YYMMDD') || '-%';
  v_run_no := 'PK-' || to_char(app.today(), 'YYMMDD') || '-' || v_n;
  v_batch_no := nullif(trim(coalesce(p_batch_no, '')), '');
  if v_batch_no is null then
    select count(*) + 1 into v_n from app.batches where batch_no like 'P-' || p.sku || '-' || to_char(v_day, 'YYMMDD') || '-%';
    v_batch_no := 'P-' || p.sku || '-' || to_char(v_day, 'YYMMDD') || '-' || v_n;
  end if;

  insert into app.batches (item_type, product_id, batch_no, production_date, expiry_date, location, received_qty, notes)
  values ('product', p.id, v_batch_no, v_day, p_expiry, v_loc, p_packs, p_notes)
  returning id into v_batch;
  insert into app.pack_runs (run_no, raw_item_id, raw_batch_id, product_id, batch_id, weight_taken_kg, packs, pack_weight_g,
      packed_kg, waste_kg, back_kg, production_date, expiry_date, location, notes)
  values (v_run_no, rb.raw_item_id, rb.id, p.id, v_batch, p_weight_kg, p_packs, p.pack_weight_g,
      v_packed, v_waste, p_weight_kg - v_packed - v_waste, v_day, p_expiry, v_loc, p_notes)
  returning id into v_run;

  -- raw kg out (what became packs, and the waste); the rest stays in the raw batch
  insert into app.stock_movements (item_type, raw_item_id, batch_id, qty, kind, reason, pack_run_id)
  values ('raw', rb.raw_item_id, rb.id, -v_packed, 'packed', v_run_no, v_run);
  if v_waste > 0 then
    insert into app.stock_movements (item_type, raw_item_id, batch_id, qty, kind, reason, pack_run_id)
    values ('raw', rb.raw_item_id, rb.id, -v_waste, 'spoilage', v_run_no, v_run);
  end if;
  -- packs in
  insert into app.stock_movements (item_type, product_id, batch_id, qty, kind, reason, pack_run_id)
  values ('product', p.id, v_batch, p_packs, 'packed', v_run_no, v_run);
  -- packaging out
  insert into app.stock_movements (item_type, material_id, qty, kind, reason, pack_run_id)
  select 'material', pp.material_id, -ceil(p_packs * pp.qty_per_unit), 'packed', v_run_no, v_run
  from app.product_packaging pp where pp.product_id = p.id and pp.stage = 'pack' and pp.deleted_at is null;
  return v_run;
end $$;
revoke execute on function app.pack_meat(uuid, uuid, numeric, integer, numeric, text, date, date, text, text) from public, anon;
grant execute on function app.pack_meat(uuid, uuid, numeric, integer, numeric, text, date, date, text, text) to authenticated;

-- Adjust stock: raw too ------------------------------------------------------
create or replace function app.adjust_stock(p_item_type text, p_item uuid, p_batch uuid, p_qty numeric, p_kind text, p_reason text)
 returns uuid
 language plpgsql security definer set search_path to 'app', 'public' as $$
declare v_id uuid; v_status text := 'posted';
begin
  if not app.can('inventory', 2::smallint) then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required.' using errcode = 'P0001'; end if;
  if p_kind not in ('adjustment','spoilage','return') then raise exception 'Invalid kind.' using errcode = 'P0001'; end if;
  if p_item_type not in ('product','material','raw') then raise exception 'Invalid kind.' using errcode = 'P0001'; end if;
  if app.needs_approval('stock_adjustment', abs(p_qty)) then v_status := 'pending_approval'; end if;
  insert into app.stock_movements (item_type, product_id, material_id, raw_item_id, batch_id, qty, kind, reason, status)
  values (p_item_type, case when p_item_type = 'product' then p_item end, case when p_item_type = 'material' then p_item end,
          case when p_item_type = 'raw' then p_item end, p_batch, p_qty, p_kind, p_reason, v_status)
  returning id into v_id;
  return v_id;
end $$;

-- Stock count: raw lines too --------------------------------------------------
create or replace function app.create_stock_count(p_notes text default null::text)
 returns uuid
 language plpgsql security definer set search_path to 'app', 'public' as $$
declare v_id uuid;
begin
  if not (app.is_staff() and app.can('inventory', 2::smallint)) then
    raise exception 'Not allowed.' using errcode = 'P0001';
  end if;
  insert into app.stock_counts (notes) values (p_notes) returning id into v_id;
  insert into app.stock_count_lines (count_id, item_type, product_id, batch_id, system_qty)
  select v_id, 'product', s.product_id, s.batch_id, s.qty from app.v_batch_stock s
  join app.products p on p.id = s.product_id
  where s.item_type = 'product' and p.deleted_at is null and (s.qty <> 0 or p.active);
  -- stock without a batch (or products that have no batch yet)
  insert into app.stock_count_lines (count_id, item_type, product_id, batch_id, system_qty)
  select v_id, 'product', p.id, null, app.product_stock(p.id) - coalesce((select sum(s.qty) from app.v_batch_stock s where s.product_id = p.id), 0)
  from app.products p
  where p.deleted_at is null and p.active
    and (app.product_stock(p.id) - coalesce((select sum(s.qty) from app.v_batch_stock s where s.product_id = p.id), 0) <> 0
         or not exists (select 1 from app.v_batch_stock s where s.product_id = p.id and s.qty > 0));
  insert into app.stock_count_lines (count_id, item_type, material_id, system_qty)
  select v_id, 'material', m.id, app.material_stock(m.id) from app.packaging_materials m
  where m.deleted_at is null and m.active;
  -- raw meat and sauce (kg): each batch with stock, and stock without a batch
  insert into app.stock_count_lines (count_id, item_type, raw_item_id, batch_id, system_qty)
  select v_id, 'raw', s.raw_item_id, s.batch_id, s.qty from app.v_batch_stock s
  join app.raw_items r on r.id = s.raw_item_id
  where s.item_type = 'raw' and r.deleted_at is null and s.qty <> 0;
  insert into app.stock_count_lines (count_id, item_type, raw_item_id, batch_id, system_qty)
  select v_id, 'raw', r.id, null, app.raw_stock(r.id) - coalesce((select sum(s.qty) from app.v_batch_stock s where s.raw_item_id = r.id), 0)
  from app.raw_items r
  where r.deleted_at is null and r.active
    and (app.raw_stock(r.id) - coalesce((select sum(s.qty) from app.v_batch_stock s where s.raw_item_id = r.id), 0) <> 0
         or not exists (select 1 from app.v_batch_stock s where s.raw_item_id = r.id and s.qty > 0));
  return v_id;
end $$;

create or replace function app.approve_stock_count(p_count uuid)
 returns void
 language plpgsql security definer set search_path to 'app', 'public' as $$
declare l record;
begin
  if not app.can('inventory', 5::smallint) then raise exception 'Only the boss can approve.' using errcode = 'P0001'; end if;
  for l in select * from app.stock_count_lines where count_id = p_count and deleted_at is null and counted_qty is not null loop
    if l.counted_qty <> l.system_qty then
      insert into app.stock_movements (item_type, product_id, material_id, raw_item_id, batch_id, qty, kind, reason)
      values (l.item_type, l.product_id, l.material_id, l.raw_item_id, l.batch_id, l.counted_qty - l.system_qty, 'count', 'Stock count');
    end if;
  end loop;
  update app.stock_counts set status = 'approved', approved_by = auth.uid(), approved_at = now() where id = p_count;
end $$;

-- Usual packaging of an order line = the 'order' part of the product's list --------------
create or replace function app.packaging_for(p_customer uuid, p_product uuid, p_order uuid)
 returns jsonb
 language plpgsql stable security definer set search_path to 'app', 'public' as $$
declare q app.packaging_changes;
begin
  if p_order is not null then
    select * into q from app.packaging_changes
      where kind = 'order' and order_id = p_order and product_id = p_product and status = 'approved' and deleted_at is null
      order by decided_at desc, created_at desc limit 1;
    if q.id is not null and not q.to_standard then
      return jsonb_build_object('source', 'order', 'note', q.note, 'change_id', q.id, 'lines', q.lines);
    end if;
  end if;
  select * into q from app.packaging_changes
    where kind = 'customer' and customer_id = p_customer and product_id = p_product and status = 'approved' and deleted_at is null
    order by decided_at desc, created_at desc limit 1;
  if q.id is not null and not q.to_standard then
    return jsonb_build_object('source', 'customer', 'note', q.note, 'change_id', q.id, 'lines', q.lines);
  end if;
  -- the packing-time part (stage 'pack') was already used at Pack meat: the packs are sealed
  return jsonb_build_object('source', 'standard', 'note', null, 'change_id', null, 'lines', coalesce((
    select jsonb_agg(jsonb_build_object('material_id', r.material_id, 'amount', r.qty_per_unit, 'per_packs', 1) order by m.name)
    from app.product_packaging r join app.packaging_materials m on m.id = r.material_id
    where r.product_id = p_product and r.stage = 'order' and r.deleted_at is null), '[]'::jsonb));
end $$;
revoke execute on function app.packaging_for(uuid, uuid, uuid) from public, anon, authenticated;

-- Alerts: raw low stock and raw batches expiring ------------------------------
create or replace function app.job_stock_alerts()
 returns void
 language plpgsql security definer set search_path to 'app', 'public' as $$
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
  for r in select x.id, x.name from app.raw_items x where x.active and x.deleted_at is null and x.low_stock_level > 0
           and app.raw_stock(x.id) <= x.low_stock_level loop
    perform app.notify_staff_once('inventory', 'low_stock', 'r:' || r.id, 'Low raw stock: ' || r.name, '/inventory',
      jsonb_build_object('tk', 'low_stock_raw', 'v', jsonb_build_object('name', r.name)));
  end loop;
  for r in select s.batch_id, s.batch_no, coalesce(p.name, x.name) as name, p.pack_weight_g, s.expiry_date
           from app.v_batch_stock s left join app.products p on p.id = s.product_id left join app.raw_items x on x.id = s.raw_item_id
           where s.item_type in ('product', 'raw') and s.qty > 0 and s.expiry_date <= app.today() + v_days loop
    perform app.notify_staff_once('inventory', 'batch_expiring', 'b:' || r.batch_id,
      'Batch ' || r.batch_no || ' (' || r.name || ') expires ' || to_char(r.expiry_date, 'Mon DD'), '/inventory/batches',
      jsonb_build_object('tk', 'batch_expiring', 'v', jsonb_build_object('batch', r.batch_no, 'name', r.name, 'pack_weight_g', r.pack_weight_g, 'date', r.expiry_date)));
  end loop;
end $$;

-- Trash: raw items can be deleted and restored like packaging --------------------
create or replace function app.trash_module(p_table text)
 returns text
 language sql immutable set search_path to 'app', 'public' as $$
  select case p_table
    when 'products' then 'products' when 'categories' then 'products' when 'packaging_materials' then 'products'
    when 'raw_items' then 'products'
    when 'product_packaging' then 'products' when 'tier_prices' then 'customers' when 'price_tiers' then 'customers'
    when 'customers' then 'customers' when 'customer_addresses' then 'customers' when 'customer_prices' then 'customers'
    when 'employee_limits' then 'customers' when 'blocked_delivery_dates' then 'settings'
    when 'orders' then 'orders' when 'payments' then 'payments' when 'batches' then 'inventory'
    when 'vouchers' then 'vouchers' when 'voucher_targets' then 'vouchers'
    when 'agents' then 'agents' when 'commission_rules' then 'agents' when 'agent_targets' then 'agents'
    when 'teams' then 'settings' when 'roles' then 'settings'
    else null end
$$;

create or replace function app.trash_list()
 returns table(table_name text, id uuid, label text, deleted_at timestamp with time zone, deleted_by uuid, deleted_by_name text)
 language plpgsql stable security definer set search_path to 'app', 'public' as $$
declare t text;
begin
  if not (app.is_staff() and app.can('trash', 1::smallint)) then
    raise exception 'Not allowed.' using errcode = 'P0001';
  end if;
  foreach t in array array['products','categories','packaging_materials','raw_items','product_packaging','tier_prices','price_tiers',
    'customers','customer_addresses','customer_prices','employee_limits','blocked_delivery_dates','orders','payments',
    'batches','vouchers','voucher_targets','agents','commission_rules','agent_targets','teams','roles'] loop
    return query execute format(
      'select %L::text, x.id, app.record_label(%L, x.id), x.deleted_at, x.deleted_by, p.full_name
       from app.%I x left join app.profiles p on p.id = x.deleted_by
       where x.deleted_at is not null', t, t, t);
  end loop;
end $$;

-- F. Office: same stock rights as the warehouse ----------------------------------
update app.role_permissions set level = 3 where role_key = 'office' and module = 'inventory' and level < 3 and deleted_at is null;

-- Home page: raw low stock and raw batches expiring --------------------------------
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
        from app.packaging_materials m where m.active and m.deleted_at is null and m.low_stock_level > 0 and app.material_stock(m.id) <= m.low_stock_level), '[]'::jsonb)
      || coalesce((select jsonb_agg(jsonb_build_object('type', 'raw', 'id', x.id, 'name', x.name, 'qty', case when app.field_on('stock_qty') then app.raw_stock(x.id) end, 'level', x.low_stock_level))
        from app.raw_items x where x.active and x.deleted_at is null and x.low_stock_level > 0 and app.raw_stock(x.id) <= x.low_stock_level), '[]'::jsonb) end,
    'expiring', case when app.can('inventory', 1::smallint) then coalesce((
        select jsonb_agg(jsonb_build_object('batch_id', s.batch_id, 'batch_no', s.batch_no, 'product', coalesce(p.name, x.name), 'pack_weight_g', p.pack_weight_g, 'expiry_date', s.expiry_date,
          'qty', case when app.field_on('stock_qty') then s.qty end, 'location', s.location, 'raw', s.item_type = 'raw') order by s.expiry_date)
        from app.v_batch_stock s left join app.products p on p.id = s.product_id left join app.raw_items x on x.id = s.raw_item_id
        where s.item_type in ('product', 'raw') and s.qty > 0 and s.expiry_date is not null and s.expiry_date <= app.today() + v_days), '[]'::jsonb) end,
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

-- Reports: raw stock (kg, value for the boss) and packing waste ------------------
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
      from app.packaging_materials m where m.deleted_at is null
      union all
      -- raw meat and sauce in kg; its value only for the boss (price per kg of each batch)
      select 'raw', x.code, x.name, null::numeric, app.raw_stock(x.id), 'kg',
        case when app.is_owner() then (select coalesce(sum(s.qty * coalesce(c.cost_per_kg, 0)), 0) from app.v_batch_stock s
          left join app.raw_batch_costs c on c.batch_id = s.batch_id where s.raw_item_id = x.id and s.qty > 0) end
      from app.raw_items x where x.deleted_at is null) r;
  elsif p_kind = 'spoilage' then
    select jsonb_agg(r order by r.date desc) into v from (
      select (sm.created_at at time zone 'Asia/Manila')::date as date, coalesce(p.name, m.name, x.name) as item, p.pack_weight_g, sm.qty, sm.reason,
        b.batch_no, case when sm.item_type = 'raw' then case when app.is_owner() then -sm.qty * coalesce(c.cost_per_kg, 0) end
          when app.field_on('cost') then -sm.qty * coalesce(p.cost, m.cost, 0) end as value,
        coalesce(p.unit, m.unit, 'kg') as unit  -- waste of a packing run: its reason is the run no (PK-...)
      from app.stock_movements sm left join app.products p on p.id = sm.product_id
        left join app.packaging_materials m on m.id = sm.material_id left join app.raw_items x on x.id = sm.raw_item_id
        left join app.batches b on b.id = sm.batch_id left join app.raw_batch_costs c on c.batch_id = sm.batch_id
      where sm.kind = 'spoilage' and sm.status = 'posted' and (sm.created_at at time zone 'Asia/Manila')::date between p_from and p_to) r;
  else
    raise exception 'Unknown report.' using errcode = 'P0001';
  end if;
  return coalesce(v, '[]'::jsonb);
end $function$;
