-- =====================================================================
-- 0045 CUSTOM PACKAGING (0.12.0): packaging made to a customer's request
-- (Earvin, 2026-12-18: "The boss said sometimes we might need to customize the package according to customers
-- request." His answers: the boss and office staff change it; no extra cost; an office change waits for the
-- boss, who approves or rejects it (his own changes apply at once); both kinds below need his approval; while a
-- change waits the warehouse waits too; customers do not bring their own materials; another pack size stays
-- another product.)
--
-- Three levels, the first one that exists is used for an order line:
--   1. a change on one order ("this order only"),           kind 'order'    (order + product)
--   2. the customer's usual packaging,                       kind 'customer' (customer + product)
--   3. the product's packaging recipe (app.product_packaging), "Standard".
-- A change is saved as a row of app.packaging_changes: approved rows are the packaging in use (the newest one
-- per key counts), a pending row waits for the boss. "Back to standard" / "Back to usual" is an approved row with
-- to_standard = true. Each material is an amount for a number of packs: 1 per pack, 2 per pack, 1 per 20 packs.
-- What one order line needs = ceil(packs * amount / per_packs).
-- decided_at is the exact moment (clock_timestamp), so two decisions made in one step keep their order.
--
-- A. Start packing copies the packaging of each line onto the order (app.order_packing_checks, with the amount
--    and the packs it is for, and app.order_packing_items, with where it came from and the packing note).
--    The checklist AND the stock taken at Mark Packed use that copy, so a later change to a recipe or to a
--    customer's packaging does not change an order already being packed. (Before 0045 the checklist was made at
--    Start packing but the stock was taken from the recipe as it was at Mark Packed: the two could differ.)
-- B. Start packing is refused while a change for one of the order's products waits for the boss.
-- C. A one-order change can be made while the order is New or Confirmed (before packing starts).
-- D. Words a person reads are made in the app from text keys (notify.json, errors/server.json).
-- =====================================================================

create table app.packaging_changes (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('customer', 'order')),
  customer_id uuid not null references app.customers (id),
  product_id uuid not null references app.products (id),
  order_id uuid references app.orders (id),
  to_standard boolean not null default false,
  lines jsonb not null default '[]'::jsonb check (jsonb_typeof(lines) = 'array'),
  note text check (note is null or length(note) <= 500),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  requested_by uuid references app.profiles (id),
  decided_by uuid references app.profiles (id),
  decided_at timestamptz,
  constraint packaging_changes_order check ((kind = 'order') = (order_id is not null)),
  constraint packaging_changes_decided check ((status in ('approved', 'rejected')) = (decided_at is not null))
);
select app.make_business_table('packaging_changes');

-- One waiting change per key (also makes a double tap safe); the newest approved one per key is the one in use.
create unique index packaging_changes_pending_customer_uq on app.packaging_changes (customer_id, product_id)
  where kind = 'customer' and status = 'pending' and deleted_at is null;
create unique index packaging_changes_pending_order_uq on app.packaging_changes (order_id, product_id)
  where kind = 'order' and status = 'pending' and deleted_at is null;
create index packaging_changes_customer_idx on app.packaging_changes (customer_id, product_id, decided_at desc)
  where kind = 'customer' and deleted_at is null;
create index packaging_changes_order_idx on app.packaging_changes (order_id, product_id, decided_at desc)
  where kind = 'order' and deleted_at is null;
create index packaging_changes_pending_idx on app.packaging_changes (created_at) where status = 'pending' and deleted_at is null;

-- Read: staff who may open orders or customers. Nobody writes a row directly (no insert or update policy):
-- rows are made and decided only by the functions below. Agents and customers read nothing.
create policy packaging_changes_read on app.packaging_changes for select to authenticated
  using (app.is_staff() and (app.can('orders', 1::smallint) or app.can('customers', 1::smallint)));
revoke insert, update, delete, truncate on app.packaging_changes from authenticated;

