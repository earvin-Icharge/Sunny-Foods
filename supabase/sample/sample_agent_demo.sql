-- =====================================================================
-- SAMPLE DATA FOR THE AGENT APP (asked by Earvin, 2026-12-15: "the agent page needs a sample data";
-- he chose "on the real system, my agent only").
-- NOT real: prices, stock, customers and orders are examples, all marked "SAMPLE".
-- Linked to the boss's OWN agent record (the one he uses in the agent app with his boss login),
-- so his agent home, My customers, New order (live stock + regular price) and Orders have content.
-- Staff see it too, and the app shows the "SAMPLE DATA" strip while it is loaded.
--
-- Remove it with supabase/sample/remove_sample_agent_demo.sql BEFORE real work starts.
--
-- Safety: one transaction; it stops and changes nothing when
--   - sample data is already loaded, or
--   - the system already has any customer, order or stock batch (real work started), or
--   - no Owner has chosen his own agent record yet.
-- It sets a sample price only where the price is still 0, and remembers which ones, so the
-- removal never touches a price someone entered.
-- Uses the normal order functions, so totals, VAT, stock and commissions are calculated like real ones.
-- =====================================================================
do $$
declare
  v_sample_batch uuid;
  v_owner uuid; v_agent uuid; v_regular uuid; v_day date; v_id uuid;
  c uuid[] := '{}'; v_orders uuid[] := '{}'; v_prices jsonb := '[]'; v_batches text[] := '{}';
  o jsonb; r record; v_loaded timestamptz := now();
  pid text;
begin
  if app.setting('sample_data') is not null then
    raise exception 'Stopped: sample data is already loaded. Nothing was changed.';
  end if;
  if exists (select 1 from app.customers) or exists (select 1 from app.orders) or exists (select 1 from app.batches) then
    raise exception 'Stopped: the system already has customers, orders or stock. Nothing was changed.';
  end if;
  select p.id, p.own_agent_id into v_owner, v_agent from app.profiles p join app.agents a on a.id = p.own_agent_id
    where p.role_key = 'owner' and p.active and p.deleted_at is null and a.deleted_at is null and a.status = 'active'
    order by p.created_at limit 1;
  if v_agent is null then
    raise exception 'Stopped: no Owner has chosen his own agent record yet (staff app > Agents > This agent is me). Nothing was changed.';
  end if;
  select id into v_regular from app.price_tiers where key = 'regular';

  -- act as the boss in the staff app
  perform set_config('request.jwt.claims', json_build_object('sub', v_owner)::text, true);
  perform set_config('sf.acting_area', '', true);

  -- 1. SAMPLE prices + low-stock levels, only where nothing was entered yet (price 0)
  for r in select * from (values
      ('ST-RIBEYE', 495, 20), ('ST-STRIP', 455, 20), ('ST-CHUCK', 345, 20), ('ST-TOPBL', 365, 20),
      ('CP-BBQ', 285, 30), ('CP-BPSTK', 310, 30), ('CP-PATTY', 220, 50), ('CP-WAGYU', 395, 20),
      ('SA-BBQ', 65, 40), ('SA-BPEP', 75, 40), ('SA-MUSH', 75, 40), ('YK-TBC', 260, 20)) x(sku, price, low)
  loop
    update app.products set default_price = r.price, low_stock_level = case when low_stock_level = 0 then r.low else low_stock_level end
      where sku = r.sku and default_price = 0 and deleted_at is null;
    if found then v_prices := v_prices || jsonb_build_object('sku', r.sku, 'price', r.price, 'low', r.low); end if;
  end loop;

  -- 2. SAMPLE stock (batch numbers start with SAMPLE-). Top Blade is low, one Ribeye batch expires soon.
  for r in select * from (values
      ('ST-RIBEYE', 'SAMPLE-RIB-01', 12, 'freezer_1', 15), ('ST-RIBEYE', 'SAMPLE-RIB-02', 150, 'freezer_1', 60),
      ('ST-STRIP', 'SAMPLE-STR-01', 160, 'freezer_1', 50), ('ST-CHUCK', 'SAMPLE-CHK-01', 170, 'freezer_2', 45),
      ('ST-TOPBL', 'SAMPLE-TOP-01', 165, 'freezer_2', 8), ('CP-BBQ', 'SAMPLE-BBQ-01', 140, 'freezer_2', 80),
      ('CP-BPSTK', 'SAMPLE-BPS-01', 150, 'freezer_2', 70), ('CP-PATTY', 'SAMPLE-PAT-01', 180, 'freezer_1', 200),
      ('CP-WAGYU', 'SAMPLE-WAG-01', 155, 'freezer_1', 35), ('SA-BBQ', 'SAMPLE-SBQ-01', 300, 'shelf', 120),
      ('SA-BPEP', 'SAMPLE-SBP-01', 300, 'shelf', 90), ('SA-MUSH', 'SAMPLE-SMU-01', 300, 'shelf', 100),
      ('YK-TBC', 'SAMPLE-YAK-01', 120, 'freezer_2', 40)) x(sku, batch, days, loc, qty)
  loop
    -- since 0046 packs come only from Pack meat (raw batch + packaging); sample packs are put in directly
    insert into app.batches (item_type, product_id, batch_no, production_date, expiry_date, location, received_qty, notes)
      values ('product', (select id from app.products where sku = r.sku), r.batch, current_date - 7, current_date + r.days, r.loc, r.qty, 'SAMPLE stock')
      returning id into v_sample_batch;
    insert into app.stock_movements (item_type, product_id, batch_id, qty, kind, reason)
      values ('product', (select id from app.products where sku = r.sku), v_sample_batch, r.qty, 'stock_in', 'SAMPLE stock');
    v_batches := v_batches || r.batch;
  end loop;

  -- 3. SAMPLE customers of the boss's agent record: 4 approved, 1 waiting for approval
  for r in select * from (values
      (1, 'SAMPLE · Kusina ni Aling Rosa', 'restaurant', 'Rosa Santos', '0917 555 0101', 'Quezon City (sample address)', 'approved', 'cod'),
      (2, 'SAMPLE · Brew & Bite Café', 'cafe', 'Mark Reyes', '0918 555 0102', 'Makati City (sample address)', 'approved', 'cod'),
      (3, 'SAMPLE · Grill Masters Resto', 'restaurant', 'Jun dela Cruz', '0919 555 0103', 'Pasig City (sample address)', 'approved', 'credit_15'),
      (4, 'SAMPLE · Metro Meat Distributor', 'distributor', 'Liza Tan', '0920 555 0104', 'Santa Rosa, Laguna (sample address)', 'approved', 'credit_30'),
      (5, 'SAMPLE · Tita''s Carinderia', 'restaurant', 'Nena Garcia', '0921 555 0105', 'Carmona, Cavite (sample address)', 'pending', 'cod')) x(n, name, kind, person, phone, addr, status, terms)
    order by n
  loop
    insert into app.customers (name, business_type, contact_person, phone, address, status, payment_terms, price_tier_id, agent_id,
                               approved_at, approved_by, notes)
      values (r.name, r.kind, r.person, r.phone, r.addr, r.status, r.terms, v_regular, v_agent,
              case when r.status = 'approved' then now() end, case when r.status = 'approved' then v_owner end, 'SAMPLE customer')
      returning id into v_id;
    insert into app.customer_addresses (customer_id, label, address, is_default) values (v_id, 'Main', r.addr, true);
    insert into app.agent_customers (agent_id, customer_id, start_date, source, note)
      values (v_agent, v_id, current_date - 30, 'assigned', 'SAMPLE link');
    c := c || v_id;
  end loop;

  -- 4. SAMPLE orders placed in the agent app (the boss acting as his own agent record)
  v_day := app.earliest_delivery_date();
  if extract(dow from v_day) = 0 then v_day := v_day + 1; end if;
  perform set_config('sf.acting_area', 'agent', true);
  for r in select * from (values
      (1, 1, '[["ST-RIBEYE",10],["CP-PATTY",20],["SA-MUSH",10]]'), (2, 2, '[["CP-PATTY",15],["CP-BPSTK",10]]'),
      (3, 3, '[["ST-STRIP",12],["ST-CHUCK",12],["SA-BBQ",10]]'), (4, 4, '[["CP-PATTY",60],["CP-BBQ",30]]'),
      (5, 1, '[["CP-WAGYU",8],["ST-RIBEYE",6]]'), (6, 2, '[["YK-TBC",10],["ST-CHUCK",6]]')) x(n, cust, items)
    order by n
  loop
    o := app.place_order(jsonb_build_object('customer_id', c[r.cust], 'delivery_method', 'own_truck', 'delivery_date', v_day,
      'payment_method', (select case when payment_terms like 'credit_%' then payment_terms else 'cod' end from app.customers where id = c[r.cust]),
      'notes', 'SAMPLE order (placed by agent)',
      'items', (select jsonb_agg(jsonb_build_object('product_id', (select id from app.products where sku = i ->> 0), 'qty', (i ->> 1)::numeric))
                from jsonb_array_elements(r.items::jsonb) i)));
    if not coalesce((o ->> 'ok')::boolean, false) then raise exception 'Sample order % refused: %', r.n, o -> 'errors'; end if;
    v_orders := v_orders || (o ->> 'order_id')::uuid;
  end loop;
  perform set_config('sf.acting_area', '', true);
  if (select count(*) from app.orders where id = any(v_orders) and source = 'agent' and agent_id = v_agent) <> 6 then
    raise exception 'Stopped: the sample orders were not saved as agent orders. Nothing was changed.';
  end if;

  -- 5. move them along (staff app): 1 New; 2 Confirmed; 3 Packing; 4 Out for delivery; 5 and 6 Delivered + paid
  foreach v_id in array v_orders[2:6] loop perform app.set_order_status(v_id, 'confirmed'); end loop;
  foreach v_id in array v_orders[3:6] loop perform app.set_order_status(v_id, 'packing'); end loop;
  foreach v_id in array v_orders[4:6] loop
    perform app.toggle_packing_check(id, true) from app.order_packing_checks where order_id = v_id;
    perform app.mark_packed(v_id);
    perform app.assign_delivery(v_id, null, current_date, 'SAMPLE Driver (hired)', '0917 555 0100', 'SAMPLE van', 'SMP 0001');
    perform app.set_order_status(v_id, 'out_for_delivery');
  end loop;
  foreach v_id in array v_orders[5:6] loop
    perform app.mark_delivered(v_id, 'sample/proof-photo.jpg', (select total from app.orders where id = v_id), 'SAMPLE delivery');
  end loop;

  -- 6. switch on the SAMPLE DATA strip and remember exactly what was added (the removal uses this list)
  insert into app.app_settings (key, value, description)
    values ('sample_data', jsonb_build_object('kind', 'agent_demo', 'loaded_at', v_loaded, 'agent_id', v_agent,
              'customers', to_jsonb(c), 'orders', to_jsonb(v_orders), 'batches', to_jsonb(v_batches), 'prices', v_prices),
            'SAMPLE data for the agent app is loaded (example prices, stock, customers, orders). Remove before real work starts.');
  raise notice 'Agent sample data loaded: % customers, % orders, % stock batches, % sample prices.',
    array_length(c, 1), array_length(v_orders, 1), array_length(v_batches, 1), jsonb_array_length(v_prices);
end $$;