-- The copy made at Start packing (A): per order line, where its packaging came from and its packing note.
create table app.order_packing_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references app.orders (id),
  order_item_id uuid not null references app.order_items (id),
  source text not null check (source in ('standard', 'customer', 'order')),
  note text,
  change_id uuid references app.packaging_changes (id)
);
select app.make_business_table('order_packing_items', false);
create index order_packing_items_order_idx on app.order_packing_items (order_id) where deleted_at is null;
create policy order_packing_items_read on app.order_packing_items for select to authenticated
  using (app.is_staff() and (app.can('packing', 1::smallint) or app.can('orders', 1::smallint)));
revoke insert, update, delete, truncate on app.order_packing_items from authenticated;

-- Each copied material keeps its amount and the packs it is for, so Mark Packed can work out a packed quantity
-- that differs from the order.
alter table app.order_packing_checks
  add column amount numeric(10,3) check (amount is null or amount > 0),
  add column per_packs int check (per_packs is null or per_packs >= 1);
-- orders already being packed when 0045 arrives: the recipe line they were made from (the same stock as before)
update app.order_packing_checks c set amount = pp.qty_per_unit, per_packs = 1
  from app.order_items i, app.product_packaging pp
  where c.check_type = 'material' and c.amount is null and i.id = c.order_item_id
    and pp.product_id = i.product_id and pp.material_id = c.material_id and pp.deleted_at is null;

-- ---------------------------------------------------------------------
-- Checks the materials a person typed and gives them back in one form:
-- [{"material_id": "...", "amount": 1, "per_packs": 1}, ...]
-- ---------------------------------------------------------------------
create or replace function app.packaging_lines(p jsonb)
returns jsonb
language plpgsql stable security definer set search_path = app, public as $$
declare e jsonb; v_out jsonb := '[]'::jsonb; v_ids uuid[] := '{}'; v_id uuid; v_amount text; v_per text;
begin
  if p is null or jsonb_typeof(p) <> 'array' then return '[]'::jsonb; end if;
  if jsonb_array_length(p) > 20 then raise exception 'Too many materials (20 at most).' using errcode = 'P0001'; end if;
  for e in select * from jsonb_array_elements(p) loop
    if coalesce(e ->> 'material_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Choose a packaging material for each line.' using errcode = 'P0001';
    end if;
    v_id := (e ->> 'material_id')::uuid;
    if not exists (select 1 from app.packaging_materials where id = v_id and active and deleted_at is null) then
      raise exception 'Choose a packaging material for each line.' using errcode = 'P0001';
    end if;
    if v_id = any (v_ids) then raise exception 'Each material can be listed only once.' using errcode = 'P0001'; end if;
    v_ids := v_ids || v_id;
    v_amount := btrim(coalesce(e ->> 'amount', ''));
    if v_amount !~ '^[0-9]{1,4}(\.[0-9]{1,3})?$' or v_amount::numeric <= 0 then
      raise exception 'Enter an amount above 0 for each material.' using errcode = 'P0001';
    end if;
    v_per := btrim(coalesce(e ->> 'per_packs', '1'));
    if v_per !~ '^[0-9]{1,4}$' or v_per::int < 1 then
      raise exception 'Enter how many packs each material is for (1 or more).' using errcode = 'P0001';
    end if;
    v_out := v_out || jsonb_build_array(jsonb_build_object('material_id', v_id, 'amount', v_amount::numeric, 'per_packs', v_per::int));
  end loop;
  return v_out;
end $$;

-- ---------------------------------------------------------------------
-- The packaging in use for one product of a customer (and of one order, when p_order is given).
-- Internal: no permission check, so it is not callable by a person (app.item_packaging below is).
-- Returns {"source": "order"|"customer"|"standard", "note": ..., "change_id": ..., "lines": [{material_id, amount,
-- per_packs}, ...]}
-- ---------------------------------------------------------------------
create or replace function app.packaging_for(p_customer uuid, p_product uuid, p_order uuid)
returns jsonb
language plpgsql stable security definer set search_path = app, public as $$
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
  return jsonb_build_object('source', 'standard', 'note', null, 'change_id', null, 'lines', coalesce((
    select jsonb_agg(jsonb_build_object('material_id', r.material_id, 'amount', r.qty_per_unit, 'per_packs', 1) order by m.name)
    from app.product_packaging r join app.packaging_materials m on m.id = r.material_id
    where r.product_id = p_product and r.deleted_at is null), '[]'::jsonb));
end $$;
revoke execute on function app.packaging_for(uuid, uuid, uuid) from public, anon, authenticated;

-- Material names for the screens (the person may not be allowed to read the materials table itself).
create or replace function app.packaging_named(p_lines jsonb)
returns jsonb
language sql stable security definer set search_path = app, public as $$
  select coalesce(jsonb_agg(l || jsonb_build_object('name', m.name, 'name_zh_hans', m.name_zh_hans, 'name_zh_hant', m.name_zh_hant,
      'name_tl', m.name_tl, 'unit', m.unit) order by x.n), '[]'::jsonb)
  from jsonb_array_elements(coalesce(p_lines, '[]'::jsonb)) with ordinality x(l, n)
  join app.packaging_materials m on m.id = (x.l ->> 'material_id')::uuid
$$;
revoke execute on function app.packaging_named(jsonb) from public, anon, authenticated;

-- A waiting change, with the names the screens show.
create or replace function app.packaging_change_json(q app.packaging_changes)
returns jsonb
language sql stable security definer set search_path = app, public as $$
  select case when q.id is null then null else jsonb_build_object('id', q.id, 'kind', q.kind, 'to_standard', q.to_standard,
    'note', q.note, 'lines', app.packaging_named(q.lines), 'status', q.status, 'created_at', q.created_at, 'decided_at', q.decided_at,
    'requested_by', (select full_name from app.profiles where id = q.requested_by),
    'decided_by', (select full_name from app.profiles where id = q.decided_by)) end
$$;
revoke execute on function app.packaging_change_json(app.packaging_changes) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Screens: the packaging of one product for a customer (and an order), what changed it, and what waits.
-- {"source", "note", "lines": [... with names], "change": {...} | null, "pending_order": {...} | null,
--  "pending_usual": {...} | null, "usual": {...} | null (the customer's usual one, shown on a one-order change)}
-- ---------------------------------------------------------------------
create or replace function app.item_packaging(p_customer uuid, p_product uuid, p_order uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = app, public as $$
declare v jsonb; q app.packaging_changes; po app.packaging_changes; pu app.packaging_changes; u jsonb;
begin
  if not (app.is_staff() and (app.can('orders', 1::smallint) or app.can('customers', 1::smallint) or app.can('packing', 1::smallint))) then
    raise exception 'Not allowed.' using errcode = 'P0001';
  end if;
  v := app.packaging_for(p_customer, p_product, p_order);
  if v ->> 'change_id' is not null then select * into q from app.packaging_changes where id = (v ->> 'change_id')::uuid; end if;
  if p_order is not null then
    select * into po from app.packaging_changes
      where kind = 'order' and order_id = p_order and product_id = p_product and status = 'pending' and deleted_at is null;
  end if;
  select * into pu from app.packaging_changes
    where kind = 'customer' and customer_id = p_customer and product_id = p_product and status = 'pending' and deleted_at is null;
  u := app.packaging_for(p_customer, p_product, null);
  return jsonb_build_object('source', v ->> 'source', 'note', v ->> 'note', 'lines', app.packaging_named(v -> 'lines'),
    'change', app.packaging_change_json(q), 'pending_order', app.packaging_change_json(po), 'pending_usual', app.packaging_change_json(pu),
    'usual', jsonb_build_object('source', u ->> 'source', 'note', u ->> 'note', 'lines', app.packaging_named(u -> 'lines')),
    'standard', app.packaging_named(app.packaging_for(null, p_product, null) -> 'lines'));
end $$;

comment on function app.item_packaging(uuid, uuid, uuid) is
  'Staff app: the packaging of one product for a customer (and one order): in use, who changed it, what waits for the boss.';

-- Does a packaging change wait for the boss for one of this order's products? (B)
create or replace function app.packaging_waiting(p_order uuid)
returns boolean
language sql stable security definer set search_path = app, public as $$
  select app.is_staff() and exists (
    select 1 from app.orders o join app.order_items i on i.order_id = o.id and i.deleted_at is null
    join app.packaging_changes q on q.product_id = i.product_id and q.status = 'pending' and q.deleted_at is null
      and ((q.kind = 'order' and q.order_id = o.id) or (q.kind = 'customer' and q.customer_id = o.customer_id))
    where o.id = p_order)
$$;

-- ---------------------------------------------------------------------
-- The boss or office staff change packaging.
--   p_kind 'customer': the customer's usual packaging (Customers level 4; level 5 = applies at once)
--   p_kind 'order':    this order only (Orders level 4; level 5 = applies at once; order New or Confirmed)
--   p_standard: back to standard (customer) / back to the usual packaging (order); p_lines and p_note are then left out.
-- Returns 'applied' (the boss's own change) or 'waiting' (it waits for the boss).
-- ---------------------------------------------------------------------
create or replace function app.request_packaging(p_kind text, p_customer uuid, p_product uuid, p_order uuid,
  p_standard boolean, p_lines jsonb, p_note text)
returns text
language plpgsql security definer set search_path = app, public as $$
declare
  v_module text := case p_kind when 'order' then 'orders' when 'customer' then 'customers' end;
  c app.customers; o app.orders; pr app.products; q app.packaging_changes;
  v_lines jsonb; v_note text; v_boss boolean; v_who text;
begin
  if v_module is null or not (app.is_staff() and app.can(v_module, 4::smallint)) then
    raise exception 'Not allowed.' using errcode = 'P0001';
  end if;
  v_boss := app.can(v_module, 5::smallint);
  if p_kind = 'order' then
    select * into o from app.orders where id = p_order and deleted_at is null for update;
    if o.id is null then raise exception 'Order not found.' using errcode = 'P0001'; end if;
    if o.status not in ('new', 'confirmed') then
      raise exception 'This order is already being packed. The packaging can no longer be changed.' using errcode = 'P0001';
    end if;
    if not exists (select 1 from app.order_items where order_id = o.id and product_id = p_product and deleted_at is null) then
      raise exception 'This product is not on this order.' using errcode = 'P0001';
    end if;
    p_customer := o.customer_id;
  else
    p_order := null;
  end if;
  select * into c from app.customers where id = p_customer and deleted_at is null for update;
  if c.id is null then raise exception 'Customer not found.' using errcode = 'P0001'; end if;
  select * into pr from app.products where id = p_product and deleted_at is null;
  if pr.id is null then raise exception 'Not allowed.' using errcode = 'P0001'; end if;

  if coalesce(p_standard, false) then
    v_lines := '[]'::jsonb; v_note := null;
  else
    v_lines := app.packaging_lines(p_lines);
    v_note := nullif(btrim(coalesce(p_note, '')), '');
    if length(v_note) > 500 then raise exception 'The packing note is too long (500 characters at most).' using errcode = 'P0001'; end if;
  end if;

  select * into q from app.packaging_changes
    where kind = p_kind and customer_id = c.id and product_id = pr.id and order_id is not distinct from p_order
      and status = 'pending' and deleted_at is null
    for update;

  if v_boss then
    -- the boss's own change applies at once; a change that waited for him is closed by it (not approved)
    if q.id is not null then
      update app.packaging_changes set status = 'rejected', decided_by = auth.uid(), decided_at = clock_timestamp() where id = q.id;
      if q.requested_by is not null and q.requested_by is distinct from auth.uid() then
        perform app.notify(q.requested_by, 'packaging_decided', 'Packaging change not approved', null,
          case when p_kind = 'order' then '/orders/' || o.id else '/customers/' || c.id end,
          jsonb_build_object('tk', case when p_kind = 'order' then 'packaging_rejected_order' else 'packaging_rejected_usual' end,
            'v', jsonb_build_object('name', pr.name, 'pack_weight_g', pr.pack_weight_g, 'where', coalesce(o.order_no, c.name))));
      end if;
    end if;
    insert into app.packaging_changes (kind, customer_id, product_id, order_id, to_standard, lines, note, status, requested_by, decided_by, decided_at)
    values (p_kind, c.id, pr.id, p_order, coalesce(p_standard, false), v_lines, v_note, 'approved', auth.uid(), auth.uid(), clock_timestamp());
    return 'applied';
  end if;

  if q.id is null then
    insert into app.packaging_changes (kind, customer_id, product_id, order_id, to_standard, lines, note, requested_by)
    values (p_kind, c.id, pr.id, p_order, coalesce(p_standard, false), v_lines, v_note, auth.uid());
  else
    update app.packaging_changes set to_standard = coalesce(p_standard, false), lines = v_lines, note = v_note, requested_by = auth.uid()
      where id = q.id;
  end if;
  select full_name into v_who from app.profiles where id = auth.uid();
  perform app.notify_staff(v_module, 5::smallint, 'packaging_request', 'Packaging change waits for your approval', null,
    case when p_kind = 'order' then '/orders/' || o.id else '/customers/' || c.id end,
    jsonb_build_object('order_id', o.id, 'customer_id', c.id,
      'tk', case when p_kind = 'order' then 'packaging_request_order' else 'packaging_request_usual' end,
      'v', jsonb_build_object('who', coalesce(v_who, ''), 'name', pr.name, 'pack_weight_g', pr.pack_weight_g, 'where', coalesce(o.order_no, c.name))));
  return 'waiting';
end $$;

comment on function app.request_packaging(text, uuid, uuid, uuid, boolean, jsonb, text) is
  'Staff app: change a customer''s usual packaging or one order''s packaging. The boss''s change applies at once; office staff''s waits for him.';

-- ---------------------------------------------------------------------
-- The boss approves or rejects a waiting change. A change that is no longer waiting is left as it is
-- (double tap, two bosses): returns its status.
-- ---------------------------------------------------------------------
create or replace function app.decide_packaging(p_change uuid, p_approve boolean)
returns text
language plpgsql security definer set search_path = app, public as $$
declare q app.packaging_changes; o app.orders; c app.customers; pr app.products;
begin
  select * into q from app.packaging_changes where id = p_change and deleted_at is null for update;
  if q.id is null or not app.is_staff() then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  if not app.can(case q.kind when 'order' then 'orders' else 'customers' end, 5::smallint) then
    raise exception 'Only the boss can approve packaging changes.' using errcode = 'P0001';
  end if;
  if q.status <> 'pending' then return q.status; end if;
  if q.kind = 'order' then
    select * into o from app.orders where id = q.order_id for update;
    if p_approve and o.status not in ('new', 'confirmed') then
      raise exception 'This order is already being packed. The packaging can no longer be changed.' using errcode = 'P0001';
    end if;
  end if;
  select * into c from app.customers where id = q.customer_id;
  select * into pr from app.products where id = q.product_id;
  update app.packaging_changes set status = case when p_approve then 'approved' else 'rejected' end,
    decided_by = auth.uid(), decided_at = clock_timestamp() where id = q.id;
  if q.requested_by is not null and q.requested_by is distinct from auth.uid() then
    perform app.notify(q.requested_by, 'packaging_decided', case when p_approve then 'Packaging change approved' else 'Packaging change not approved' end,
      null, case when q.kind = 'order' then '/orders/' || q.order_id else '/customers/' || q.customer_id end,
      jsonb_build_object('tk', case when q.kind = 'order' and p_approve then 'packaging_approved_order'
                                    when q.kind = 'order' then 'packaging_rejected_order'
                                    when p_approve then 'packaging_approved_usual' else 'packaging_rejected_usual' end,
        'v', jsonb_build_object('name', pr.name, 'pack_weight_g', pr.pack_weight_g, 'where', coalesce(o.order_no, c.name))));
  end if;
  return case when p_approve then 'approved' else 'rejected' end;
end $$;

comment on function app.decide_packaging(uuid, boolean) is
  'Staff app, boss only (Orders / Customers level 5): approve or reject a packaging change office staff made.';

-- ---------------------------------------------------------------------
-- A. Start packing copies the packaging (order change -> customer's usual -> recipe) onto the order.
-- ---------------------------------------------------------------------
create or replace function app.build_packing_checks(p_order uuid)
returns void
language plpgsql security definer set search_path = app, public as $$
declare o app.orders; i record; b record; v_left numeric; l record; v_p jsonb;
begin
  select * into o from app.orders where id = p_order;
  update app.order_packing_checks set deleted_at = now() where order_id = p_order and deleted_at is null;
  update app.order_packing_items set deleted_at = now() where order_id = p_order and deleted_at is null;
  for i in select * from app.order_items where order_id = p_order and deleted_at is null order by sort loop
    v_left := i.qty;
    for b in select * from app.fefo_pick(i.product_id, i.qty) loop
      insert into app.order_packing_checks (order_id, order_item_id, check_type, batch_id, required_qty)
      values (p_order, i.id, 'pick', b.batch_id, b.take_qty);
      v_left := v_left - b.take_qty;
    end loop;
    if v_left > 0 then
      insert into app.order_packing_checks (order_id, order_item_id, check_type, batch_id, required_qty)
      values (p_order, i.id, 'pick', null, v_left);
    end if;
    v_p := app.packaging_for(o.customer_id, i.product_id, p_order);
    insert into app.order_packing_items (order_id, order_item_id, source, note, change_id)
    values (p_order, i.id, v_p ->> 'source', v_p ->> 'note', (v_p ->> 'change_id')::uuid);
    for l in select * from jsonb_to_recordset(v_p -> 'lines') as x(material_id uuid, amount numeric, per_packs int) loop
      if ceil(i.qty * l.amount / l.per_packs) > 0 then
        insert into app.order_packing_checks (order_id, order_item_id, check_type, material_id, required_qty, amount, per_packs)
        values (p_order, i.id, 'material', l.material_id, ceil(i.qty * l.amount / l.per_packs), l.amount, l.per_packs);
      end if;
    end loop;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- B. Start packing waits while a packaging change waits for the boss.
--    Same function as the loaded one (read with pg_get_functiondef), with one block added in 'packing'.
-- ---------------------------------------------------------------------
create or replace function app.set_order_status(p_order uuid, p_status text, p_reason text default null)
returns void
language plpgsql security definer set search_path = app, public as $$
declare o app.orders; i record; f record;
begin
  select * into o from app.orders where id = p_order and deleted_at is null for update;
  if o.id is null then raise exception 'Order not found.' using errcode = 'P0001'; end if;
  if not app.is_staff() then raise exception 'Not allowed.' using errcode = 'P0001'; end if;

  if p_status = 'confirmed' then
    if o.status <> 'new' or not app.can('orders', 3::smallint) then raise exception 'Cannot confirm this order.' using errcode = 'P0001'; end if;
    update app.orders set status = 'confirmed', confirmed_at = now(), confirmed_by = auth.uid() where id = p_order;
  elsif p_status = 'packing' then
    if o.status <> 'confirmed' or not (app.can('packing', 3::smallint) or app.can('orders', 3::smallint)) then
      raise exception 'Cannot start packing.' using errcode = 'P0001';
    end if;
    if app.payment_first_needed(p_order) and not app.can('orders', 5::smallint) then
      raise exception 'Payment first: this order must be paid and verified before packing.' using errcode = 'P0001';
    end if;
    if app.packaging_waiting(p_order) then
      raise exception 'The packaging waits for the boss. Do not pack yet.' using errcode = 'P0001';
    end if;
    perform app.build_packing_checks(p_order);
    update app.orders set status = 'packing' where id = p_order;
  elsif p_status = 'out_for_delivery' then
    if o.status <> 'packed' or not app.can('deliveries', 3::smallint) then raise exception 'Cannot dispatch.' using errcode = 'P0001'; end if;
    if app.payment_first_needed(p_order) then
      raise exception 'Payment first: this order must be paid and verified before it is sent out.' using errcode = 'P0001';
    end if;
    if o.delivery_method <> 'pickup' and not exists (select 1 from app.deliveries where order_id = p_order and deleted_at is null
        and nullif(trim(driver_name), '') is not null and nullif(trim(driver_phone), '') is not null and nullif(trim(plate_no), '') is not null) then
      raise exception 'Add the driver''s name, mobile and plate number before sending out.' using errcode = 'P0001';
    end if;
    update app.orders set status = 'out_for_delivery' where id = p_order;
    update app.deliveries set status = 'out' where order_id = p_order and deleted_at is null;
  elsif p_status = 'completed' then
    if o.status <> 'delivered' or not app.can('orders', 3::smallint) then raise exception 'Cannot complete.' using errcode = 'P0001'; end if;
    update app.orders set status = 'completed', completed_at = now() where id = p_order;
  elsif p_status = 'cancelled' then
    if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required to cancel.' using errcode = 'P0001'; end if;
    if o.status in ('delivered','completed','cancelled') then raise exception 'This order can no longer be cancelled.' using errcode = 'P0001'; end if;
    if not app.can('orders', 3::smallint) then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
    perform app.cancel_order_effects(p_order, p_reason);
  else
    raise exception 'Use the packing or delivery screen for this step.' using errcode = 'P0001';
  end if;
end $$;

-- ---------------------------------------------------------------------
-- A. Mark Packed takes the packaging stock from the copy made at Start packing (the ticked list), not from the
--    recipe as it is now. Same function as the loaded one (0041), only the packaging part changed. A packed
--    quantity of 0 takes no packaging (before 0045 a line with a recipe could not be packed as 0: a stock
--    movement of 0 is refused).
-- ---------------------------------------------------------------------
create or replace function app.mark_packed(p_order uuid, p_photo text default null, p_packed jsonb default '{}'::jsonb, p_confirm_qty_change boolean default false)
returns void
language plpgsql security definer set search_path = app, public as $$
declare
  o app.orders; i record; ch record; v_qty numeric; v_left numeric; b record; v_m numeric; v_changed text := ''; v_bill jsonb; v_parts jsonb := '[]'::jsonb;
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
    -- packaging stock out: the materials ticked on this order (copied at Start packing), for the packed quantity
    for ch in select * from app.order_packing_checks where order_item_id = i.id and check_type = 'material'
              and deleted_at is null and material_id is not null loop
      v_m := case when v_qty = i.qty then ch.required_qty
                  when ch.amount is not null then ceil(v_qty * ch.amount / ch.per_packs)
                  else ceil(v_qty * ch.required_qty / nullif(i.qty, 0)) end;
      if coalesce(v_m, 0) > 0 then
        insert into app.stock_movements (item_type, material_id, qty, kind, order_id, reason)
        values ('material', ch.material_id, -v_m, 'order_out', p_order, o.order_no);
      end if;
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
end $$;
