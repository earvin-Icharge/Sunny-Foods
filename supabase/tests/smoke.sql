-- Smoke run of the main flow (local test DB only)
\set ON_ERROR_STOP 1
-- Guard (L-040 note, 2026-12-17): these tests make their own rows and need a database nobody has used yet.
do $$ begin
  if exists (select 1 from auth.users) then
    raise exception 'This test database was already used. Run ./supabase/tests/load.sh first, then smoke.sql.';
  end if;
end $$;
insert into auth.users (id, email) values
 ('00000000-0000-0000-0000-000000000001','owner@sunnyfoods.com.ph'),('00000000-0000-0000-0000-000000000002','office@sunnyfoods.com.ph'),
 ('00000000-0000-0000-0000-000000000003','ware@sunnyfoods.com.ph'),('00000000-0000-0000-0000-000000000004','driver@sunnyfoods.com.ph'),
 ('00000000-0000-0000-0000-000000000005','cust@test'),('00000000-0000-0000-0000-000000000006','agent@test'),
 ('00000000-0000-0000-0000-000000000007','agent2@test');
insert into app.profiles (id, full_name, email, role_key) values
 ('00000000-0000-0000-0000-000000000001','Owner','owner@sunnyfoods.com.ph','owner'),('00000000-0000-0000-0000-000000000002','Office','office@sunnyfoods.com.ph','office'),
 ('00000000-0000-0000-0000-000000000003','Ware','ware@sunnyfoods.com.ph','warehouse'),('00000000-0000-0000-0000-000000000004','Driver','driver@sunnyfoods.com.ph','driver');
insert into app.agents (id, name, referral_code, default_rate) values
 ('a0000000-0000-0000-0000-000000000001','Juan','AG-JUAN',5),('a0000000-0000-0000-0000-000000000002','Maria','AG-MARIA',5);
insert into app.customers (id, name, status, address) values ('c0000000-0000-0000-0000-000000000001','Cafe Uno','approved','Makati');
insert into app.profiles (id, full_name, email, role_key, customer_id) values ('00000000-0000-0000-0000-000000000005','Cust','cust@test','customer','c0000000-0000-0000-0000-000000000001');
insert into app.customer_users (customer_id, profile_id, is_primary) values ('c0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000005',true);
insert into app.profiles (id, full_name, email, role_key, agent_id) values
 ('00000000-0000-0000-0000-000000000006','Juan','agent@test','agent','a0000000-0000-0000-0000-000000000001'),
 ('00000000-0000-0000-0000-000000000007','Maria','agent2@test','agent','a0000000-0000-0000-0000-000000000002');
update app.agents set profile_id='00000000-0000-0000-0000-000000000006' where id='a0000000-0000-0000-0000-000000000001';
update app.agents set profile_id='00000000-0000-0000-0000-000000000007' where id='a0000000-0000-0000-0000-000000000002';
update app.products set default_price = 1000;
insert into app.agent_customers (agent_id, customer_id, start_date) values ('a0000000-0000-0000-0000-000000000001','c0000000-0000-0000-0000-000000000001', current_date - 1);
insert into app.vouchers (name, code, type, value, min_order, per_customer_limit) values ('Test 10%','TEST10','pct_order',10,3000,1);

select id as ribeye from app.products where sku='ST-RIBEYE' \gset
-- owner stocks in
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
select test_support.stock_packs(:'ribeye', 'B1', current_date, current_date+10, 'freezer_1', 50) is not null as stocked;
select test_support.stock_packs(:'ribeye', 'B0', current_date, current_date+5, 'freezer_2', 3) is not null as stocked2;

-- customer: quote below minimum, then place order with voucher
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000005"}',false);
select app.quote_order(jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000001','voucher_code','TEST10',
  'items', jsonb_build_array(jsonb_build_object('product_id',:'ribeye','qty',2))))->'voucher' as quote_2000;
select (app.place_order(jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000001','voucher_code','TEST10',
  'delivery_method','own_truck','delivery_date', (current_date + 2 + case when extract(dow from current_date+2)=0 then 1 else 0 end)::text,
  'payment_method','cod',
  'items', jsonb_build_array(jsonb_build_object('product_id',:'ribeye','qty',5))))
  - 'quote') as placed;
select app.quote_order(jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000001','voucher_code','TEST10',
  'items', jsonb_build_array(jsonb_build_object('product_id',:'ribeye','qty',5))))->'voucher'->>'reason' as second_try;
select order_no, subtotal, voucher_discount, vatable_sales, vat_amount, total from app.v_portal_orders;

-- office confirms, warehouse packs
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
select app.set_order_status((select id from app.orders limit 1), 'confirmed');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003"}',false);
select total, subtotal from app.v_orders;  -- warehouse: prices hidden (nulls)
select app.set_order_status((select id from app.orders limit 1), 'packing');
select check_type, required_qty, (select batch_no from app.batches b where b.id = batch_id) from app.order_packing_checks order by check_type, required_qty;
do $$ begin perform app.mark_packed((select id from app.orders limit 1)); exception when others then raise notice 'expected block: %', sqlerrm; end $$;
select app.toggle_packing_check(id, true) from app.order_packing_checks;
select app.mark_packed((select id from app.orders limit 1));
select kind, qty, item_type from app.stock_movements where kind='order_out' order by item_type, qty;

-- office assigns driver; driver delivers with COD = total
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
select app.assign_delivery((select id from app.orders limit 1), '00000000-0000-0000-0000-000000000004', current_date, null, '0917 000 0004', 'White van', 'tst 004');
select app.set_order_status((select id from app.orders limit 1), 'out_for_delivery');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000004"}',false);
select app.mark_delivered((select id from app.orders limit 1), 'proof.jpg', (select total from app.orders limit 1));
reset role;
select status, payment_status, paid_amount from app.orders;
select agent_id, base_amount, rate, amount, status from app.commissions;

-- owner payout run
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
select app.create_payout_run(current_date - 1, current_date + 1) as payouts;
select app.approve_payout((select id from app.commission_payouts limit 1));
select app.mark_payout_paid((select id from app.commission_payouts limit 1), current_date, 'gcash', 'REF1', null);
select status from app.commissions;
-- transfer customer Juan -> Maria (future + unpaid)
select app.transfer_customer('c0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000002','future_unpaid', current_date, 'Test move') is not null as transferred;
-- agent views
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000007"}',false);
select jsonb_array_length(app.agent_customers_list()) as maria_customers;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000006"}',false);
select jsonb_array_length(app.agent_customers_list()) as juan_customers_after_transfer, app.agent_home()->'commission_unpaid' as juan_unpaid;
select count(*) as juan_sees_orders from app.orders;
reset role;
-- hard delete blocked
do $$ begin delete from app.orders; exception when others then raise notice 'delete blocked: %', sqlerrm; end $$;
-- dashboard + catalog + report
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
select app.dashboard() - 'low_stock' - 'expiring' as dash;
select jsonb_array_length(app.report('sales_by_product', current_date - 30, current_date)) as report_rows;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000005"}',false);
select (app.portal_catalog('c0000000-0000-0000-0000-000000000001')->0) - 'description' as first_product;
select app.request_my_data('deletion','please') is not null as data_req;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
select app.decide_data_request((select id from app.data_requests limit 1), true);
reset role;
select name, phone, status from app.customers; select order_no, total from app.orders;
-- order WITHOUT a voucher must be accepted (regression check)
insert into app.customers (id, name, status) values ('c0000000-0000-0000-0000-000000000002','Resto Dos','approved');
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
select (app.place_order(jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000002','delivery_method','pickup',
  'payment_method','cash','items', jsonb_build_array(jsonb_build_object('product_id',:'ribeye','qty',1)))) - 'quote') as no_voucher_order;
reset role;
-- self sign-up (0017): staff + agent requests, confirm once, who can see/decide
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000011','newstaff@sunnyfoods.com.ph'),('00000000-0000-0000-0000-000000000012','newagent@test');
insert into app.signup_requests (user_id, area, full_name, email, note) values ('00000000-0000-0000-0000-000000000011','internal','New Staff','newstaff@sunnyfoods.com.ph','warehouse');
insert into app.signup_requests (user_id, area, full_name, email, agent_type) values ('00000000-0000-0000-0000-000000000012','agent','New Agent','newagent@test','broker');
select app.signup_confirmed('00000000-0000-0000-0000-000000000011') as staff_req_status, app.signup_confirmed('00000000-0000-0000-0000-000000000011') as again_no_second_notice;
select app.signup_confirmed('00000000-0000-0000-0000-000000000012') as agent_req_status, app.signup_confirmed('00000000-0000-0000-0000-000000000099') is null as unknown_is_null;
select kind, count(*) from app.notifications where kind = 'signup_request' group by kind;
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
select count(*) as owner_sees_requests from app.signup_requests;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003"}',false);
select count(*) as warehouse_sees_requests from app.signup_requests;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000011"}',false);
select count(*) as pending_person_sees_own from app.signup_requests;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000006"}',false);
update app.signup_requests set status = 'approved';
select count(*) as agent_cannot_approve from app.signup_requests where status = 'approved';
reset role;
-- approve_signup (0018): one step, owner approves staff (warehouse) + agent (broker); agent cannot
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000006"}',false);
do $$ begin perform app.approve_signup((select id from app.signup_requests where area='agent'), 'broker');
  exception when others then raise notice 'agent cannot approve: %', sqlerrm; end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
select app.approve_signup((select id from app.signup_requests where area='internal'), 'warehouse') is not null as staff_approved;
select app.approve_signup((select id from app.signup_requests where area='agent'), 'broker', null, 'percent', 3) is not null as agent_approved;
do $$ begin perform app.approve_signup((select id from app.signup_requests where area='agent'), 'broker');
  exception when others then raise notice 'second approve refused: %', sqlerrm; end $$;
reset role;
select p.full_name, p.role_key, a.referral_code, a.default_rate, (select count(*) from app.privacy_consents c where c.profile_id = p.id) as consents
  from app.profiles p left join app.agents a on a.id = p.agent_id where p.id in ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000012');
select full_name, status from app.signup_requests order by area;
-- 0019: login profiles in the SAME transaction as the new agent / employee customer (L-010)
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000021','newagent2@test'),('00000000-0000-0000-0000-000000000022','emp2@test'),('00000000-0000-0000-0000-000000000023','hacker@test');
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
begin;
insert into app.agents (id, name, email, referral_code) values ('a0000000-0000-0000-0000-000000000021','Pedro','newagent2@test','AG-PEDRO');
select app.create_agent_profile('00000000-0000-0000-0000-000000000021','a0000000-0000-0000-0000-000000000021');
insert into app.customers (id, name, status, is_employee_account) values ('c0000000-0000-0000-0000-000000000022','Emp (employee)','approved',true);
select app.create_portal_profile('00000000-0000-0000-0000-000000000022','c0000000-0000-0000-0000-000000000022','Emp','emp2@test','employee',true,'00000000-0000-0000-0000-000000000003',true);
commit;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000005"}',false);
do $$ begin perform app.create_portal_profile('00000000-0000-0000-0000-000000000023','c0000000-0000-0000-0000-000000000001','X','hacker@test','customer');
  exception when others then raise notice 'customer cannot create logins: %', sqlerrm; end $$;
reset role;
select p.full_name, p.role_key, p.agent_id is not null as has_agent, p.customer_id is not null as has_customer, p.must_change_password,
  (select profile_id from app.agents where id = 'a0000000-0000-0000-0000-000000000021') = p.id as agent_linked,
  exists (select 1 from app.customer_users cu where cu.profile_id = p.id) as company_linked
from app.profiles p where p.id in ('00000000-0000-0000-0000-000000000021','00000000-0000-0000-0000-000000000022','00000000-0000-0000-0000-000000000023');
-- 0020: Home data per role — staff get stock alerts only, no money stats; warehouse is not a driver
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
select 'owner' as who, d->'driver' as driver, d->'new_orders' is not null and d->>'new_orders' is not null as overview, d->>'unpaid_amount' is not null as money from (select app.dashboard() d) x;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
select 'office' as who, d->'driver' as driver, d->>'new_orders' is not null as overview, d->>'unpaid_amount' is not null as money, d->>'overdue' is not null as overdue, d->>'to_pack' is not null as to_pack, app.can('vouchers', 1::smallint) as vouchers, app.can('agents', 1::smallint) as agents from (select app.dashboard() d) x;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003"}',false);
select 'warehouse' as who, d->'driver' as driver, d->>'new_orders' is not null as overview, d->>'unpaid_amount' is not null as money, d->>'to_pack' is not null as to_pack, app.can('customers', 1::smallint) as sees_customers, app.can('deliveries', 1::smallint) as sees_deliveries, app.field_on('price') as prices from (select app.dashboard() d) x;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000004"}',false);
select 'driver' as who, d->'driver' as driver, d->>'to_deliver' is not null as my_deliveries, d->>'unpaid_amount' is not null as money from (select app.dashboard() d) x;
reset role;

-- =====================================================================
-- 0022: PROCESS FLOW FIXES. Every check stops the run (ERROR) when wrong.
-- =====================================================================
insert into app.vouchers (name, code, type, value, min_order) values ('Flow 20%','FLOW20','pct_order',20,0);
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000030','flow@test');
insert into app.customers (id, name, status, address) values ('c0000000-0000-0000-0000-000000000030','Flow Cafe','approved','Carmona');
insert into app.profiles (id, full_name, email, role_key, customer_id) values ('00000000-0000-0000-0000-000000000030','Flow','flow@test','customer','c0000000-0000-0000-0000-000000000030');
insert into app.customer_users (customer_id, profile_id, is_primary) values ('c0000000-0000-0000-0000-000000000030','00000000-0000-0000-0000-000000000030',true);
insert into app.agent_customers (agent_id, customer_id, start_date) values ('a0000000-0000-0000-0000-000000000002','c0000000-0000-0000-0000-000000000030', current_date - 1);
select id as ribeye from app.products where sku='ST-RIBEYE' \gset

-- 2. cut-off: fixed clock (Manila). Cut-off 12:00; tested with lead 1 day, then lead 0 (the live setting).
do $$ begin
  update app.app_settings set value = '1' where key = 'order_lead_days';
  assert app.earliest_delivery_date('2026-12-01 11:59+08') = date '2026-12-02', 'before noon -> tomorrow';
  assert app.earliest_delivery_date('2026-12-01 12:00+08') = date '2026-12-03', 'noon sharp -> day after tomorrow';
  assert app.earliest_delivery_date('2026-12-01 01:00+08') = date '2026-12-02', '1 am Manila is still Dec 1 (not the UTC day)';
  assert app.earliest_delivery_date('2026-12-01 23:30+08') = date '2026-12-03', 'late night -> day after tomorrow';
  update app.app_settings set value = '0' where key = 'order_lead_days';
  assert app.earliest_delivery_date('2026-12-01 11:59+08') = date '2026-12-01', 'lead 0, before noon -> same day';
  assert app.earliest_delivery_date('2026-12-01 12:00+08') = date '2026-12-02', 'lead 0, after noon -> tomorrow';
  update app.app_settings set value = '""' where key = 'order_cutoff_time';
  assert app.earliest_delivery_date('2026-12-01 18:00+08') = date '2026-12-01', 'no cut-off -> rule off';
  update app.app_settings set value = '"12:00"' where key = 'order_cutoff_time';
  update app.app_settings set value = '1' where key = 'order_lead_days';
end $$;
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000030"}',false);
do $$ declare r jsonb; d date := app.earliest_delivery_date() - 1; begin   -- one day too early (still today or later)
  r := app.place_order(jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000030','delivery_method','pickup',
    'delivery_date', d::text, 'payment_method','cod', 'items', jsonb_build_array(jsonb_build_object('product_id',(select id from app.products where sku='ST-RIBEYE'),'qty',1))));
  assert not (r ->> 'ok')::boolean and r -> 'errors' @> '[{"code":"date_too_soon"}]', 'customer too-early date must be refused: ' || r::text;
  assert (app.checkout_options('c0000000-0000-0000-0000-000000000030') -> 'settings' ->> 'earliest_date')::date = app.earliest_delivery_date(), 'checkout shows earliest date';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$ declare r jsonb; begin   -- staff may still encode an order for today
  r := app.place_order(jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000030','delivery_method','pickup',
    'delivery_date', (app.earliest_delivery_date() - 1)::text, 'payment_method','cod', 'confirm_now', true,
    'items', jsonb_build_array(jsonb_build_object('product_id',(select id from app.products where sku='ST-RIBEYE'),'qty',1))));
  assert (r ->> 'ok')::boolean, 'staff order for an early date must pass: ' || r::text;
  perform set_config('test.pickup_order', r ->> 'order_id', false);
end $$;

-- 3. pickup: warehouse packs and hands over; cannot record cash; cannot deliver a truck order
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003"}',false);
do $$ declare v uuid := current_setting('test.pickup_order')::uuid; ok boolean := false; begin
  perform app.set_order_status(v, 'packing');
  perform app.toggle_packing_check(id, true) from app.order_packing_checks where order_id = v;
  perform app.mark_packed(v);
  begin perform app.mark_delivered(v, null, 100); exception when others then ok := sqlerrm like 'You cannot record cash%'; end;
  assert ok, 'warehouse must not record cash';
  perform app.mark_delivered(v, null, 0);
  assert (select status from app.orders where id = v) = 'delivered', 'warehouse hands over a pickup order';
end $$;

-- 1. short packing: 10 ordered at 1,000 with 20% voucher = 8,000. Packed 8 -> 6,400.
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$ declare r jsonb; begin
  r := app.place_order(jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000030','delivery_method','own_truck',
    'payment_method','cod', 'voucher_code','FLOW20', 'confirm_now', true,
    'items', jsonb_build_array(jsonb_build_object('product_id',(select id from app.products where sku='ST-RIBEYE'),'qty',10))));
  assert (r ->> 'ok')::boolean, r::text;
  perform set_config('test.short_order', r ->> 'order_id', false);
  assert (select total from app.orders where id = (r ->> 'order_id')::uuid) = 8000, 'ordered total 8,000';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003"}',false);
do $$ declare v uuid := current_setting('test.short_order')::uuid; ok boolean := false; item uuid; o record; begin
  begin perform app.mark_delivered(v, 'x.jpg', 0); exception when others then ok := sqlerrm = 'Not allowed.'; end;
  assert ok, 'warehouse must not deliver a truck order';
  perform app.set_order_status(v, 'packing');
  perform app.toggle_packing_check(id, true) from app.order_packing_checks where order_id = v;
  select id into item from app.order_items where order_id = v and deleted_at is null;
  perform app.mark_packed(v, null, jsonb_build_object(item::text, 8), true);
end $$;
reset role;
do $$ declare v uuid := current_setting('test.short_order')::uuid; o app.orders; i app.order_items; begin
  select * into o from app.orders where id = v; select * into i from app.order_items where order_id = v and deleted_at is null;
  assert i.qty = 10 and i.packed_qty = 8 and i.line_subtotal = 8000 and i.line_total = 8000 and i.line_discount = 1600 and i.net_amount = 6400,
    format('line: %s %s %s %s %s', i.packed_qty, i.line_subtotal, i.line_total, i.line_discount, i.net_amount);
  assert o.subtotal = 8000 and o.voucher_discount = 1600 and o.total = 6400 and o.commission_base = 6400 and o.rebilled_at is not null,
    format('order: %s %s %s %s', o.subtotal, o.voucher_discount, o.total, o.commission_base);
  assert o.vat_amount = 685.71 and o.vatable_sales = 5714.29, format('vat: %s %s', o.vat_amount, o.vatable_sales);   -- 6,400 / 1.12
  assert (select amount from app.order_discounts where order_id = v and kind = 'voucher' and deleted_at is null) = 1600, 'voucher line 1,600';
  assert (select amount from app.commissions where order_id = v and status = 'pending') = 320, 'commission 5% of 6,400';
  assert (select -sum(qty) from app.stock_movements where order_id = v and kind = 'order_out' and item_type = 'product') = 8, 'stock out 8';
  assert exists (select 1 from app.notifications where kind = 'order_changed' and data ->> 'order_id' = v::text
    and user_id = '00000000-0000-0000-0000-000000000030'), 'customer told about the new total';
  assert exists (select 1 from app.notifications where kind = 'packed_qty_changed' and body like '%8,000.00 → 6,400.00%'), 'boss told old and new total';
end $$;

-- 5. payment first: GCash order below 5,000 cannot be packed until paid; a big one can
update app.app_settings set value = '5000' where key = 'prepaid_verify_below';
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$ declare r jsonb; begin
  r := app.place_order(jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000030','delivery_method','pickup',
    'payment_method','gcash', 'confirm_now', true,
    'items', jsonb_build_array(jsonb_build_object('product_id',(select id from app.products where sku='ST-RIBEYE'),'qty',2))));
  perform set_config('test.small_order', r ->> 'order_id', false);
  r := app.place_order(jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000030','delivery_method','pickup',
    'payment_method','gcash', 'confirm_now', true,
    'items', jsonb_build_array(jsonb_build_object('product_id',(select id from app.products where sku='ST-RIBEYE'),'qty',5))));
  perform set_config('test.big_order', r ->> 'order_id', false);
  assert (select payment_first from app.v_orders where id = current_setting('test.small_order')::uuid), 'small order marked payment first';
  assert not (select payment_first from app.v_orders where id = current_setting('test.big_order')::uuid), 'order at 5,000 is not small';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003"}',false);
do $$ declare ok boolean := false; begin
  begin perform app.set_order_status(current_setting('test.small_order')::uuid, 'packing'); exception when others then ok := sqlerrm like 'Payment first%'; end;
  assert ok, 'unpaid small prepaid order must not be packed';
  perform app.set_order_status(current_setting('test.big_order')::uuid, 'packing');
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
select app.record_payment(current_setting('test.small_order')::uuid, 2000, 'gcash') is not null as paid_small;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003"}',false);
select app.set_order_status(current_setting('test.small_order')::uuid, 'packing');
reset role;
do $$ begin
  assert (select status from app.orders where id = current_setting('test.small_order')::uuid) = 'packing', 'paid small order can be packed';
  assert exists (select 1 from app.notifications where kind = 'payment_first' and data ->> 'order_id' = current_setting('test.small_order')), 'customer asked to pay first';
  assert not exists (select 1 from app.notifications where kind = 'payment_first' and data ->> 'order_id' = current_setting('test.big_order')), 'big order: no pay-first message';
end $$;
-- 0024: an unpaid pay-first order cannot be handed over (pickup) or sent out (truck), even after the boss let it be packed
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$ declare r jsonb; begin
  r := app.place_order(jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000030','delivery_method','pickup',
    'payment_method','maya', 'confirm_now', true,
    'items', jsonb_build_array(jsonb_build_object('product_id',(select id from app.products where sku='ST-RIBEYE'),'qty',1))));
  perform set_config('test.unpaid_pickup', r ->> 'order_id', false);
  r := app.place_order(jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000030','delivery_method','own_truck',
    'payment_method','bank_transfer', 'confirm_now', true,
    'items', jsonb_build_array(jsonb_build_object('product_id',(select id from app.products where sku='ST-RIBEYE'),'qty',1))));
  perform set_config('test.unpaid_truck', r ->> 'order_id', false);
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);   -- owner override: start packing
select app.set_order_status(current_setting('test.unpaid_pickup')::uuid, 'packing'), app.set_order_status(current_setting('test.unpaid_truck')::uuid, 'packing');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003"}',false);   -- warehouse packs, cannot hand over
do $$ declare ok boolean := false; begin
  perform app.toggle_packing_check(id, true) from app.order_packing_checks
    where order_id in (current_setting('test.unpaid_pickup')::uuid, current_setting('test.unpaid_truck')::uuid);
  perform app.mark_packed(current_setting('test.unpaid_pickup')::uuid);
  perform app.mark_packed(current_setting('test.unpaid_truck')::uuid);
  assert (select payment_first from app.v_orders where id = current_setting('test.unpaid_pickup')::uuid), 'packed unpaid order still marked payment first';
  begin perform app.mark_delivered(current_setting('test.unpaid_pickup')::uuid, null, 0); exception when others then ok := sqlerrm like 'Payment first%'; end;
  assert ok, 'unpaid pay-first pickup must not be handed over';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);   -- even the owner cannot send it out unpaid
do $$ declare ok boolean := false; begin
  begin perform app.set_order_status(current_setting('test.unpaid_truck')::uuid, 'out_for_delivery'); exception when others then ok := sqlerrm like 'Payment first%'; end;
  assert ok, 'unpaid pay-first truck order must not be sent out';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);   -- office records both payments
select app.record_payment(current_setting('test.unpaid_pickup')::uuid, 1000, 'maya') is not null, app.record_payment(current_setting('test.unpaid_truck')::uuid, 1000, 'bank_transfer') is not null;
-- 0025: cannot send out without the driver's name, mobile and plate; a hired driver is typed in
do $$ declare ok boolean := false; begin
  begin perform app.set_order_status(current_setting('test.unpaid_truck')::uuid, 'out_for_delivery'); exception when others then ok := sqlerrm like 'Add the driver%'; end;
  assert ok, 'no driver details: cannot send out';
  ok := false;
  begin perform app.assign_delivery(current_setting('test.unpaid_truck')::uuid, null, current_date, '  ', '0917', null, 'X'); exception when others then ok := sqlerrm like 'Type the driver%'; end;
  assert ok, 'hired driver needs a name';
  perform app.assign_delivery(current_setting('test.unpaid_truck')::uuid, null, current_date, ' Juan Hired ', '0917 555 0101', 'White L300 (Lalamove)', 'abc 1234');
end $$;
select app.set_order_status(current_setting('test.unpaid_truck')::uuid, 'out_for_delivery');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000030"}',false);   -- the customer sees driver and car
do $$ declare r record; begin
  select * into r from app.portal_order_driver(current_setting('test.unpaid_truck')::uuid);
  assert r.driver_name = 'Juan Hired' and r.driver_phone = '0917 555 0101' and r.vehicle = 'White L300 (Lalamove)' and r.plate_no = 'ABC 1234', 'customer sees hired driver, mobile, car, plate';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000004"}',false);   -- another person's login sees nothing
do $$ begin
  assert not exists (select 1 from app.portal_order_driver(current_setting('test.unpaid_truck')::uuid)), 'driver details only for that customer';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003"}',false);
select app.mark_delivered(current_setting('test.unpaid_pickup')::uuid, null, 0);
reset role;
do $$ begin
  assert (select status from app.orders where id = current_setting('test.unpaid_pickup')::uuid) = 'completed'
      or (select status from app.orders where id = current_setting('test.unpaid_pickup')::uuid) = 'delivered', 'paid pickup handed over';
  assert (select status from app.orders where id = current_setting('test.unpaid_truck')::uuid) = 'out_for_delivery', 'paid truck order sent out';
end $$;
update app.app_settings set value = 'null' where key = 'prepaid_verify_below';

-- 6. overdue customer: a new CREDIT order is flagged to the boss; a COD order is not
update app.orders set payment_method = 'credit_7', due_date = current_date - 3, payment_status = 'overdue'
  where id = current_setting('test.short_order')::uuid;
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$ declare r jsonb; c jsonb; begin
  r := app.place_order(jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000030','delivery_method','pickup',
    'payment_method','credit_7', 'items', jsonb_build_array(jsonb_build_object('product_id',(select id from app.products where sku='ST-RIBEYE'),'qty',1))));
  c := app.place_order(jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000030','delivery_method','pickup',
    'payment_method','cod', 'items', jsonb_build_array(jsonb_build_object('product_id',(select id from app.products where sku='ST-RIBEYE'),'qty',1))));
  assert (select overdue_flagged from app.v_orders where id = (r ->> 'order_id')::uuid), 'credit order from overdue customer is flagged';
  assert not (select overdue_flagged from app.v_orders where id = (c ->> 'order_id')::uuid), 'COD order is not flagged';
  perform set_config('test.flag_order', r ->> 'order_id', false);
end $$;
reset role;
do $$ begin
  assert exists (select 1 from app.notifications where kind = 'overdue_customer_order' and data ->> 'order_id' = current_setting('test.flag_order')
    and body like '%6,400.00%'), 'boss told, with the overdue amount';
end $$;

-- 4. reminder: a New order waiting 31 minutes is reminded once, not again right away
update app.orders set created_at = now() - interval '31 minutes' where id = current_setting('test.flag_order')::uuid;
do $$ declare n int; begin
  n := app.job_remind_new_orders();
  assert n >= 1, 'waiting order reminded';
  assert exists (select 1 from app.notifications where kind = 'new_order_waiting' and data ->> 'order_id' = current_setting('test.flag_order')), 'reminder notification made';
  assert app.job_remind_new_orders() = 0, 'no second reminder straight away';
end $$;
update app.app_settings set value = '0' where key = 'order_lead_days';
update app.app_settings set value = '5000' where key = 'prepaid_verify_below';
do $$ begin
  assert app.earliest_delivery_date('2026-12-01 11:59+08') = date '2026-12-01', 'live setting: before noon -> same day';
  assert app.earliest_delivery_date('2026-12-01 12:00+08') = date '2026-12-02', 'live setting: from noon -> next day';
end $$;
-- 0025: driver details in the order list, the "sent out" message, and a staff driver's car remembered
do $$ begin
  assert (select driver_name = 'Juan Hired' and plate_no = 'ABC 1234' and driver_id is null from app.v_orders where id = current_setting('test.unpaid_truck')::uuid), 'order list shows hired driver';
  assert exists (select 1 from app.notifications where kind = 'order_status' and data ->> 'order_id' = current_setting('test.unpaid_truck')
    and data ->> 'status' = 'out_for_delivery' and body = 'Juan Hired · 0917 555 0101 · White L300 (Lalamove) · ABC 1234'), 'sent-out message carries driver and car';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
set role authenticated;
select app.assign_delivery(current_setting('test.flag_order')::uuid, '00000000-0000-0000-0000-000000000004', current_date);
reset role;
do $$ begin
  assert (select vehicle = 'White van' and plate_no = 'TST 004' and driver_phone = '0917 000 0004' and driver_name <> ''
    from app.deliveries where order_id = current_setting('test.flag_order')::uuid and deleted_at is null), 'staff driver: car and plate from last delivery';
end $$;
update app.deliveries set deleted_at = now() where order_id = current_setting('test.flag_order')::uuid;
-- 0026: staff app accounts need a @sunnyfoods.com.ph email; agent and order accounts may use any email
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000041','x41@gmail.com'),('00000000-0000-0000-0000-000000000042','x42@sunnyfoods.com.ph'),
  ('00000000-0000-0000-0000-000000000043','x43@gmail.com'),('00000000-0000-0000-0000-000000000044','x44@gmail.com'),('00000000-0000-0000-0000-000000000045','x45@gmail.com');
do $$
declare bad text; ok boolean;
begin
  -- exact answers of the checker (case, spaces, look-alike domains, nothing entered)
  assert app.is_staff_email('Ana@SunnyFoods.com.ph') and app.is_staff_email('  ana@sunnyfoods.com.ph '), 'company email accepted (any case, spaces trimmed)';
  foreach bad in array array['ana@gmail.com','ana@mail.sunnyfoods.com.ph','ana@sunnyfoods.com.ph.evil.com','ana@evilsunnyfoods.com.ph','ana@sunnyfoods.com','@sunnyfoods.com.ph','ana@x@sunnyfoods.com.ph',''] loop
    assert not app.is_staff_email(bad), 'must be refused: ' || bad;
  end loop;
  assert not app.is_staff_email(null), 'no email is refused';

  -- staff profile with an outside email: refused, with the message
  ok := false;
  begin insert into app.profiles (id, full_name, email, role_key) values ('00000000-0000-0000-0000-000000000041','Out Sider','x41@gmail.com','office');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Staff accounts need a @sunnyfoods.com.ph email.'; end;
  assert ok, 'staff profile with a gmail address must be refused';
  -- staff profile with no email: refused
  ok := false;
  begin insert into app.profiles (id, full_name, email, role_key) values ('00000000-0000-0000-0000-000000000041','No Mail',null,'driver');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Staff accounts need a @sunnyfoods.com.ph email.'; end;
  assert ok, 'staff profile with no email must be refused';
  -- staff profile with a company email: saved
  insert into app.profiles (id, full_name, email, role_key) values ('00000000-0000-0000-0000-000000000042','In Sider','x42@sunnyfoods.com.ph','warehouse');
  assert (select count(*) = 1 from app.profiles where id = '00000000-0000-0000-0000-000000000042'), 'staff profile with a company email is saved';
  -- changing a staff email to an outside one: refused
  ok := false;
  begin update app.profiles set email = 'x42@yahoo.com' where id = '00000000-0000-0000-0000-000000000042';
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Staff accounts need a @sunnyfoods.com.ph email.'; end;
  assert ok, 'staff email cannot be changed to an outside address';

  -- agent and order accounts: any email
  insert into app.profiles (id, full_name, email, role_key, agent_id) values ('00000000-0000-0000-0000-000000000043','Any Agent','x43@gmail.com','agent','a0000000-0000-0000-0000-000000000001');
  insert into app.profiles (id, full_name, email, role_key, customer_id) values ('00000000-0000-0000-0000-000000000044','Any Customer','x44@gmail.com','customer','c0000000-0000-0000-0000-000000000001');
  assert (select count(*) = 2 from app.profiles where id in ('00000000-0000-0000-0000-000000000043','00000000-0000-0000-0000-000000000044')), 'agent and customer keep any email';
  -- an agent cannot be turned into staff with an outside email
  ok := false;
  begin update app.profiles set role_key = 'office', agent_id = null where id = '00000000-0000-0000-0000-000000000043';
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Staff accounts need a @sunnyfoods.com.ph email.'; end;
  assert ok, 'outside email cannot be moved to a staff role';

  -- sign-up requests: staff need the company email, agents do not
  ok := false;
  begin insert into app.signup_requests (user_id, area, full_name, email) values ('00000000-0000-0000-0000-000000000045','internal','Out Staff','x45@gmail.com');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Staff accounts need a @sunnyfoods.com.ph email.'; end;
  assert ok, 'staff sign-up with a gmail address must be refused';
  insert into app.signup_requests (user_id, area, full_name, email, agent_type) values ('00000000-0000-0000-0000-000000000045','agent','Out Agent','x45@gmail.com','agent');
  assert (select count(*) = 1 from app.signup_requests where user_id = '00000000-0000-0000-0000-000000000045' and area = 'agent'), 'agent sign-up with a gmail address is saved';
end $$;
-- 0027: one named outside address may hold a staff account; the rest of that domain may not
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000046','x46@sister.example'),('00000000-0000-0000-0000-000000000047','x47@sister.example'),
  ('00000000-0000-0000-0000-000000000048','x48@sister.example');
do $$
declare ok boolean;
begin
  assert not app.is_staff_email('x46@sister.example'), 'outside address is refused before it is listed';
  insert into app.staff_email_exceptions (email, note) values ('x46@sister.example', 'smoke test');
  assert app.is_staff_email('x46@sister.example') and app.is_staff_email(' X46@Sister.Example '), 'listed address accepted (any case, spaces trimmed)';
  assert not app.is_staff_email('x47@sister.example') and not app.is_staff_email('x46@sister.example.evil.com') and not app.is_staff_email('ax46@sister.example'),
    'only the exact listed address is accepted';
  assert app.is_staff_email('ana@sunnyfoods.com.ph') and not app.is_staff_email('ana@gmail.com') and not app.is_staff_email(null), 'company rule unchanged';

  -- the listed address can be a boss; another address of the same domain cannot be staff
  insert into app.profiles (id, full_name, email, role_key) values ('00000000-0000-0000-0000-000000000046','Sister Boss','X46@sister.example','owner');
  assert (select count(*) = 1 from app.profiles where id = '00000000-0000-0000-0000-000000000046' and role_key = 'owner'), 'listed address saved as Owner';
  ok := false;
  begin insert into app.profiles (id, full_name, email, role_key) values ('00000000-0000-0000-0000-000000000047','Sister Other','x47@sister.example','office');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Staff accounts need a @sunnyfoods.com.ph email.'; end;
  assert ok, 'unlisted address of the same outside domain must be refused';
  -- staff sign-up request: listed address saved, unlisted refused
  insert into app.signup_requests (user_id, area, full_name, email) values ('00000000-0000-0000-0000-000000000048','internal','Sister Signup','x46@sister.example');
  assert (select count(*) = 1 from app.signup_requests where user_id = '00000000-0000-0000-0000-000000000048'), 'staff sign-up with the listed address is saved';
  ok := false;
  begin update app.signup_requests set email = 'x48@sister.example' where user_id = '00000000-0000-0000-0000-000000000048';
  exception when sqlstate 'P0001' then ok := true; end;
  assert ok, 'staff sign-up with an unlisted outside address must be refused';

  -- the list takes exact lower-case addresses only: no upper case, no whole domain
  ok := false;
  begin insert into app.staff_email_exceptions (email) values ('Boss@Sister.Example'); exception when check_violation then ok := true; end;
  assert ok, 'list refuses an address that is not lower case';
  ok := false;
  begin insert into app.staff_email_exceptions (email) values ('@sister.example'); exception when check_violation then ok := true; end;
  assert ok, 'list refuses a whole domain';
  ok := false;
  begin insert into app.staff_email_exceptions (email) values ('sister.example'); exception when check_violation then ok := true; end;
  assert ok, 'list refuses a bare domain';

  -- taken off the list: refused again
  delete from app.staff_email_exceptions where email = 'x46@sister.example';
  assert not app.is_staff_email('x46@sister.example'), 'address is refused again once it is off the list';
  insert into app.staff_email_exceptions (email, note) values ('x46@sister.example', 'smoke test');
end $$;
-- who may see the list: bosses read it, office staff see nothing, nobody writes it from the app
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
do $$ declare ok boolean := false; begin
  assert (select count(*) = 1 from app.staff_email_exceptions), 'Owner reads the list';
  begin insert into app.staff_email_exceptions (email) values ('x49@sister.example'); exception when insufficient_privilege then ok := true; end;
  assert ok, 'Owner cannot add to the list from the app';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$ begin
  assert (select count(*) = 0 from app.staff_email_exceptions), 'office staff cannot read the list';
  assert app.is_staff_email('x46@sister.example'), 'the check itself still works for a user who cannot read the list';
end $$;
reset role;

-- =====================================================================
-- 0028 HR part. Runs in one transaction that is rolled back, so no HR test row stays (lesson X-005).
-- Users: 01 Owner, 02 office, 05 customer, 50 HR, 51 person given Master Control, 52 office with "HR edit" given by the Owner.
-- =====================================================================
begin;
-- set-up rows are made by "the system" (no logged-in user): reset role does not clear the test user of the block before
select set_config('request.jwt.claims','',false);
do $$ begin assert auth.uid() is null, 'set-up must run with no logged-in test user (guard, lesson L-029)'; end $$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000050','hr@sunnyfoods.com.ph'),
  ('00000000-0000-0000-0000-000000000051','admin@sunnyfoods.com.ph'),('00000000-0000-0000-0000-000000000052','hr2@sunnyfoods.com.ph'),
  ('00000000-0000-0000-0000-000000000053','new53@sunnyfoods.com.ph');
insert into app.profiles (id, full_name, email, role_key) values ('00000000-0000-0000-0000-000000000050','HR','hr@sunnyfoods.com.ph','hr'),
  ('00000000-0000-0000-0000-000000000051','Master','admin@sunnyfoods.com.ph','office'),('00000000-0000-0000-0000-000000000052','Helper','hr2@sunnyfoods.com.ph','office');
insert into app.user_permission_overrides (user_id, module, level, scope) values ('00000000-0000-0000-0000-000000000051','settings',5,'all'),
  ('00000000-0000-0000-0000-000000000051','trash',5,'all');
do $$ begin
  assert (select area = 'internal' and active from app.roles where key = 'hr'), 'role HR exists and is a staff role';
  assert app.perm_for('00000000-0000-0000-0000-000000000050','hr') = 5 and app.perm_for('00000000-0000-0000-0000-000000000001','hr') = 5, 'HR and Owner have HR access';
  assert app.perm_for('00000000-0000-0000-0000-000000000051','hr') = 0 and app.perm_for('00000000-0000-0000-0000-000000000002','hr') = 0
    and app.perm_for('00000000-0000-0000-0000-000000000003','hr') = 0 and app.perm_for('00000000-0000-0000-0000-000000000004','hr') = 0,
    'office (with or without Master Control), warehouse and driver have NO HR access';
  assert (select count(*) = 1 from app.role_permissions where role_key = 'hr' and level > 0), 'the HR role opens nothing but the HR part';
end $$;

-- ---- HR enters records
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000050"}',false);
insert into app.hr_employees (id, full_name, position, status, date_hired, sss_no) values
  ('e0000000-0000-0000-0000-000000000001','Ana Regular','Packer','regular','2025-01-06','34-1234567-8'),
  ('e0000000-0000-0000-0000-000000000002','Ben Probation','Driver','probationary','2026-11-02',''),
  ('e0000000-0000-0000-0000-000000000003','HR Herself','HR officer','regular','2024-03-01','');
do $$
declare ok boolean; b record; v_id uuid;
begin
  assert (select count(*) = 3 from app.hr_employees), 'HR sees the employees she added';
  assert (select created_by = '00000000-0000-0000-0000-000000000050' from app.hr_employees where id = 'e0000000-0000-0000-0000-000000000001'), 'who added it is saved';

  -- attendance: one line per employee per day; an empty line is refused
  insert into app.hr_attendance (employee_id, day, time_in, time_out) values ('e0000000-0000-0000-0000-000000000001','2026-12-14','08:02','17:10');
  insert into app.hr_attendance (employee_id, day, note) values ('e0000000-0000-0000-0000-000000000002','2026-12-14','Absent, no call');
  ok := false;
  begin insert into app.hr_attendance (employee_id, day, time_in) values ('e0000000-0000-0000-0000-000000000001','2026-12-14','09:00');
  exception when unique_violation then ok := true; end;
  assert ok, 'a second attendance line for the same employee and day is refused';
  ok := false;
  begin insert into app.hr_attendance (employee_id, day) values ('e0000000-0000-0000-0000-000000000001','2026-12-15');
  exception when check_violation then ok := true; end;
  assert ok, 'an attendance line with no time and no note is refused';

  -- leaves: 5 days service incentive leave a year, only once Regular
  ok := false;
  begin insert into app.hr_leaves (employee_id, leave_type, start_date, end_date, days) values ('e0000000-0000-0000-0000-000000000002','service_incentive','2026-12-01','2026-12-01',1);
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Service incentive leave starts once the employee is Regular.'; end;
  assert ok, 'service incentive leave is refused for an employee who is not Regular';
  select * into b from app.hr_leave_balance('e0000000-0000-0000-0000-000000000002', 2026);
  assert b.entitled = 0 and b.used = 0 and b.remaining = 0, 'not Regular: 0 days';
  insert into app.hr_leaves (employee_id, leave_type, start_date, end_date, days) values ('e0000000-0000-0000-0000-000000000002','paternity','2026-12-01','2026-12-07',7);
  insert into app.hr_leaves (employee_id, leave_type, start_date, end_date, days, reason) values ('e0000000-0000-0000-0000-000000000001','service_incentive','2026-03-02','2026-03-04',3,'Family trip');
  insert into app.hr_leaves (employee_id, leave_type, start_date, end_date, half_day, days) values ('e0000000-0000-0000-0000-000000000001','service_incentive','2026-06-10','2026-06-10',true,0.5);
  select * into b from app.hr_leave_balance('e0000000-0000-0000-0000-000000000001', 2026);
  assert b.entitled = 5 and b.used = 3.5 and b.remaining = 1.5, format('balance after 3 + 0.5 days: %s', b);
  ok := false;
  begin insert into app.hr_leaves (employee_id, leave_type, start_date, end_date, days) values ('e0000000-0000-0000-0000-000000000001','service_incentive','2026-09-01','2026-09-02',2);
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Not enough service incentive leave: 1.5 of 5 days left this year.'; end;
  assert ok, 'more leave than what is left is refused';
  insert into app.hr_leaves (employee_id, leave_type, start_date, end_date, days) values ('e0000000-0000-0000-0000-000000000001','service_incentive','2026-09-01','2026-09-01',1);
  insert into app.hr_leaves (id, employee_id, leave_type, start_date, end_date, half_day, days) values ('e1000000-0000-0000-0000-000000000001','e0000000-0000-0000-0000-000000000001','service_incentive','2026-10-05','2026-10-05',true,0.5);
  select * into b from app.hr_leave_balance('e0000000-0000-0000-0000-000000000001', 2026);
  assert b.used = 5 and b.remaining = 0, 'exactly 5 days can be used';
  ok := false;
  begin insert into app.hr_leaves (employee_id, leave_type, start_date, end_date, half_day, days) values ('e0000000-0000-0000-0000-000000000001','service_incentive','2026-11-05','2026-11-05',true,0.5);
  exception when sqlstate 'P0001' then ok := true; end;
  assert ok, 'the 6th day is refused';
  -- next year starts fresh (no carry-over); editing a saved leave does not count itself twice
  insert into app.hr_leaves (employee_id, leave_type, start_date, end_date, days) values ('e0000000-0000-0000-0000-000000000001','service_incentive','2027-01-04','2027-01-08',5);
  update app.hr_leaves set reason = 'Clinic' where id = 'e1000000-0000-0000-0000-000000000001';
  assert (select remaining = 0 from app.hr_leave_balance('e0000000-0000-0000-0000-000000000001', 2027)), 'a new year has its own 5 days';
  ok := false;
  begin insert into app.hr_leaves (employee_id, leave_type, start_date, end_date, days) values ('e0000000-0000-0000-0000-000000000002','solo_parent','2026-12-10','2026-12-11',3);
  exception when sqlstate 'P0001' then ok := true; end;
  assert ok, 'more days than the dates cover is refused';
  ok := false;
  begin insert into app.hr_leaves (employee_id, leave_type, start_date, end_date, half_day, days) values ('e0000000-0000-0000-0000-000000000002','solo_parent','2026-12-10','2026-12-11',true,0.5);
  exception when sqlstate 'P0001' then ok := true; end;
  assert ok, 'a half day over two dates is refused';
  ok := false;
  begin insert into app.hr_leaves (employee_id, leave_type, start_date, end_date, days) values ('e0000000-0000-0000-0000-000000000002','vacation','2026-12-10','2026-12-10',1);
  exception when check_violation then ok := true; end;
  assert ok, 'only the 4 leave types are accepted';

  -- disciplinary record: the signed copy can only sit in the record's own folder
  insert into app.hr_discipline (id, employee_id, record_type, case_date, details) values
    ('d0000000-0000-0000-0000-000000000001','e0000000-0000-0000-0000-000000000002','written_warning','2026-12-10','Late 3 times this month');
  ok := false;
  begin update app.hr_discipline set signed_copy_path = 'proofs/someone-else/file.pdf' where id = 'd0000000-0000-0000-0000-000000000001';
  exception when check_violation then ok := true; end;
  assert ok, 'a file path outside the record''s own folder is refused';
  ok := false;
  begin update app.hr_discipline set signed_copy_path = 'hr/discipline/d0000000-0000-0000-0000-000000000002/x.pdf' where id = 'd0000000-0000-0000-0000-000000000001';
  exception when check_violation then ok := true; end;
  assert ok, 'another record''s folder is refused';
  update app.hr_discipline set signed_copy_path = 'hr/discipline/d0000000-0000-0000-0000-000000000001/x.pdf', signed_copy_name = 'warning.pdf', signed_copy_at = now()
    where id = 'd0000000-0000-0000-0000-000000000001';
  assert (select signed_copy_name = 'warning.pdf' from app.hr_discipline where id = 'd0000000-0000-0000-0000-000000000001'), 'signed copy saved';

  -- salary history, government amounts, loans, 13th month
  insert into app.hr_salaries (employee_id, effective_from, pay_basis, basic_salary, allowances) values
    ('e0000000-0000-0000-0000-000000000001','2025-01-06','monthly',18000,1500),('e0000000-0000-0000-0000-000000000001','2026-07-01','monthly',20000.50,2000);
  ok := false;
  begin insert into app.hr_salaries (employee_id, effective_from, basic_salary) values ('e0000000-0000-0000-0000-000000000001','2026-07-01',21000);
  exception when unique_violation then ok := true; end;
  assert ok, 'two salary lines starting the same day are refused';
  assert (select basic_salary = 20000.50 and allowances = 2000 from app.hr_salaries where employee_id = 'e0000000-0000-0000-0000-000000000001'
          and effective_from <= '2026-12-15' order by effective_from desc limit 1), 'current salary = the newest line that has started';
  insert into app.hr_contributions (employee_id, month, sss_ee, sss_er, philhealth_ee, philhealth_er, pagibig_ee, pagibig_er, tax) values
    ('e0000000-0000-0000-0000-000000000001','2026-11-01',900,1900,500,500,200,200,1250.75);
  ok := false;
  begin insert into app.hr_contributions (employee_id, month, sss_ee) values ('e0000000-0000-0000-0000-000000000001','2026-11-15',900);
  exception when check_violation then ok := true; end;
  assert ok, 'a contribution month must be the first day of a month';
  ok := false;
  begin insert into app.hr_contributions (employee_id, month, sss_ee) values ('e0000000-0000-0000-0000-000000000001','2026-11-01',900);
  exception when unique_violation then ok := true; end;
  assert ok, 'one contribution line per employee per month';
  insert into app.hr_loans (employee_id, kind, label, amount, monthly_payment, balance) values ('e0000000-0000-0000-0000-000000000001','sss','Salary loan',20000,923.50,15000);
  ok := false;
  begin insert into app.hr_loans (employee_id, kind, amount, balance) values ('e0000000-0000-0000-0000-000000000001','pagibig',10000,12000);
  exception when check_violation then ok := true; end;
  assert ok, 'a loan balance above the loan amount is refused';
  insert into app.hr_thirteenth (employee_id, year, amount) values ('e0000000-0000-0000-0000-000000000001',2026,19000);
  ok := false;
  begin insert into app.hr_thirteenth (employee_id, year, amount) values ('e0000000-0000-0000-0000-000000000001',2026,1);
  exception when unique_violation then ok := true; end;
  assert ok, 'one 13th month line per employee per year';

  -- remove = kept but marked; a real delete is blocked
  select id into v_id from app.hr_attendance where employee_id = 'e0000000-0000-0000-0000-000000000002';
  update app.hr_attendance set deleted_at = now() where id = v_id;
  assert (select deleted_by = '00000000-0000-0000-0000-000000000050' from app.hr_attendance where id = v_id), 'HR can remove a line (it is kept, marked removed)';
  insert into app.hr_attendance (employee_id, day, time_in) values ('e0000000-0000-0000-0000-000000000002','2026-12-14','08:00');
  ok := false;
  begin delete from app.hr_attendance where id = v_id; exception when others then ok := true; end;
  assert ok, 'a real delete of an HR line is refused';

  -- Undo of her own last change works; the history itself is for the boss only
  assert app.my_last_change('hr_employees', 'e0000000-0000-0000-0000-000000000002') is not null, 'HR change is in the history';
  update app.hr_employees set position = 'Helper' where id = 'e0000000-0000-0000-0000-000000000002';
  perform app.undo_change(app.my_last_change('hr_employees', 'e0000000-0000-0000-0000-000000000002'));
  assert (select position = 'Driver' from app.hr_employees where id = 'e0000000-0000-0000-0000-000000000002'), 'Undo puts the old value back';
  assert (select count(*) = 0 from app.audit_log), 'HR cannot read the history list';
end $$;

-- ---- HR's own record: linked by the boss; then her own salary and disciplinary records are for the boss only
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
do $$ begin
  update app.hr_employees set profile_id = '00000000-0000-0000-0000-000000000050' where id = 'e0000000-0000-0000-0000-000000000003';
  insert into app.hr_salaries (employee_id, effective_from, basic_salary) values ('e0000000-0000-0000-0000-000000000003','2024-03-01',30000);
  insert into app.hr_discipline (employee_id, record_type, case_date, details) values ('e0000000-0000-0000-0000-000000000003','verbal_warning','2026-12-01','Boss-only note');
  insert into app.hr_thirteenth (employee_id, year, amount) values ('e0000000-0000-0000-0000-000000000003',2026,30000);
  assert (select count(*) = 3 from app.hr_salaries) and (select count(*) = 2 from app.hr_discipline), 'the boss sees every salary and disciplinary record';
  assert (select count(*) > 0 from app.audit_log where table_name like 'hr\_%'), 'the boss reads the HR history';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000050"}',false);
do $$
declare ok boolean; n int;
begin
  assert (select count(*) = 2 from app.hr_salaries) and (select count(*) = 1 from app.hr_discipline) and (select count(*) = 1 from app.hr_thirteenth),
    'HR does not see her own salary, disciplinary record or 13th month';
  ok := false;
  begin insert into app.hr_salaries (employee_id, effective_from, basic_salary) values ('e0000000-0000-0000-0000-000000000003','2026-12-01',99999);
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'HR cannot add a salary line to her own record';
  update app.hr_salaries set basic_salary = 99999 where employee_id = 'e0000000-0000-0000-0000-000000000003';
  get diagnostics n = row_count;
  assert n = 0, 'HR cannot change her own salary';
  ok := false;
  begin update app.hr_employees set profile_id = null where id = 'e0000000-0000-0000-0000-000000000003';
  exception when sqlstate 'P0001' then ok := sqlerrm = 'This is your own employee record. Only the boss can change it.'; end;
  assert ok, 'HR cannot unlink her own employee record';
  ok := false;
  begin update app.hr_employees set deleted_at = now() where id = 'e0000000-0000-0000-0000-000000000003';
  exception when sqlstate 'P0001' then ok := true; end;
  assert ok, 'HR cannot remove her own employee record';
  ok := false;
  begin update app.hr_employees set profile_id = '00000000-0000-0000-0000-000000000050' where id = 'e0000000-0000-0000-0000-000000000002';
  exception when unique_violation then ok := true; end;
  assert ok, 'one login can be linked to one employee record only';
  -- her own attendance and leave stay hers to enter (HR enters everything)
  insert into app.hr_attendance (employee_id, day, time_in) values ('e0000000-0000-0000-0000-000000000003','2026-12-14','08:00');
end $$;

-- ---- everyone else is blocked: office, a person given Master Control, customer
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$
declare ok boolean; t text; n int;
begin
  foreach t in array array['hr_employees','hr_attendance','hr_leaves','hr_discipline','hr_salaries','hr_contributions','hr_loans','hr_thirteenth'] loop
    execute format('select count(*) from app.%I', t) into n;
    assert n = 0, format('office staff must see nothing in %s', t);
  end loop;
  ok := false;
  begin insert into app.hr_employees (full_name) values ('Sneak'); exception when insufficient_privilege then ok := true; end;
  assert ok, 'office staff cannot add an employee';
  ok := false;
  begin insert into app.hr_salaries (employee_id, effective_from, basic_salary) values ('e0000000-0000-0000-0000-000000000001','2026-12-01',1);
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'office staff cannot add a salary line';
  update app.hr_employees set full_name = 'Changed';
  get diagnostics n = row_count;
  assert n = 0, 'office staff cannot change employees';
  assert not app.hr_can(1::smallint) and not app.hr_can_private('e0000000-0000-0000-0000-000000000001', 1::smallint), 'office: no HR access';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000051"}',false);
do $$
declare ok boolean; t text; n int;
begin
  assert app.can('settings', 5::smallint) and app.can('trash', 1::smallint), 'this Master Control person has Master Control and Trash';
  foreach t in array array['hr_employees','hr_attendance','hr_leaves','hr_discipline','hr_salaries','hr_contributions','hr_loans','hr_thirteenth'] loop
    execute format('select count(*) from app.%I', t) into n;
    assert n = 0, format('Master Control must see nothing in %s', t);
  end loop;
  assert (select count(*) > 0 from app.audit_log) and (select count(*) = 0 from app.audit_log where table_name like 'hr\_%'),
    'Master Control reads the history, but no HR lines (salary changes would show there)';
  -- Master Control cannot give HR access: to a role, to a person, or by changing someone's role
  ok := false;
  begin insert into app.role_permissions (role_key, module, level, scope) values ('warehouse','hr',5,'all');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Only the Owner can change HR access.'; end;
  assert ok, 'Master Control cannot give HR access to a role';
  ok := false;
  begin update app.role_permissions set level = 0 where role_key = 'hr' and module = 'hr';
  exception when sqlstate 'P0001' then ok := true; end;
  assert ok, 'Master Control cannot take HR access away from the HR role';
  ok := false;
  begin insert into app.user_permission_overrides (user_id, module, level, scope) values ('00000000-0000-0000-0000-000000000002','hr',5,'all');
  exception when sqlstate 'P0001' then ok := true; end;
  assert ok, 'Master Control cannot give HR access to a person';
  ok := false;
  begin update app.profiles set role_key = 'hr' where id = '00000000-0000-0000-0000-000000000002';
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Only the Owner can give or remove the HR role.'; end;
  assert ok, 'Master Control cannot move a person into the HR role';
  ok := false;
  begin update app.profiles set role_key = 'office' where id = '00000000-0000-0000-0000-000000000050';
  exception when sqlstate 'P0001' then ok := true; end;
  assert ok, 'Master Control cannot move the HR person out of the HR role';
  ok := false;
  begin insert into app.profiles (id, full_name, email, role_key) values ('00000000-0000-0000-0000-000000000053','New HR','new53@sunnyfoods.com.ph','hr');
  exception when sqlstate 'P0001' then ok := true; end;
  assert ok, 'Master Control cannot create an account with the HR role';
  -- other roles and other access still work for this Master Control person
  insert into app.profiles (id, full_name, email, role_key) values ('00000000-0000-0000-0000-000000000053','New Office','new53@sunnyfoods.com.ph','office');
  insert into app.user_permission_overrides (user_id, module, level, scope) values ('00000000-0000-0000-0000-000000000002','reports',1,'all');
  -- Master Control for a person (not the Owner): every access table saves (old fault: "record new has no field user_id"), the old limits still hold
  -- (0038: another access type than their own; this person holds Office)
  update app.role_permissions set level = 2 where role_key = 'warehouse' and module = 'orders';
  assert (select level = 2 from app.role_permissions where role_key = 'warehouse' and module = 'orders'), 'person given Master Control changes a role''s access';
  insert into app.field_visibility (role_key, field, value) values ('driver','stock_qty','on');
  insert into app.roles (key, name, area) values ('checker','Checker','internal');
  update app.approval_rules set threshold = 6 where key = 'manual_discount';
  ok := false;
  begin insert into app.role_permissions (role_key, module, level, scope) values ('owner','reports',1,'all');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Only the Owner can change Owner access.'; end;
  assert ok, 'Master Control cannot change Owner access';
  ok := false;
  begin insert into app.user_permission_overrides (user_id, module, level, scope) values ('00000000-0000-0000-0000-000000000051','reports',5,'all');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'You cannot change your own access or an Owner''s access.'; end;
  assert ok, 'Master Control cannot change their own access';
  -- 0033: the Owner-account rules hold for everyone who is not the Owner (before: only for the Admin role)
  ok := false;
  begin update app.profiles set full_name = 'Not the boss' where id = '00000000-0000-0000-0000-000000000001';
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Only the Owner can change Owner accounts.'; end;
  assert ok, 'Master Control cannot change an Owner account';
  ok := false;
  begin update app.profiles set role_key = 'owner' where id = '00000000-0000-0000-0000-000000000052';
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Only the Owner can change Owner accounts.'; end;
  assert ok, 'Master Control cannot make someone an Owner';
  ok := false;
  begin update app.profiles set role_key = 'warehouse' where id = '00000000-0000-0000-0000-000000000051';
  exception when sqlstate 'P0001' then ok := sqlerrm = 'You cannot change your own role.'; end;
  assert ok, 'Master Control cannot change their own role';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000005"}',false);
do $$ begin
  assert (select count(*) = 0 from app.hr_employees) and (select count(*) = 0 from app.hr_salaries) and not app.hr_can(1::smallint), 'a customer sees nothing of HR';
end $$;

-- ---- the Owner gives one person "HR edit" (level 3): she can add and change, but not remove
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
insert into app.user_permission_overrides (user_id, module, level, scope) values ('00000000-0000-0000-0000-000000000052','hr',3,'all');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000052"}',false);
do $$
declare ok boolean;
begin
  assert (select count(*) = 3 from app.hr_employees), 'a person given HR access by the Owner sees the employees';
  update app.hr_employees set position = 'Senior packer' where id = 'e0000000-0000-0000-0000-000000000001';
  assert (select position = 'Senior packer' from app.hr_employees where id = 'e0000000-0000-0000-0000-000000000001'), 'level 3 can change';
  ok := false;
  begin update app.hr_employees set deleted_at = now() where id = 'e0000000-0000-0000-0000-000000000002';
  exception when sqlstate 'P0001' then ok := sqlerrm = 'You are not allowed to remove HR records.'; end;
  assert ok, 'level 3 cannot remove';
end $$;
reset role;
rollback;
do $$ begin
  assert (select count(*) = 0 from app.hr_employees) and (select count(*) = 0 from app.profiles where role_key = 'hr'), 'HR test rows are rolled back';
end $$;
-- =====================================================================
-- 0032 HR salary approval. Rolled back at the end (lesson X-005).
-- Users: 01 Owner, 02 office, 50 HR (her own employee record is on the monthly list).
-- =====================================================================
begin;
select set_config('request.jwt.claims','',false);
do $$ begin assert auth.uid() is null, 'set-up must run with no logged-in test user (guard, lesson L-029)'; end $$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000050','hr@sunnyfoods.com.ph');
insert into app.profiles (id, full_name, email, role_key) values ('00000000-0000-0000-0000-000000000050','HR','hr@sunnyfoods.com.ph','hr');
insert into app.hr_employees (id, full_name, status, date_hired, profile_id, date_ended) values
  ('e2000000-0000-0000-0000-000000000001','Ana Monthly','regular','2025-01-06',null,null),
  ('e2000000-0000-0000-0000-000000000002','Ben Per Day','probationary','2026-10-01',null,null),
  ('e2000000-0000-0000-0000-000000000003','HR Herself','regular','2024-03-01','00000000-0000-0000-0000-000000000050',null),
  ('e2000000-0000-0000-0000-000000000004','Cora Left','resigned','2024-03-01',null,'2026-10-15');
insert into app.hr_salaries (employee_id, effective_from, pay_basis, basic_salary, allowances) values
  ('e2000000-0000-0000-0000-000000000001','2025-01-06','monthly',20000,2000),
  ('e2000000-0000-0000-0000-000000000002','2026-10-01','daily',600,0),
  ('e2000000-0000-0000-0000-000000000003','2024-03-01','monthly',25000,0),
  ('e2000000-0000-0000-0000-000000000004','2024-03-01','monthly',15000,0);
insert into app.hr_contributions (employee_id, month, sss_ee, sss_er, philhealth_ee, philhealth_er, pagibig_ee, pagibig_er, tax) values
  ('e2000000-0000-0000-0000-000000000001','2026-11-01',900,1900,500,500,200,200,1250);
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000050"}',false);
do $$
declare ok boolean; v_m uuid; v_w uuid; v_line uuid;
begin
  v_m := app.hr_pay_run_create('monthly', '2026-11-15');
  assert (select period_start = '2026-11-01' and period_end = '2026-11-30' and status = 'draft' from app.hr_pay_runs where id = v_m), 'a monthly list covers the whole month';
  assert (select count(*) = 1 from app.hr_pay_lines where run_id = v_m), 'HR sees the monthly lines except her own';
  assert (select amount = 20000 and allowances = 2000 and gov_ee = 1600 and gov_er = 2600 and tax = 1250 and has_gov and days is null
          from app.hr_pay_lines where run_id = v_m), 'a monthly line copies salary, allowances and government amounts';
  ok := false;
  begin perform app.hr_pay_run_create('monthly', '2026-11-01');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'There is already a salary list for this period.'; end;
  assert ok, 'one monthly list per month';

  v_w := app.hr_pay_run_create('weekly', '2026-11-02');
  assert (select period_end = '2026-11-08' from app.hr_pay_runs where id = v_w), 'a weekly list covers 7 days';
  select id into v_line from app.hr_pay_lines where run_id = v_w;
  assert (select count(*) = 1 from app.hr_pay_lines where run_id = v_w), 'the weekly list has only the per-day employee';
  assert (select pay_basis = 'daily' and rate = 600 and days is null and amount = 0 from app.hr_pay_lines where id = v_line), 'days start empty';
  ok := false;
  begin perform app.hr_pay_run_create('weekly', '2026-11-05');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'This week overlaps another weekly salary list.'; end;
  assert ok, 'weekly lists do not overlap';
  ok := false;
  begin perform app.hr_pay_run_send(v_w);
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Type the days worked for every per-day employee first (1 left).'; end;
  assert ok, 'a list cannot be sent before the days are typed';
  perform app.hr_pay_line_set(v_line, 5.5, 100);
  assert (select days = 5.5 and amount = 3300 and allowances = 100 from app.hr_pay_lines where id = v_line), 'amount = rate x days';
  ok := false;
  begin perform app.hr_pay_line_set(v_line, 8, 0);
  exception when sqlstate 'P0001' then ok := sqlerrm like 'Days worked: enter 0 to 7%'; end;
  assert ok, 'more than 7 days in a week is refused';
  ok := false;
  begin perform app.hr_pay_line_set((select id from app.hr_pay_lines where run_id = v_m), 3, 0);
  exception when sqlstate 'P0001' then ok := sqlerrm like 'Monthly salaries come from the HR record.%'; end;
  assert ok, 'a monthly line takes no days';

  perform app.hr_pay_run_send(v_w);
  assert (select status = 'sent' and sent_by = auth.uid() from app.hr_pay_runs where id = v_w), 'sent to the boss';
  ok := false;
  begin perform app.hr_pay_line_set(v_line, 6, 0);
  exception when sqlstate 'P0001' then ok := sqlerrm like 'This salary list is locked%'; end;
  assert ok, 'a sent list is locked for HR';
  ok := false;
  begin perform app.hr_pay_run_decide(v_w, true);
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Only the boss can approve salaries.'; end;
  assert ok, 'HR cannot approve';
  update app.hr_pay_runs set status = 'approved' where id = v_w;
  assert (select status = 'sent' from app.hr_pay_runs where id = v_w), 'HR cannot change the status directly';
end $$;
reset role;
do $$ begin
  assert (select count(*) > 0 and count(*) = (select count(*) from app.profiles where role_key = 'owner' and active and deleted_at is null) from app.notifications n join app.profiles p on p.id = n.user_id
          where n.kind = 'pay_sent' and p.role_key = 'owner' and n.data->>'tk' = 'pay_sent'
            and n.data->'v'->>'from' = '2026-11-02' and n.data->'b'->0->'v'->>'total' = '₱3,400.00'), 'every boss is told (with the total)';
  assert (select count(*) = 0 from app.notifications where kind = 'pay_sent' and user_id = '00000000-0000-0000-0000-000000000050'), 'HR is not told of her own send';
end $$;
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$ begin
  assert (select count(*) = 0 from app.hr_pay_runs) and (select count(*) = 0 from app.hr_pay_lines), 'office staff see no salary lists';
end $$;

select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
do $$
declare ok boolean; v_w uuid := (select id from app.hr_pay_runs where kind = 'weekly');
begin
  assert (select count(*) = 3 from app.hr_pay_lines), 'the boss sees every line, HR''s own too';
  ok := false;
  begin perform app.hr_pay_run_decide(v_w, false, '  ');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Write what HR should fix.'; end;
  assert ok, 'sending back needs a note';
  perform app.hr_pay_run_decide(v_w, false, 'Ben worked 6 days');
  assert (select status = 'returned' and boss_note = 'Ben worked 6 days' from app.hr_pay_runs where id = v_w), 'sent back with the note';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000050"}',false);
do $$
declare ok boolean; v_w uuid := (select id from app.hr_pay_runs where kind = 'weekly');
begin
  perform app.hr_pay_line_set((select id from app.hr_pay_lines where run_id = v_w), 6, 0);
  perform app.hr_pay_run_send(v_w);
  ok := false;
  begin perform app.hr_pay_run_release(v_w, '2026-11-10');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'The boss must approve this salary list first.'; end;
  assert ok, 'not released before approval';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
select app.hr_pay_run_decide((select id from app.hr_pay_runs where kind = 'weekly'), true, '');
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000050"}',false);
do $$
declare ok boolean; v_w uuid := (select id from app.hr_pay_runs where kind = 'weekly');
begin
  assert (select status = 'approved' and amount = 3600 from app.hr_pay_runs r join app.hr_pay_lines l on l.run_id = r.id where r.id = v_w), 'approved with the new days';
  ok := false;
  begin perform app.hr_pay_run_refresh(v_w);
  exception when sqlstate 'P0001' then ok := sqlerrm like 'This salary list is locked%'; end;
  assert ok, 'an approved list is locked';
  ok := false;
  begin perform app.hr_pay_run_release(v_w, ((now() at time zone 'Asia/Manila')::date + 1));
  exception when sqlstate 'P0001' then ok := sqlerrm = 'The release date cannot be in the future.'; end;
  assert ok, 'no release date in the future';
  perform app.hr_pay_run_release(v_w, '2026-11-10');
  assert (select status = 'released' and released_on = '2026-11-10' from app.hr_pay_runs where id = v_w), 'marked released';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
do $$
declare ok boolean; v_m uuid := (select id from app.hr_pay_runs where kind = 'monthly');
begin
  ok := false;
  begin perform app.hr_pay_run_reopen((select id from app.hr_pay_runs where kind = 'weekly'), 'x');
  exception when sqlstate 'P0001' then ok := sqlerrm like 'Only an approved list that is not yet released%'; end;
  assert ok, 'a released list cannot be reopened';
  -- the boss can also send a list himself; then approve and reopen it
  perform app.hr_pay_run_send(v_m);
  perform app.hr_pay_run_decide(v_m, true, '');
  perform app.hr_pay_run_reopen(v_m, 'Ana got a raise');
  assert (select status = 'returned' and boss_note = 'Ana got a raise' from app.hr_pay_runs where id = v_m), 'reopened goes back to HR';
end $$;
reset role;
insert into app.hr_salaries (employee_id, effective_from, pay_basis, basic_salary, allowances) values
  ('e2000000-0000-0000-0000-000000000001','2026-11-16','monthly',21000,2000);
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000050"}',false);
do $$
declare v_m uuid := (select id from app.hr_pay_runs where kind = 'monthly');
begin
  perform app.hr_pay_run_refresh(v_m);
  assert (select amount = 21000 from app.hr_pay_lines where run_id = v_m), 'Refresh takes the new salary';
  perform app.hr_pay_run_remove(v_m);
  assert (select count(*) = 0 from app.hr_pay_runs where kind = 'monthly' and deleted_at is null), 'a list being prepared can be removed';
end $$;
reset role;
do $$ begin
  assert (select count(*) = 1 from app.notifications n join app.profiles p on p.id = n.user_id where n.kind = 'pay_returned'
          and p.id = '00000000-0000-0000-0000-000000000050' and n.data->'b'->0->'v'->>'note' = 'Ben worked 6 days'), 'HR is told it was sent back, with the note';
  assert (select count(*) = 2 and count(distinct data->'v'->>'from') = 2 from app.notifications where kind = 'pay_approved' and user_id = '00000000-0000-0000-0000-000000000050'), 'HR is told of each approval (weekly and monthly)';
  assert (select count(*) = 1 from app.notifications where kind = 'pay_reopened' and user_id = '00000000-0000-0000-0000-000000000050'), 'HR is told it was reopened';
  assert (select count(*) > 0 and count(*) = (select count(*) from app.profiles where role_key = 'owner' and active and deleted_at is null) from app.notifications n join app.profiles p on p.id = n.user_id where n.kind = 'pay_released' and p.role_key = 'owner'), 'every boss is told it was released';
  assert (select count(*) = 0 from app.notifications where kind like 'pay\_%' and user_id = '00000000-0000-0000-0000-000000000002'), 'office staff are told nothing';
  assert (select count(*) = 0 from app.notifications where kind like 'pay\_%' and not data ? 'tk'), 'every salary notification has a text key';
end $$;
rollback;
do $$ begin
  assert (select count(*) = 0 from app.hr_pay_runs), 'salary test rows are rolled back';
end $$;
select 'salary approval OK' as result;
-- =====================================================================
-- 0029 Boss in the agent and order apps + agent check-in with location. Rolled back at the end (lesson X-005).
-- Users: 01 Owner, 46 second Owner, 02 office, 06 agent Juan, 07 agent Maria (resigned, on her last working day, here),
--        60 HR, 61 person given Master Control, 62 a login with no profile yet.
-- =====================================================================
begin;
reset role;
select set_config('request.jwt.claims','',false);
select set_config('sf.acting_area','',false);
do $$ begin assert auth.uid() is null, 'set-up must run with no logged-in test user (guard, lesson L-029)'; end $$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000060','hr60@sunnyfoods.com.ph'),
  ('00000000-0000-0000-0000-000000000061','admin61@sunnyfoods.com.ph'),('00000000-0000-0000-0000-000000000062','new62@example.com');
insert into app.profiles (id, full_name, email, role_key) values ('00000000-0000-0000-0000-000000000060','HR','hr60@sunnyfoods.com.ph','hr'),
  ('00000000-0000-0000-0000-000000000061','Master','admin61@sunnyfoods.com.ph','office');
insert into app.user_permission_overrides (user_id, module, level, scope) values ('00000000-0000-0000-0000-000000000061','settings',5,'all');
insert into app.agents (id, name, referral_code) values ('b0000000-0000-0000-0000-000000000001','Boss as agent','BOSS01');
update app.agents set status = 'resigned', last_working_day = app.today() where id = 'a0000000-0000-0000-0000-000000000002';

-- ---- the Owner chooses his own agent record and his own customer record
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
do $$
declare ok boolean; n_all int;
begin
  ok := false;
  begin perform app.set_own_agent('a0000000-0000-0000-0000-000000000001');
  exception when sqlstate 'P0001' then ok := sqlerrm like 'This agent already has its own login.%'; end;
  assert ok, 'an agent record that has its own login cannot become the boss''s record';
  perform app.set_own_agent('b0000000-0000-0000-0000-000000000001');
  ok := false;
  begin perform app.set_own_customer('c0000000-0000-0000-0000-000000000022');
  exception when sqlstate 'P0001' then ok := sqlerrm like 'An employee account cannot be used.%'; end;
  assert ok, 'an employee account cannot become the boss''s customer record';
  perform app.set_own_customer('c0000000-0000-0000-0000-000000000002');
  assert (select own_agent_id = 'b0000000-0000-0000-0000-000000000001' and own_customer_id = 'c0000000-0000-0000-0000-000000000002'
          from app.profiles where id = auth.uid()), 'both links are saved';
  -- in the staff app nothing changes for him
  assert app.is_owner() and app.is_staff() and app.my_area() = 'internal' and app.perm('orders') = 5 and app.perm('hr') = 5
    and app.my_agent_id() is null and app.acting_area() is null, 'staff app: the Owner is still the Owner';
  ok := false;
  begin perform app.create_agent_profile('00000000-0000-0000-0000-000000000062','b0000000-0000-0000-0000-000000000001');
  exception when sqlstate 'P0001' then ok := sqlerrm like 'An Owner uses this agent record%'; end;
  assert ok, 'the boss''s agent record cannot also get a separate login';
end $$;

-- ---- other people cannot set or take these links
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$
declare ok boolean;
begin
  ok := false;
  begin perform app.set_own_agent('b0000000-0000-0000-0000-000000000001');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Only the Owner can do this.'; end;
  assert ok, 'office cannot link an agent record';
  update app.profiles set own_agent_id = 'b0000000-0000-0000-0000-000000000001' where id = auth.uid();
  assert (select own_agent_id is null from app.profiles where id = auth.uid()), 'a link written straight into a non-Owner profile is dropped';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000046"}',false);
do $$
declare ok boolean;
begin
  ok := false;
  begin perform app.set_own_agent('b0000000-0000-0000-0000-000000000001');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'This agent record is already used by another Owner.'; end;
  assert ok, 'a second Owner cannot take the same agent record';
  ok := false;
  begin update app.profiles set own_customer_id = null where id = '00000000-0000-0000-0000-000000000001';
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Only the Owner can link his own agent or customer record.'; end;
  assert ok, 'one Owner cannot change another Owner''s links';
  perform app.set_own_customer('c0000000-0000-0000-0000-000000000030');
end $$;

-- ---- the Owner inside the AGENT app: he is an agent there, nothing more
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
create temp table t_seen as select (select count(*) from app.customers) as customers, (select count(*) from app.profiles) as profiles;
grant select on t_seen to authenticated;
select set_config('sf.acting_area','agent',false);
do $$
declare ok boolean; v_id uuid; v_id2 uuid;
begin
  assert app.acting_area() = 'agent' and app.my_area() = 'agent' and app.my_role() = 'agent', 'agent app: area and role are the agent''s';
  assert not app.is_owner() and not app.is_staff() and not app.hr_can(1::smallint), 'agent app: not Owner, not staff, no HR';
  assert app.perm('orders') = 2 and app.perm('settings') = 0 and app.perm('hr') = 0 and app.scope('orders') = 'own', 'agent app: the agent role''s levels';
  assert app.field('ag_act_order') = 'on' and app.field('ag_commission') = 'breakdown', 'agent app: the agent role''s field settings';
  assert app.my_agent_id() = 'b0000000-0000-0000-0000-000000000001' and (app.agent_me()).name = 'Boss as agent', 'agent app: his own agent record';
  assert app.my_customer_ids() = '{}'::uuid[], 'agent app: no customer record';
  assert (select customers from t_seen) >= 4 and (select count(*) from app.customers) = 0, 'agent app: he sees no customer that is not linked to his agent record';
  assert (select profiles from t_seen) > 5 and (select count(*) from app.profiles) = 1, 'agent app: he sees only his own profile';

  -- check in / check out with location
  v_id := app.agent_check('in', 14.5995123, 120.9842456, 12.4);
  assert (select in_lat = 14.599512 and in_lng = 120.984246 and in_accuracy_m = 12 and out_at is null and work_date = app.today()
            and agent_id = 'b0000000-0000-0000-0000-000000000001' and profile_id = auth.uid()
          from app.agent_checkins where id = v_id), 'check-in saved with place, exactness and Manila day';
  ok := false;
  begin perform app.agent_check('in', 14.6, 120.98, 10);
  exception when sqlstate 'P0001' then ok := sqlerrm = 'You are already checked in.'; end;
  assert ok, 'a second check-in while checked in is refused';
  ok := false;
  begin perform app.agent_check('out', 95, 120.98, 10);
  exception when sqlstate 'P0001' then ok := sqlerrm like 'The location is missing.%'; end;
  assert ok, 'a place that cannot exist is refused';
  ok := false;
  begin perform app.agent_check('out', null, null, null);
  exception when sqlstate 'P0001' then ok := sqlerrm like 'The location is missing.%'; end;
  assert ok, 'check-out without a location is refused';
  assert app.agent_check('out', 14.6101, 120.99, null) = v_id, 'check-out closes the open check-in';
  assert (select out_lat = 14.6101 and out_lng = 120.99 and out_accuracy_m is null and out_at >= in_at from app.agent_checkins where id = v_id), 'check-out saved';
  ok := false;
  begin perform app.agent_check('out', 14.6, 120.98, 10);
  exception when sqlstate 'P0001' then ok := sqlerrm = 'You are not checked in today.'; end;
  assert ok, 'check-out without a check-in is refused';
  v_id2 := app.agent_check('in', 14.6, 120.98, 30);
  assert v_id2 <> v_id and (select count(*) = 2 from app.agent_checkins), 'a second check-in on the same day, after checking out, is a new line';

  -- nobody writes a line directly
  ok := false;
  begin insert into app.agent_checkins (agent_id, profile_id, work_date, in_lat, in_lng) values ('b0000000-0000-0000-0000-000000000001', auth.uid(), app.today(), 1, 1);
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'a line cannot be written straight into the table';
  update app.agent_checkins set in_lat = 1, in_lng = 1 where id = v_id;
  assert (select in_lat = 14.599512 from app.agent_checkins where id = v_id), 'a saved place cannot be changed';
  ok := false;
  begin perform * from app.agent_checkin_list(app.today(), app.today());
  exception when sqlstate 'P0001' then ok := true; end;
  assert ok, 'agent app: the list of all agents is closed, also for the boss';

  -- his own account inside the agent app (0034; 0033 refused it): language and "set a new password" save,
  -- his role and "active" do not
  update app.profiles set language = 'zh-Hans', must_change_password = false where id = auth.uid();
  assert (select language = 'zh-Hans' and not must_change_password from app.profiles where id = auth.uid()),
    'agent app: the Owner saves his own language and finishes "set a new password"';
  ok := false;
  begin update app.profiles set role_key = 'office' where id = auth.uid();
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Not allowed.'; end;
  assert ok, 'agent app: the Owner cannot change his own role there';
  ok := false;
  begin update app.profiles set active = false where id = auth.uid();
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Not allowed.'; end;
  assert ok, 'agent app: the Owner cannot switch his own account off there';
end $$;

-- ---- the Owner inside the ORDER app: he is a customer there
select set_config('sf.acting_area','portal',false);
do $$ begin
  assert app.my_area() = 'portal' and app.my_role() = 'customer' and not app.is_owner() and not app.is_staff(), 'order app: he is a customer';
  assert app.my_customer_ids() = array['c0000000-0000-0000-0000-000000000002'::uuid] and app.my_agent_id() is null, 'order app: his own customer record only';
  assert app.perm('orders') = 2 and app.perm('customers') = 0, 'order app: the customer role''s levels';
  assert (select count(*) from app.customers) = 1 and (select count(*) from app.agent_checkins) = 0, 'order app: he sees his own customer record and no check-ins';
  -- his own account inside the order app (0034): the language saves (put back to English for the blocks below)
  update app.profiles set language = 'en' where id = auth.uid();
  assert (select language = 'en' from app.profiles where id = auth.uid()), 'order app: the Owner saves his own language';
end $$;

-- ---- the setting does nothing for anyone who is not an Owner
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
select set_config('sf.acting_area','agent',false);
do $$ begin
  assert app.acting_area() is null and app.my_area() = 'internal' and app.my_role() = 'office' and app.is_staff() and app.my_agent_id() is null,
    'office with the agent setting is still office';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000006"}',false);
select set_config('sf.acting_area','portal',false);
do $$ begin
  assert app.acting_area() is null and app.my_area() = 'agent' and app.my_agent_id() = 'a0000000-0000-0000-0000-000000000001' and app.my_customer_ids() = '{}'::uuid[],
    'an agent with the order-app setting is still the same agent';
end $$;
select set_config('sf.acting_area','',false);

-- ---- a real agent checks in; he sees only his own lines
do $$
declare ok boolean;
begin
  perform app.agent_check('in', 10.3157, 123.8854, 8);
  assert (select count(*) = 1 from app.agent_checkins) and (select bool_and(agent_id = 'a0000000-0000-0000-0000-000000000001') from app.agent_checkins),
    'an agent sees only his own check-ins';
  ok := false;
  begin perform * from app.agent_checkin_list(app.today(), app.today());
  exception when sqlstate 'P0001' then ok := true; end;
  assert ok, 'an agent cannot open the list of all agents';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000007"}',false);
do $$
declare ok boolean := false;
begin
  begin perform app.agent_check('in', 10.3, 123.9, 8);
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Your agent account is not active.'; end;
  assert ok, 'an agent who is not active cannot check in';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000005"}',false);
do $$
declare ok boolean := false;
begin
  begin perform app.agent_check('in', 10.3, 123.9, 8);
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Only an agent can check in.'; end;
  assert ok, 'a customer cannot check in';
  assert (select count(*) = 0 from app.agent_checkins), 'a customer sees no check-ins';
end $$;

-- ---- who sees the locations: the boss and HR only
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000060"}',false);
do $$ begin
  assert (select count(*) = 3 from app.agent_checkin_list(app.today(), app.today())), 'HR sees every check-in of the day';
  assert (select count(*) = 2 from app.agent_checkin_list(app.today(), app.today(), 'b0000000-0000-0000-0000-000000000001') where agent_name = 'Boss as agent'), 'HR can filter by agent and sees the name';
  assert (select count(*) = 0 from app.agent_checkin_list(app.today() - 7, app.today() - 1)), 'other days are not in the list';
  assert (select count(*) >= 5 from app.agent_checkin_agents()), 'HR gets the agent names for the filter';
  assert (select count(*) = 0 from app.audit_log where table_name = 'agent_checkins'), 'HR does not see the history lines';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
do $$ begin
  assert (select count(*) = 3 from app.agent_checkin_list(app.today(), app.today())) and (select count(*) = 3 from app.agent_checkins), 'the boss (staff app) sees every check-in';
  assert (select count(*) >= 3 from app.audit_log where table_name = 'agent_checkins'), 'the boss sees the history lines';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000061"}',false);
do $$
declare ok boolean := false;
begin
  begin perform * from app.agent_checkin_list(app.today(), app.today());
  exception when sqlstate 'P0001' then ok := true; end;
  assert ok and (select count(*) = 0 from app.agent_checkins) and (select count(*) = 0 from app.audit_log where table_name = 'agent_checkins'),
    'a person given Master Control sees no location: not the list, not the table, not the history';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$
declare ok boolean := false;
begin
  begin perform * from app.agent_checkin_agents();
  exception when sqlstate 'P0001' then ok := true; end;
  assert ok and (select count(*) = 0 from app.agent_checkins), 'office sees no location';
end $$;

-- ---- an Owner who stops being an Owner loses the links
reset role;
select set_config('request.jwt.claims','',false);
update app.profiles set role_key = 'office' where id = '00000000-0000-0000-0000-000000000046';
do $$ begin
  assert (select own_customer_id is null and own_agent_id is null from app.profiles where id = '00000000-0000-0000-0000-000000000046'), 'links are removed with the Owner role';
end $$;
rollback;
do $$ begin
  assert (select count(*) = 0 from app.agent_checkins) and (select count(*) = 0 from app.profiles where own_agent_id is not null or own_customer_id is not null),
    'check-in and boss-link test rows are rolled back';
end $$;
select 'flow fixes OK' as result;

-- =====================================================================
-- 0030 Agents add and update their own customers. Rolled back at the end (lesson X-005).
-- Users: 02 office, 05 a customer login, 06 agent Juan, 07 agent Maria.
-- =====================================================================
begin;
reset role;
select set_config('request.jwt.claims','',false);
select set_config('sf.acting_area','',false);
do $$ begin assert auth.uid() is null, 'set-up must run with no logged-in test user (guard, lesson L-029)'; end $$;
update app.app_settings set value = '0' where key = 'min_order_amount';
update app.agents set status = 'active', referral_active = true, portal_locked_at = null
  where id in ('a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000002');
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);   -- the owner stocks in (office may not)
select test_support.stock_packs((select id from app.products where sku='ST-RIBEYE'), 'B30', current_date, current_date+10, 'freezer_1', 20) is not null as stocked_0030;

-- ---- Juan adds a customer: it waits as pending, is linked to him, and the office is told
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000006"}',false);
do $$
declare v uuid; ok boolean; r jsonb; msg text; bad jsonb;
begin
  -- each missing detail is refused with its own message (the "nothing entered" case, lesson L-002)
  for bad, msg in values
    ('{"contact_person":"Ana","phone":"0917","address":"Pasig"}'::jsonb, 'Enter the business name.'),
    ('{"name":"  ","contact_person":"Ana","phone":"0917","address":"Pasig"}'::jsonb, 'Enter the business name.'),
    ('{"name":"TEST Agent Cafe","phone":"0917","address":"Pasig"}'::jsonb, 'Enter the contact person.'),
    ('{"name":"TEST Agent Cafe","contact_person":"Ana","address":"Pasig"}'::jsonb, 'Enter the phone number.'),
    ('{"name":"TEST Agent Cafe","contact_person":"Ana","phone":"0917"}'::jsonb, 'Enter the delivery address.'),
    ('{"name":"TEST Agent Cafe","contact_person":"Ana","phone":"0917","address":"Pasig","email":"ana@"}'::jsonb, 'The email address is not complete.'),
    ('{"name":"TEST Agent Cafe","contact_person":"Ana","phone":"0917","address":"Pasig","business_type":"employee"}'::jsonb, 'Choose the business type.')
  loop
    ok := false;
    begin perform app.agent_add_customer(bad);
    exception when sqlstate 'P0001' then ok := sqlerrm = msg; msg := sqlerrm; end;
    assert ok, 'a customer with a missing detail must be refused: ' || bad::text || ' -> ' || msg;
  end loop;
  assert jsonb_array_length(app.agent_customers_list()) = 0, 'nothing is saved by a refused add';

  v := app.agent_add_customer('{"name":" TEST Agent Cafe ","contact_person":"Ana","phone":"0917 000 0001","email":"Ana@Example.com","address":"1 Test St, Pasig","business_type":"cafe","payment_terms":"credit_30","status":"approved"}');
  r := app.agent_customers_list();
  assert jsonb_array_length(r) = 1 and r -> 0 ->> 'name' = 'TEST Agent Cafe' and r -> 0 ->> 'status' = 'pending', 'the agent sees his new customer as pending: ' || r::text;
  ok := false;
  begin perform app.agent_add_customer('{"name":"test agent CAFE","contact_person":"Ana","phone":"0917","address":"Pasig"}');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'You already have a customer with this name.'; end;
  assert ok, 'the same business name twice (also a double tap) is refused';
  -- no order before the office approves
  r := app.place_order(jsonb_build_object('customer_id', v, 'delivery_method','pickup', 'delivery_date', app.earliest_delivery_date()::text, 'payment_method','cod',
    'items', jsonb_build_array(jsonb_build_object('product_id',(select id from app.products where sku='ST-RIBEYE'),'qty',1))));
  assert not (r ->> 'ok')::boolean and r -> 'errors' @> '[{"code":"customer_not_approved"}]', 'no order for a customer who is not approved yet: ' || r::text;
  perform set_config('sf.test_customer', v::text, false);
end $$;
reset role;
do $$
declare v uuid := current_setting('sf.test_customer')::uuid; c app.customers;
begin
  select * into c from app.customers where id = v;
  assert c.status = 'pending' and c.payment_terms = 'cod' and c.agent_id = 'a0000000-0000-0000-0000-000000000001' and c.referral_code_used = 'AG-JUAN'
    and c.business_type = 'cafe' and c.email = 'ana@example.com' and c.created_by = '00000000-0000-0000-0000-000000000006' and c.approved_at is null,
    'saved as pending with cash-on-delivery terms, whatever the agent sent: ' || to_jsonb(c)::text;
  assert (select count(*) = 1 from app.customer_addresses where customer_id = v and is_default and label = 'Main' and address = '1 Test St, Pasig'), 'main delivery address saved';
  assert (select count(*) = 1 from app.agent_customers where customer_id = v and agent_id = 'a0000000-0000-0000-0000-000000000001' and source = 'referral' and end_date is null), 'linked to the agent';
  assert (select count(*) = 1 from app.notifications where user_id = '00000000-0000-0000-0000-000000000002' and kind = 'new_customer'
          and title = 'New customer added by agent Juan: TEST Agent Cafe' and link = '/customers/' || v), 'the office is told';
  assert (select count(*) = 0 from app.customer_users where customer_id = v), 'no customer login is made';
end $$;

-- ---- who may not add or change
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000007"}',false);   -- another agent
do $$
declare v uuid := current_setting('sf.test_customer')::uuid; ok boolean := false;
begin
  assert app.agent_customer_get(v) is null, 'another agent cannot open the customer';
  begin perform app.agent_update_customer(v, '{"name":"Taken"}');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'This is not one of your customers.'; end;
  assert ok, 'another agent cannot change the customer';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000005"}',false);   -- a customer login
do $$
declare ok boolean := false;
begin
  begin perform app.agent_add_customer('{"name":"X","contact_person":"Y","phone":"1","address":"Z"}');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Only an agent can add a customer.'; end;
  assert ok, 'a customer login cannot add a customer';
  assert (select bool_and(x -> 'stock_qty' = 'null'::jsonb) from jsonb_array_elements(app.portal_catalog('c0000000-0000-0000-0000-000000000001')) x),
    'a customer still sees only the stock badge, never the quantity';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);   -- office (uses the staff app)
do $$
declare ok boolean := false;
begin
  begin perform app.agent_add_customer('{"name":"X","contact_person":"Y","phone":"1","address":"Z"}');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Only an agent can add a customer.'; end;
  assert ok, 'staff cannot use the agent function';
end $$;
reset role;
select set_config('request.jwt.claims','',false);
insert into app.user_permission_overrides (user_id, field, value) values ('00000000-0000-0000-0000-000000000007','ag_act_refer','off');
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000007"}',false);   -- "Refer/create new customers" switched off
do $$
declare ok boolean := false;
begin
  begin perform app.agent_add_customer('{"name":"X","contact_person":"Y","phone":"1","address":"Z"}');
  exception when sqlstate 'P0001' then ok := sqlerrm like 'Your agent account cannot add customers.%'; end;
  assert ok, 'an agent whose switch is off cannot add a customer';
end $$;

-- ---- Juan changes contact details: only what Master Control lets him see (agent default: contact person and phone, no address)
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000006"}',false);
do $$
declare v uuid := current_setting('sf.test_customer')::uuid; r jsonb; ok boolean := false;
begin
  r := app.agent_customer_get(v);
  assert r ->> 'level' = 'contact' and r ->> 'phone' = '0917 000 0001' and r ->> 'email' = 'ana@example.com' and r -> 'address' = 'null'::jsonb and (r ->> 'can_edit')::boolean,
    'the edit screen gets contact details but not the address: ' || r::text;
  perform app.agent_update_customer(v, '{"name":"TEST Agent Cafe","contact_person":"Ana Cruz","phone":"0917 000 0002","email":"","address":"SHOULD NOT BE SAVED","payment_terms":"credit_30","status":"approved","price_tier_id":"x"}');
  begin perform app.agent_update_customer(v, '{"name":""}');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Enter the business name.'; end;
  assert ok, 'an empty name is refused';
  ok := false;
  begin perform app.agent_update_customer(v, '{"phone":" "}');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Enter the phone number.'; end;
  assert ok, 'an empty phone is refused';
end $$;
reset role;
do $$
declare v uuid := current_setting('sf.test_customer')::uuid; c app.customers;
begin
  select * into c from app.customers where id = v;
  assert c.contact_person = 'Ana Cruz' and c.phone = '0917 000 0002' and c.email is null and c.address = '1 Test St, Pasig'
    and c.status = 'pending' and c.payment_terms = 'cod' and c.price_tier_id is null,
    'contact details changed; address, terms, price list and status untouched: ' || to_jsonb(c)::text;
  assert (select count(*) = 1 from app.notifications where user_id = '00000000-0000-0000-0000-000000000002' and kind = 'customer_changed'), 'the office is told once (the refused tries tell nobody)';
  update app.customers set lat = 14.5, lng = 121.0 where id = v;
  update app.customer_addresses set lat = 14.5, lng = 121.0 where customer_id = v;
end $$;
select set_config('request.jwt.claims','',false);
insert into app.user_permission_overrides (user_id, field, value) values ('00000000-0000-0000-0000-000000000006','ag_customer','address');
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000006"}',false);
do $$
declare v uuid := current_setting('sf.test_customer')::uuid; r jsonb;
begin
  assert app.agent_customer_get(v) ->> 'address' = '1 Test St, Pasig', 'with the "+ address" level the agent sees the address';
  perform app.agent_update_customer(v, '{"address":"2 New Rd, Taguig"}');
  perform app.agent_update_customer(v, '{"address":"2 New Rd, Taguig"}');   -- the same again: no change, nobody told
end $$;
reset role;
do $$
declare v uuid := current_setting('sf.test_customer')::uuid;
begin
  assert (select address = '2 New Rd, Taguig' and lat is null and lng is null and contact_person = 'Ana Cruz' from app.customers where id = v), 'new address saved, old map pin removed, other details kept';
  assert (select address = '2 New Rd, Taguig' and lat is null from app.customer_addresses where customer_id = v and is_default), 'the main delivery address follows';
  assert (select count(*) = 2 from app.notifications where user_id = '00000000-0000-0000-0000-000000000002' and kind = 'customer_changed'), 'an unchanged save tells nobody';
end $$;

-- ---- the office approves: the agent is told and can order; the link is not doubled
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
select app.approve_customer(current_setting('sf.test_customer')::uuid, 'cod', null, true);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000006"}',false);
do $$
declare v uuid := current_setting('sf.test_customer')::uuid; r jsonb;
begin
  assert app.agent_customers_list() -> 0 ->> 'status' = 'approved', 'the agent sees the customer as approved';
  r := (select x from jsonb_array_elements(app.portal_catalog(v)) x where x ->> 'sku' = 'ST-RIBEYE');
  assert (r ->> 'stock_qty')::numeric = app.product_stock((r ->> 'id')::uuid) - app.product_reserved((r ->> 'id')::uuid)
    and (r ->> 'stock_qty')::numeric >= 0 and r ->> 'regular_price' is not null,
    'the agent''s ordering page gets the exact available stock and the regular price: ' || r::text;
  r := app.place_order(jsonb_build_object('customer_id', v, 'delivery_method','pickup', 'delivery_date', app.earliest_delivery_date()::text, 'payment_method','cod',
    'items', jsonb_build_array(jsonb_build_object('product_id',(select id from app.products where sku='ST-RIBEYE'),'qty',1))));
  assert (r ->> 'ok')::boolean, 'after approval the agent can order for his customer: ' || (r - 'quote')::text;
  perform app.agent_update_customer(v, '{"phone":"0917 000 0003"}');   -- an approved customer's contact details can still be changed
end $$;
reset role;
do $$
declare v uuid := current_setting('sf.test_customer')::uuid;
begin
  assert (select count(*) = 1 from app.agent_customers where customer_id = v and deleted_at is null), 'approval does not link the agent a second time';
  assert (select count(*) = 1 from app.orders where customer_id = v and source = 'agent' and agent_id = 'a0000000-0000-0000-0000-000000000001'
          and placed_by = '00000000-0000-0000-0000-000000000006'), 'the order is saved as placed by the agent';
  assert (select count(*) = 1 from app.notifications where user_id = '00000000-0000-0000-0000-000000000006' and kind = 'referral_approved'
          and title like 'TEST Agent Cafe was approved%'), 'the agent is told about the approval';
  assert (select phone = '0917 000 0003' and status = 'approved' from app.customers where id = v), 'approved customer: phone changed, still approved';
end $$;

-- ---- not approved: the agent is told and can no longer change it; an agent who is not active changes nothing
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000006"}',false);
select set_config('sf.test_customer2', app.agent_add_customer('{"name":"TEST Agent Resto","contact_person":"Ben","phone":"0918","address":"Makati"}')::text, false) is not null as added_second;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
select app.approve_customer(current_setting('sf.test_customer2')::uuid, 'cod', null, false);
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000006"}',false);
do $$
declare v2 uuid := current_setting('sf.test_customer2')::uuid; ok boolean := false;
begin
  assert not (app.agent_customer_get(v2) ->> 'can_edit')::boolean, 'a customer who was not approved cannot be edited';
  begin perform app.agent_update_customer(v2, '{"phone":"1"}');
  exception when sqlstate 'P0001' then ok := sqlerrm like 'This customer cannot be changed here.%'; end;
  assert ok, 'a customer who was not approved cannot be changed by the agent';
  perform app.agent_add_customer('{"name":"TEST Agent Resto","contact_person":"Ben","phone":"0918","address":"Makati"}');   -- he may send it again after a "no"
end $$;
reset role;
do $$ begin
  assert (select count(*) = 1 from app.notifications where user_id = '00000000-0000-0000-0000-000000000006' and kind = 'customer_rejected'), 'the agent is told about the "no"';
end $$;
select set_config('request.jwt.claims','',false);
-- not active, but his pages still open: resigned, on his last working day (an Inactive agent is stopped: 0037 block)
update app.agents set status = 'resigned', last_working_day = app.today() where id = 'a0000000-0000-0000-0000-000000000001';
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000006"}',false);
do $$
declare v uuid := current_setting('sf.test_customer')::uuid; ok boolean := false;
begin
  begin perform app.agent_update_customer(v, '{"phone":"9"}');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Your agent account is not active.'; end;
  assert ok, 'an agent who is not active cannot change a customer';
  ok := false;
  begin perform app.agent_add_customer('{"name":"X","contact_person":"Y","phone":"1","address":"Z"}');
  exception when sqlstate 'P0001' then ok := sqlerrm like 'Your agent account cannot add customers.%'; end;
  assert ok, 'an agent who is not active cannot add a customer';
end $$;
reset role;
select set_config('request.jwt.claims','',false);
-- 0031: every notification made by the tests above carries its text key (titles in each person's language)
do $$ begin
  assert (select count(*) > 0 from app.notifications), 'the tests above made notifications';
  assert (select count(*) = 0 from app.notifications where not data ? 'tk'),
    'notification without a text key: ' || (select string_agg(distinct kind, ', ') from app.notifications where not data ? 'tk');
end $$;
rollback;
do $$ begin
  assert (select count(*) = 0 from app.customers where name like 'TEST Agent %'), 'agent-customer test rows are rolled back';
end $$;
select 'agent customers OK' as result;

-- =====================================================================
-- 0035 Discussed prices: the agent sends them, the boss approves, changes or rejects each one.
-- Rolled back at the end (lesson X-005). Users: 01 owner, 02 office, 06 agent Juan, 07 agent Maria.
-- =====================================================================
begin;
reset role;
select set_config('request.jwt.claims','',false);
select set_config('sf.acting_area','',false);
do $$ begin assert auth.uid() is null, 'set-up must run with no logged-in test user (guard, lesson L-029)'; end $$;
update app.agents set status = 'active', referral_active = true, portal_locked_at = null
  where id in ('a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000002');
update app.products set default_price = 500 where sku = 'ST-RIBEYE';
update app.products set default_price = 400 where sku = 'ST-STRIP';
update app.products set default_price = 300 where sku = 'ST-CHUCK';
update app.products set default_price = 200 where sku = 'SA-BBQ';
set role authenticated;

-- ---- Juan adds a customer and sends the prices he discussed
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000006"}',false);
do $$
declare
  v uuid; n int; ok boolean; r jsonb; msg text; bad text;
  rib uuid := (select id from app.products where sku = 'ST-RIBEYE');
  strip uuid := (select id from app.products where sku = 'ST-STRIP');
  chuck uuid := (select id from app.products where sku = 'ST-CHUCK');
  bbq uuid := (select id from app.products where sku = 'SA-BBQ');
begin
  v := app.agent_add_customer('{"name":"TEST Price Cafe","contact_person":"Ana","phone":"0917 000 0035","address":"35 Test St, Pasig"}');
  perform set_config('sf.test_customer', v::text, false);
  -- a price that is not a price is refused, and nothing is saved by a refused send
  foreach bad in array array['abc', '-5', '0', '0.00', '12345678', '1e3'] loop
    ok := false;
    begin perform app.agent_propose_prices(v, jsonb_build_array(jsonb_build_object('product_id', strip, 'price', '380'), jsonb_build_object('product_id', rib, 'price', bad)));
    exception when sqlstate 'P0001' then ok := sqlerrm = 'Enter a valid price.'; msg := sqlerrm; end;
    assert ok, 'a wrong price must be refused: ' || bad || ' -> ' || coalesce(msg, 'saved');
  end loop;
  assert jsonb_array_length(app.agent_price_requests(v)) = 0, 'nothing is saved by a refused send';
  -- three prices; the regular price (what the customer already pays) and an empty box need no approval
  n := app.agent_propose_prices(v, jsonb_build_array(
    jsonb_build_object('product_id', rib, 'price', '450'), jsonb_build_object('product_id', strip, 'price', ' 380.50 '),
    jsonb_build_object('product_id', chuck, 'price', '250'), jsonb_build_object('product_id', bbq, 'price', '200.00'),
    jsonb_build_object('product_id', (select id from app.products where sku = 'SA-MUSH'), 'price', '')));
  assert n = 3, 'three discussed prices wait: ' || n;
  r := app.agent_price_requests(v);
  assert jsonb_array_length(r) = 3 and (select count(*) = 3 from jsonb_array_elements(r) x where x ->> 'status' = 'pending'), 'the agent sees his three waiting prices: ' || r::text;
  assert app.agent_price_waiting() = jsonb_build_object(v::text, 3), 'his customer list counts three waiting prices: ' || app.agent_price_waiting()::text;
  -- sending the same list again changes nothing (double tap); a changed price replaces the waiting one
  n := app.agent_propose_prices(v, jsonb_build_array(jsonb_build_object('product_id', rib, 'price', '450'), jsonb_build_object('product_id', strip, 'price', '380.5')));
  assert n = 0, 'the same prices again: nothing new waits: ' || n;
  n := app.agent_propose_prices(v, jsonb_build_array(jsonb_build_object('product_id', rib, 'price', '455')));
  assert n = 1, 'a changed price replaces the waiting one: ' || n;
  -- an emptied box takes the waiting price back
  n := app.agent_propose_prices(v, jsonb_build_array(jsonb_build_object('product_id', chuck, 'price', null)));
  assert n = 0 and jsonb_array_length(app.agent_price_requests(v)) = 2, 'an emptied box takes the waiting price back';
  n := app.agent_propose_prices(v, jsonb_build_array(jsonb_build_object('product_id', chuck, 'price', '250')));
  assert n = 1, 'and it can be sent again';
  -- nothing changed for orders yet
  assert (select unit_price from app.price_for(v, rib)) = 500, 'a waiting price changes nothing';
  -- he cannot decide his own prices
  ok := false;
  begin perform app.decide_price_requests(v, '[]');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Only the boss can approve discussed prices.'; end;
  assert ok, 'an agent cannot approve discussed prices';
end $$;

-- ---- Maria cannot send prices for, or read the prices of, Juan's customer
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000007"}',false);
do $$
declare v uuid := current_setting('sf.test_customer')::uuid; ok boolean := false;
begin
  begin perform app.agent_propose_prices(v, jsonb_build_array(jsonb_build_object('product_id', (select id from app.products where sku = 'ST-RIBEYE'), 'price', '1')));
  exception when sqlstate 'P0001' then ok := sqlerrm = 'This is not one of your customers.'; end;
  assert ok, 'another agent cannot send prices for this customer';
  assert app.agent_price_requests(v) = '[]'::jsonb, 'another agent reads nothing';
  assert app.agent_price_waiting() = '{}'::jsonb, 'and counts nothing';
  assert (select count(*) = 0 from app.customer_price_requests), 'an agent cannot read the table itself';
end $$;

-- ---- the office sees the waiting prices but cannot decide them, and cannot approve or reject this customer
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$
declare v uuid := current_setting('sf.test_customer')::uuid; ok boolean; q uuid;
begin
  assert (select count(*) = 3 from app.customer_price_requests where customer_id = v and status = 'pending'), 'the office sees three waiting prices';
  select id into q from app.customer_price_requests where customer_id = v and status = 'pending' limit 1;
  ok := false;
  begin perform app.decide_price_requests(v, jsonb_build_array(jsonb_build_object('id', q, 'action', 'approve')));
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Only the boss can approve discussed prices.'; end;
  assert ok, 'the office cannot approve a discussed price';
  ok := false;
  begin update app.customer_price_requests set status = 'approved', approved_price = 1, decided_at = now() where id = q;
    ok := not found;
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'the office cannot change a line directly';
  ok := false;
  begin insert into app.customer_price_requests (customer_id, product_id, agent_id, price)
    select v, id, 'a0000000-0000-0000-0000-000000000001', 1 from app.products where sku = 'SA-MUSH';
  exception when insufficient_privilege then ok := true; end;
  assert ok, 'the office cannot add a line directly';
  ok := false;
  begin perform app.approve_customer(v, 'cod', null, true);
  exception when sqlstate 'P0001' then ok := sqlerrm = 'This customer has discussed prices. Only the boss can approve or reject it.'; end;
  assert ok, 'the office cannot approve a customer with discussed prices';
  ok := false;
  begin perform app.approve_customer(v, 'cod', null, false);
  exception when sqlstate 'P0001' then ok := sqlerrm = 'This customer has discussed prices. Only the boss can approve or reject it.'; end;
  assert ok, 'the office cannot reject a customer with discussed prices';
end $$;
reset role;
do $$
declare v uuid := current_setting('sf.test_customer')::uuid; owners int;
begin
  select count(*) into owners from app.profiles where role_key = 'owner' and active and deleted_at is null;
  -- 3 sends made something new wait (3 prices, 1 changed, 1 sent again); each tells every Owner, nobody else
  assert (select count(*) from app.notifications where kind = 'price_request' and data ->> 'customer_id' = v::text) = 3 * owners,
    'each send tells every Owner: ' || (select count(*) from app.notifications where kind = 'price_request');
  assert (select count(*) = 0 from app.notifications n join app.profiles p on p.id = n.user_id where n.kind = 'price_request' and p.role_key <> 'owner'),
    'only Owners are told about discussed prices';
  assert (select count(*) = 1 from app.notifications where kind = 'price_request' and data -> 'v' ->> 'count' = '3'
          and user_id = '00000000-0000-0000-0000-000000000001' and link = '/customers/' || v), 'the first send names 3 prices';
  assert (select status = 'pending' from app.customers where id = v), 'the customer still waits';
end $$;
set role authenticated;

-- ---- the boss: approves one, changes one, rejects one; then approves the customer
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
do $$
declare
  v uuid := current_setting('sf.test_customer')::uuid; ok boolean; n int;
  rib uuid := (select id from app.products where sku = 'ST-RIBEYE');
  strip uuid := (select id from app.products where sku = 'ST-STRIP');
  chuck uuid := (select id from app.products where sku = 'ST-CHUCK');
  q_rib uuid; q_strip uuid; q_chuck uuid;
begin
  select id into q_rib from app.customer_price_requests where customer_id = v and product_id = rib and status = 'pending';
  select id into q_strip from app.customer_price_requests where customer_id = v and product_id = strip and status = 'pending';
  select id into q_chuck from app.customer_price_requests where customer_id = v and product_id = chuck and status = 'pending';
  ok := false;
  begin perform app.approve_customer(v, 'cod', null, true);
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Decide each discussed price first.'; end;
  assert ok, 'the boss decides each price before he approves the customer';
  ok := false;
  begin perform app.decide_price_requests(v, jsonb_build_array(jsonb_build_object('id', q_rib, 'action', 'approve', 'price', '0')));
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Enter a valid price.'; end;
  assert ok, 'the boss cannot approve at a price of 0';
  n := app.decide_price_requests(v, jsonb_build_array(
    jsonb_build_object('id', q_rib, 'action', 'approve'),
    jsonb_build_object('id', q_strip, 'action', 'approve', 'price', '390'),
    jsonb_build_object('id', q_chuck, 'action', 'reject')));
  assert n = 3, 'three decided: ' || n;
  assert app.decide_price_requests(v, jsonb_build_array(jsonb_build_object('id', q_rib, 'action', 'reject'))) = 0, 'a decided price is not decided again (double tap)';
  assert (select unit_price = 455 and source = 'special' from app.price_for(v, rib)), 'approved: the agent''s price is the customer''s price';
  assert (select unit_price = 390 from app.price_for(v, strip)), 'changed: the boss''s price is the customer''s price';
  assert (select unit_price = 300 from app.price_for(v, chuck)), 'rejected: the regular price stays';
  assert (select count(*) = 2 from app.customer_prices where customer_id = v and deleted_at is null), 'two special prices saved';
  assert (select status = 'approved' and approved_price = 390 and price = 380.50 and decided_by = auth.uid() from app.customer_price_requests where id = q_strip),
    'the line keeps both the agent''s price and the approved price';
  perform app.approve_customer(v, 'cod', null, true);
  assert (select status = 'approved' from app.customers where id = v), 'the customer is approved once every price is decided';
end $$;

-- ---- Juan is told once, sees each result, and orders at the approved price; later he asks for a new price
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000006"}',false);
do $$
declare
  v uuid := current_setting('sf.test_customer')::uuid; r jsonb; n int;
  rib uuid := (select id from app.products where sku = 'ST-RIBEYE');
  chuck uuid := (select id from app.products where sku = 'ST-CHUCK');
begin
  r := app.agent_price_requests(v);
  assert (select count(*) = 1 from jsonb_array_elements(r) x where x ->> 'product_id' = rib::text and x ->> 'status' = 'approved' and (x ->> 'approved_price')::numeric = 455)
     and (select count(*) = 1 from jsonb_array_elements(r) x where x ->> 'product_id' = chuck::text and x ->> 'status' = 'rejected'), 'the agent sees each result: ' || r::text;
  assert (select (x ->> 'price')::numeric = 455 from jsonb_array_elements(app.portal_catalog(v)) x where x ->> 'id' = rib::text), 'the agent''s ordering page shows the approved price';
  -- an approved customer: a new discussed price waits, the old price stays until the boss approves
  n := app.agent_propose_prices(v, jsonb_build_array(jsonb_build_object('product_id', rib, 'price', '440'), jsonb_build_object('product_id', chuck, 'price', '300')));
  assert n = 1, 'one new price waits (the other is what the customer pays now): ' || n;
  assert (select unit_price = 455 from app.price_for(v, rib)), 'the old price stays until the boss approves';
  r := app.agent_price_requests(v);
  assert (select count(*) = 1 from jsonb_array_elements(r) x where x ->> 'product_id' = rib::text and x ->> 'status' = 'pending' and (x ->> 'price')::numeric = 440), 'the waiting price is shown before the old result';
end $$;
reset role;
do $$
declare v uuid := current_setting('sf.test_customer')::uuid;
begin
  assert (select count(*) = 1 from app.notifications where kind = 'price_request_decided' and user_id = '00000000-0000-0000-0000-000000000006'
          and data -> 'v' ->> 'approved' = '2' and data -> 'v' ->> 'rejected' = '1' and link = '/customers/' || v || '/prices'), 'the agent is told once: 2 approved, 1 not approved';
  assert (select count(*) > 0 from app.audit_log where table_name = 'customer_price_requests'), 'every step is in the change history';
end $$;
set role authenticated;

-- ---- the boss rejects a new customer: its waiting prices are closed with it
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000006"}',false);
do $$
declare v uuid;
begin
  v := app.agent_add_customer('{"name":"TEST Price Diner","contact_person":"Ben","phone":"0917 000 0036","address":"36 Test St, Pasig"}');
  perform app.agent_propose_prices(v, jsonb_build_array(jsonb_build_object('product_id', (select id from app.products where sku = 'ST-RIBEYE'), 'price', '470')));
  perform set_config('sf.test_customer2', v::text, false);
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
do $$
declare v uuid := current_setting('sf.test_customer2')::uuid;
begin
  perform app.approve_customer(v, 'cod', null, false);
  assert (select status = 'rejected' from app.customers where id = v), 'the boss rejects the customer';
  assert (select count(*) = 1 from app.customer_price_requests where customer_id = v and status = 'rejected' and decided_at is not null), 'its waiting price is closed';
  assert (select count(*) = 0 from app.customer_prices where customer_id = v), 'no special price is saved';
end $$;

-- ---- an agent who may not see prices cannot send any
reset role;
select set_config('request.jwt.claims','',false);
update app.field_visibility set value = 'hidden' where role_key = 'agent' and field = 'ag_prices' and deleted_at is null;
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000006"}',false);
do $$
declare v uuid := current_setting('sf.test_customer')::uuid; ok boolean := false;
begin
  begin perform app.agent_propose_prices(v, '[]');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Not allowed.'; end;
  assert ok, 'an agent with hidden prices cannot send discussed prices';
  assert app.agent_price_requests(v) = '[]'::jsonb, 'and reads none';
end $$;
reset role;
select set_config('request.jwt.claims','',false);
do $$ begin
  assert (select count(*) = 0 from app.notifications where not data ? 'tk'), 'notification without a text key';
end $$;
rollback;
do $$ begin
  assert (select count(*) = 0 from app.customers where name like 'TEST Price %'), 'discussed-price test rows are rolled back';
end $$;
select 'discussed prices OK' as result;

-- =====================================================================
-- 0036 Resigned agents: the agent app is closed as soon as the last working day is over (no read-only period).
-- Rolled back at the end (lesson X-005). Users: 01 owner, 06 agent Juan, 07 agent Maria.
-- =====================================================================
begin;
reset role;
select set_config('request.jwt.claims','',false);
select set_config('sf.acting_area','',false);
do $$ begin assert auth.uid() is null, 'set-up must run with no logged-in test user (guard, lesson L-029)'; end $$;
update app.agents set status = 'active', referral_active = true, portal_locked_at = null, last_working_day = null
  where id in ('a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000002');
-- the boss marks Juan resigned; his last working day is today
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
select app.resign_agent('a0000000-0000-0000-0000-000000000001', app.today()) is not null as resigned;
-- Juan on his last working day: the agent app still opens
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000006"}',false);
do $$ begin
  assert (app.agent_me()).id = 'a0000000-0000-0000-0000-000000000001' and (app.agent_me()).portal_locked_at is null,
    'on his last working day the agent app still opens';
  assert app.my_agent_id() = 'a0000000-0000-0000-0000-000000000001', 'on his last working day he still reads his own rows';
  assert (select count(*) = 1 from app.agents), 'on his last working day he reads his own agent record';
end $$;
reset role;
select set_config('request.jwt.claims','',false);
-- the next day
update app.agents set last_working_day = app.today() - 1 where id = 'a0000000-0000-0000-0000-000000000001';
do $$ begin
  assert (select portal_locked_at is null from app.agents where id = 'a0000000-0000-0000-0000-000000000001'),
    'the nightly job has not run yet: nothing is written in his record';
end $$;
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000006"}',false);
do $$
declare ok boolean := false;
begin
  assert (app.agent_me()).portal_locked_at is not null, 'the day after his last working day the agent app is closed, without waiting for the nightly job';
  assert app.my_agent_id() is null, 'a stopped agent has no agent id for the read rules';
  assert (select count(*) = 0 from app.agents), 'a stopped agent reads no agent record';
  assert (select count(*) = 0 from app.commissions), 'a stopped agent reads no commission';
  assert (select count(*) = 0 from app.orders), 'a stopped agent reads no order';
  begin perform app.agent_add_customer('{"name":"X","contact_person":"Y","phone":"1","address":"Z"}');
  exception when sqlstate 'P0001' then ok := true; end;
  assert ok, 'a stopped agent cannot add a customer';
  ok := false;
  begin perform app.agent_price_waiting();
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Not an agent.'; end;
  assert ok, 'a stopped agent cannot read discussed prices';
end $$;
reset role;
select set_config('request.jwt.claims','',false);
-- the nightly job writes the lock into the record that night (before 0036: 60 days later)
do $$
declare n int;
begin
  n := app.job_lock_agents();
  assert n = (select count(*) from app.agents where status = 'resigned' and portal_locked_at >= now()),
    'the nightly job reports the agents it locked';
  assert (select portal_locked_at is not null and not referral_active from app.agents where id = 'a0000000-0000-0000-0000-000000000001'),
    'the nightly job writes the lock the night after the last working day';
  assert (select portal_locked_at is null from app.agents where id = 'a0000000-0000-0000-0000-000000000002'),
    'the nightly job leaves an active agent alone';
  assert app.job_lock_agents() = 0, 'a second run locks nobody again';
end $$;
rollback;
do $$ begin
  assert (select count(*) = 0 from app.agents where id = 'a0000000-0000-0000-0000-000000000001' and status = 'resigned'), 'resigned-agent test rows are rolled back';
end $$;
select 'resigned agent stopped OK' as result;

-- =====================================================================
-- 0037 Inactive agents: the agent app is closed at once, and opens again when the boss sets the agent back to Active.
-- Rolled back at the end (lesson X-005). User: 07 agent Maria.
-- =====================================================================
begin;
reset role;
select set_config('request.jwt.claims','',false);
select set_config('sf.acting_area','',false);
do $$ begin assert auth.uid() is null, 'set-up must run with no logged-in test user (guard, lesson L-029)'; end $$;
update app.agents set status = 'active', referral_active = true, portal_locked_at = null, last_working_day = null
  where id = 'a0000000-0000-0000-0000-000000000002';
-- every read the agent pages make (the same list is asked three times: Active, Inactive, Active again)
select set_config('sf.agent_reads', 'app.agent_home()|app.agent_customers_list()|app.agent_orders()|app.agent_commissions()|app.agent_payouts()|app.agent_price_waiting()|app.portal_catalog(null)', false) is not null as reads_set;
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000007"}',false);
do $$
declare s text; n int := 0; reads text[] := string_to_array(current_setting('sf.agent_reads'), '|');
begin
  assert (app.agent_me()).portal_locked_at is null and app.my_agent_id() = 'a0000000-0000-0000-0000-000000000002', 'an active agent is not stopped';
  foreach s in array reads loop
    begin execute 'select ' || s; n := n + 1; exception when sqlstate 'P0001' then raise notice 'refused: % (%)', s, sqlerrm; end;
  end loop;
  assert n = array_length(reads, 1), format('an active agent opens every read of the agent pages (%s of %s)', n, array_length(reads, 1));
  assert (select count(*) = 1 from app.agents), 'an active agent reads her own agent record';
end $$;
-- the boss sets her to Inactive
reset role;
select set_config('request.jwt.claims','',false);
update app.agents set status = 'inactive' where id = 'a0000000-0000-0000-0000-000000000002';
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000007"}',false);
do $$
declare s text; n int := 0; reads text[] := string_to_array(current_setting('sf.agent_reads'), '|'); ok boolean := false;
begin
  assert (app.agent_me()).id = 'a0000000-0000-0000-0000-000000000002' and (app.agent_me()).portal_locked_at is not null,
    'an agent set to Inactive is stopped at once (the agent app shows the closed page)';
  assert app.my_agent_id() is null, 'an Inactive agent has no agent id for the read rules';
  foreach s in array reads loop
    begin execute 'select ' || s; n := n + 1; raise notice 'still open: %', s; exception when sqlstate 'P0001' then null; end;
  end loop;
  assert n = 0, format('an Inactive agent opens no read of the agent pages (%s still open)', n);
  assert app.agent_leaderboard() = '[]'::jsonb, 'an Inactive agent gets no ranking';
  assert (select count(*) = 0 from app.agents), 'an Inactive agent reads no agent record';
  assert (select count(*) = 0 from app.commissions), 'an Inactive agent reads no commission';
  assert (select count(*) = 0 from app.orders), 'an Inactive agent reads no order';
  assert (select count(*) = 0 from app.customers), 'an Inactive agent reads no customer';
  begin perform app.agent_check('in', 10.3, 123.9, 8);
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Only an agent can check in.'; end;
  assert ok, 'an Inactive agent cannot check in';
  ok := false;
  begin perform app.agent_add_customer('{"name":"X","contact_person":"Y","phone":"1","address":"Z"}');
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Only an agent can add a customer.'; end;
  assert ok, 'an Inactive agent cannot add a customer';
end $$;
reset role;
select set_config('request.jwt.claims','',false);
-- the nightly job writes nothing into an Inactive agent's record, so Active opens the agent app again at once
do $$ begin
  perform app.job_lock_agents();
  assert (select portal_locked_at is null and referral_active from app.agents where id = 'a0000000-0000-0000-0000-000000000002'),
    'the nightly job leaves an Inactive agent''s record alone';
end $$;
update app.agents set status = 'active' where id = 'a0000000-0000-0000-0000-000000000002';
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000007"}',false);
do $$
declare s text; n int := 0; reads text[] := string_to_array(current_setting('sf.agent_reads'), '|');
begin
  assert (app.agent_me()).portal_locked_at is null and app.my_agent_id() = 'a0000000-0000-0000-0000-000000000002',
    'set back to Active: the agent app opens again at once';
  foreach s in array reads loop
    begin execute 'select ' || s; n := n + 1; exception when sqlstate 'P0001' then raise notice 'refused: % (%)', s, sqlerrm; end;
  end loop;
  assert n = array_length(reads, 1), format('set back to Active: every read opens again (%s of %s)', n, array_length(reads, 1));
end $$;
reset role;
select set_config('request.jwt.claims','',false);
rollback;
-- guard: every function that asks "who is this agent?" (app.agent_me()) refuses a stopped agent itself
do $$ declare r record; begin
  for r in select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'app' and p.prosrc like '%agent_me()%' and p.proname <> 'agent_me'
             and p.prosrc not like '%a.portal_locked_at is not null%' loop
    raise exception '% asks app.agent_me() but does not refuse a stopped agent (add: or a.portal_locked_at is not null)', r.proname;
  end loop;
end $$;
select 'inactive agent stopped OK' as result;

-- =====================================================================
-- 0038 A person given Master Control cannot change their own access (0.9.9).
--   Users: 01 Owner, 71 Office + Master Control, 72 Warehouse + Master Control.
--   All 5 access tables are tried as a person who is not the Owner (lesson L-028).
-- =====================================================================
begin;
reset role;
select set_config('request.jwt.claims','',false);
select set_config('sf.acting_area','',false);
do $$ begin assert auth.uid() is null, 'set-up must run with no logged-in test user (guard, lesson L-029)'; end $$;
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000071','master71@sunnyfoods.com.ph'),
  ('00000000-0000-0000-0000-000000000072','master72@sunnyfoods.com.ph');
insert into app.profiles (id, full_name, email, role_key) values ('00000000-0000-0000-0000-000000000071','Master Office','master71@sunnyfoods.com.ph','office'),
  ('00000000-0000-0000-0000-000000000072','Master Warehouse','master72@sunnyfoods.com.ph','warehouse');
insert into app.user_permission_overrides (user_id, module, level, scope) values ('00000000-0000-0000-0000-000000000071','settings',5,'all'),
  ('00000000-0000-0000-0000-000000000072','settings',5,'all'), ('00000000-0000-0000-0000-000000000071','reports',0,'all');

-- ---- the Owner is not limited: he changes Office and Warehouse levels (these two changes are undone further down)
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
do $$
declare n int;
begin
  update app.role_permissions set scope = 'own' where role_key = 'office' and module = 'orders';
  get diagnostics n = row_count;
  assert n = 1, 'the Owner changes an Office level';
  perform set_config('sf.audit_office', (select max(id)::text from app.audit_log
    where table_name = 'role_permissions' and action = 'update' and new_data ->> 'role_key' = 'office' and new_data ->> 'module' = 'orders'), false);
  update app.role_permissions set scope = 'own' where role_key = 'warehouse' and module = 'orders';
  get diagnostics n = row_count;
  assert n = 1, 'the Owner changes a Warehouse level';
  perform set_config('sf.audit_warehouse', (select max(id)::text from app.audit_log
    where table_name = 'role_permissions' and action = 'update' and new_data ->> 'role_key' = 'warehouse' and new_data ->> 'module' = 'orders'), false);
  assert current_setting('sf.audit_office') <> '' and current_setting('sf.audit_warehouse') <> '', 'both changes are in the change history';
end $$;

-- ---- 71: Office + Master Control. Nothing of the Office access can be changed; other access types still can.
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000071"}',false);
do $$
declare ok boolean; n int; s text; own constant text := 'You cannot change your own access. Only the Owner can.';
  closed text[] := array[
    -- levels of the own access type: up, down, new row, remove, move away, move onto
    $q$update app.role_permissions set level = 5 where role_key = 'office' and module = 'reports'$q$,
    $q$update app.role_permissions set level = 0 where role_key = 'office' and module = 'orders'$q$,
    $q$update app.role_permissions set scope = 'team' where role_key = 'office' and module = 'orders'$q$,
    $q$insert into app.role_permissions (role_key, module, level, scope) values ('office','reports',5,'all')$q$,
    $q$update app.role_permissions set deleted_at = now() where role_key = 'office' and module = 'reports'$q$,
    $q$update app.role_permissions set role_key = 'driver' where role_key = 'office' and module = 'reports'$q$,
    $q$update app.role_permissions set role_key = 'office' where role_key = 'warehouse' and module = 'packing'$q$,
    -- hidden-field switches of the own access type
    $q$update app.field_visibility set value = 'on' where role_key = 'office' and field = 'cost'$q$,
    $q$insert into app.field_visibility (role_key, field, value) values ('office','cost','on')$q$,
    $q$update app.field_visibility set role_key = 'office' where role_key = 'warehouse' and field = 'stock_qty'$q$,
    -- the own access type itself: off, removed, another area, a new code
    $q$update app.roles set active = false where key = 'office'$q$,
    $q$update app.roles set deleted_at = now() where key = 'office'$q$,
    $q$update app.roles set area = 'agent' where key = 'office'$q$,
    $q$update app.roles set key = 'office2' where key = 'office'$q$,
    $q$insert into app.roles (key, name, area) values ('office','Office again','internal')$q$,
    -- "Undo" of the Owner's change to the Office access
    $q$select app.rollback_change(current_setting('sf.audit_office')::bigint)$q$];
begin
  assert app.can('settings', 5::smallint) and not app.is_owner() and (select role_key = 'office' from app.profiles where id = auth.uid()),
    'this person holds Office and has Master Control';
  foreach s in array closed loop
    ok := false;
    begin
      execute s;
      get diagnostics n = row_count;
      raise notice 'not refused (% rows): %', n, s;
    exception when sqlstate 'P0001' then
      ok := sqlerrm = own;
      if not ok then raise notice 'refused with another message (%): %', sqlerrm, s; end if;
    end;
    assert ok, format('a person with Master Control cannot change their own access: %s', s);
  end loop;
  assert (select scope = 'own' and level = 4 from app.role_permissions where role_key = 'office' and module = 'orders')
     and (select value = 'off' from app.field_visibility where role_key = 'office' and field = 'cost')
     and (select active and deleted_at is null from app.roles where key = 'office'), 'nothing of the Office access changed';
  -- their own personal access: no change, and the row cannot be moved to another person
  ok := false;
  begin update app.user_permission_overrides set user_id = '00000000-0000-0000-0000-000000000072' where user_id = auth.uid() and module = 'reports';
  exception when sqlstate 'P0001' then ok := sqlerrm = 'You cannot change your own access or an Owner''s access.'; end;
  assert ok, 'their own personal access cannot be moved to another person';
  ok := false;
  begin update app.user_permission_overrides set deleted_at = now() where user_id = auth.uid() and module = 'reports';
  exception when sqlstate 'P0001' then ok := sqlerrm = 'You cannot change your own access or an Owner''s access.'; end;
  assert ok, 'their own personal access cannot be removed';
  -- a name gives no access: renaming stays allowed
  update app.roles set name = 'Office team' where key = 'office';
  assert (select name = 'Office team' from app.roles where key = 'office'), 'renaming the own access type is allowed';
  update app.roles set name = 'Office staff' where key = 'office';
  -- other access types: all 5 access tables still save
  update app.role_permissions set level = 2 where role_key = 'warehouse' and module = 'orders';
  get diagnostics n = row_count;
  assert n = 1, 'Office Master changes a Warehouse level';
  update app.field_visibility set value = 'on' where role_key = 'warehouse' and field = 'price';
  get diagnostics n = row_count;
  assert n = 1, 'Office Master changes a Warehouse field switch';
  insert into app.roles (key, name, area) values ('checker38','Checker','internal');
  update app.roles set active = false where key = 'checker38';
  insert into app.user_permission_overrides (user_id, module, level, scope) values ('00000000-0000-0000-0000-000000000002','reports',1,'all');
  update app.approval_rules set threshold = 7 where key = 'manual_discount';
  get diagnostics n = row_count;
  assert n = 1, 'Office Master changes an approval rule';
  perform app.rollback_change(current_setting('sf.audit_warehouse')::bigint);
  assert (select scope = 'all' from app.role_permissions where role_key = 'warehouse' and module = 'orders'), 'Office Master undoes a change to the Warehouse access';
end $$;

-- ---- 72: Warehouse + Master Control. The same rule the other way round.
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000072"}',false);
do $$
declare ok boolean; n int;
begin
  ok := false;
  begin update app.role_permissions set level = 5 where role_key = 'warehouse' and module = 'orders';
  exception when sqlstate 'P0001' then ok := sqlerrm = 'You cannot change your own access. Only the Owner can.'; end;
  assert ok, 'Warehouse Master cannot change a Warehouse level';
  ok := false;
  begin update app.field_visibility set value = 'on' where role_key = 'warehouse' and field = 'sales_totals';
  exception when sqlstate 'P0001' then ok := sqlerrm = 'You cannot change your own access. Only the Owner can.'; end;
  assert ok, 'Warehouse Master cannot change a Warehouse field switch';
  update app.role_permissions set level = 1 where role_key = 'office' and module = 'reports';
  get diagnostics n = row_count;
  assert n = 1, 'Warehouse Master changes an Office level';
  perform app.rollback_change(current_setting('sf.audit_office')::bigint);
  assert (select scope = 'all' from app.role_permissions where role_key = 'office' and module = 'orders'), 'Warehouse Master undoes a change to the Office access';
end $$;
reset role;
select set_config('request.jwt.claims','',false);
rollback;
select 'own access OK' as result;

-- =====================================================================
-- 0039 Free sauce packs on an order (0.10.0).
--   Users: 01 Owner, 02 Office, 03 Warehouse, 30 customer login of Flow Cafe, 07 agent Maria (Flow Cafe is her customer).
--   (Cafe Uno cannot be used here: an earlier block removes its personal data and suspends it.)
--   Every product costs 1,000 in this file, the sauces too: a given sauce pack must still add 0 to the order.
--   Expected amounts are compared with a twin order without sauce, never typed (lesson L-047).
-- =====================================================================
begin;
reset role;
select set_config('request.jwt.claims','',false);
select set_config('sf.acting_area','',false);
do $$ begin assert auth.uid() is null, 'set-up must run with no logged-in test user (guard, lesson L-029)'; end $$;
update app.app_settings set value = '0' where key = 'min_order_amount';
update app.agents set status = 'active', referral_active = true, portal_locked_at = null where id = 'a0000000-0000-0000-0000-000000000002';
do $$ begin
  assert (select status = 'approved' and deleted_at is null from app.customers where id = 'c0000000-0000-0000-0000-000000000030')
     and exists (select 1 from app.agent_customers where customer_id = 'c0000000-0000-0000-0000-000000000030' and agent_id = 'a0000000-0000-0000-0000-000000000002' and end_date is null),
    'set-up: the test customer must be approved and belong to agent Maria';
end $$;
do $$ begin
  assert (select count(*) = 1 from app.categories where is_sauce and name = 'Sauces'), 'the Sauces category is marked from the start';
  assert (select count(*) = 0 from app.categories where is_sauce and name <> 'Sauces'), 'no other category is marked';
  assert not has_function_privilege('authenticated', 'app.write_sauce_lines(uuid, jsonb)', 'execute'), 'the inner save cannot be called by a logged-in person';
end $$;
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);   -- the owner stocks in (office may not)
select test_support.stock_packs((select id from app.products where sku='ST-RIBEYE'), 'B39', current_date, current_date+10, 'freezer_1', 30) is not null as stocked_0039,
       test_support.stock_packs((select id from app.products where sku='SA-BPEP'), 'S39', current_date, current_date+90, 'freezer_1', 10) is not null as sauce_1,
       test_support.stock_packs((select id from app.products where sku='SA-MUSH'), 'S39', current_date, current_date+90, 'freezer_1', 5) is not null as sauce_2;

-- ---- the office places an order with sauce packs, and a twin order without
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$
declare r jsonb; t jsonb; a app.orders; b app.orders; s jsonb;
  v_rib uuid := (select id from app.products where sku='ST-RIBEYE'); v_bp uuid := (select id from app.products where sku='SA-BPEP');
  v_mu uuid := (select id from app.products where sku='SA-MUSH'); v_bbq uuid := (select id from app.products where sku='SA-BBQ');
  v_free numeric := app.product_stock(v_bp) - app.product_reserved(v_bp);
  base jsonb := jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000030','delivery_method','pickup',
    'delivery_date', app.earliest_delivery_date()::text, 'payment_method','cod', 'confirm_now', true,
    'items', jsonb_build_array(jsonb_build_object('product_id', v_rib, 'qty', 2)));
begin
  s := app.sauce_products();
  assert jsonb_array_length(s) = 3 and (select bool_and(x ->> 'sku' like 'SA-%') from jsonb_array_elements(s) x), 'the office is offered the 3 sauces: ' || s::text;
  assert (select (x ->> 'available')::numeric from jsonb_array_elements(s) x where x ->> 'sku' = 'SA-BPEP') = v_free, 'with the free stock of each';

  t := app.place_order(base);
  assert (t ->> 'ok')::boolean, 'twin order without sauce: ' || t::text;
  r := app.place_order(base || jsonb_build_object('free_sauce', jsonb_build_array(
        jsonb_build_object('product_id', v_bp, 'qty', 3), jsonb_build_object('product_id', v_mu, 'qty', 1))));
  assert (r ->> 'ok')::boolean, 'order with sauce packs: ' || r::text;
  perform set_config('sf.sauce_order', r ->> 'order_id', false), set_config('sf.twin_order', t ->> 'order_id', false);
  select * into a from app.orders where id = (r ->> 'order_id')::uuid; select * into b from app.orders where id = (t ->> 'order_id')::uuid;
  assert a.total > 0 and (a.subtotal, a.total, a.vat_amount, a.vatable_sales, a.commission_base, a.voucher_discount)
       = (b.subtotal, b.total, b.vat_amount, b.vatable_sales, b.commission_base, b.voucher_discount),
    format('sauce packs add nothing to the bill: %s / %s', a.total, b.total);
  assert (select count(*) = 2 and bool_and(is_free and unit_price = 0 and regular_price = 0 and line_subtotal = 0 and line_total = 0 and net_amount = 0 and free_reason is null)
          from app.order_items where order_id = a.id and deleted_at is null and price_source = 'sauce'), 'two sauce lines at 0';
  assert (select qty from app.order_items where order_id = a.id and deleted_at is null and price_source = 'sauce' and product_id = v_bp) = 3, '3 packs of the first sauce';
  assert (select count(*) = 1 from app.order_items where order_id = a.id and deleted_at is null and price_source <> 'sauce'), 'the ordered product is one line';
  assert (select count(*) = 0 from app.order_discounts where order_id = a.id and deleted_at is null and kind = 'free_goods'), 'no discount line for sauce packs';
  assert app.product_stock(v_bp) - app.product_reserved(v_bp) = v_free - 3, 'the given packs are held from the sauce stock';
  assert (select coalesce(sum(amount), 0) from app.commissions where order_id = a.id and status <> 'voided')
       = (select coalesce(sum(amount), 0) from app.commissions where order_id = b.id and status <> 'voided'), 'the agent commission is the same';

  -- refused lists: nothing is saved
  for t in select * from jsonb_array_elements(jsonb_build_array(
      jsonb_build_object('l', jsonb_build_array(jsonb_build_object('product_id', v_rib, 'qty', 1)), 'c', 'sauce_product_invalid'),
      jsonb_build_object('l', jsonb_build_array(jsonb_build_object('product_id', v_bp, 'qty', 0)), 'c', 'sauce_qty_invalid'),
      jsonb_build_object('l', jsonb_build_array(jsonb_build_object('product_id', v_bp, 'qty', 1.5)), 'c', 'sauce_qty_invalid'),
      jsonb_build_object('l', jsonb_build_array(jsonb_build_object('product_id', v_bp, 'qty', -2)), 'c', 'sauce_qty_invalid'))) loop
    r := app.place_order(base || jsonb_build_object('free_sauce', t -> 'l'));
    assert not (r ->> 'ok')::boolean and r -> 'errors' @> jsonb_build_array(jsonb_build_object('code', t ->> 'c')), 'a wrong sauce list is refused: ' || t::text || ' -> ' || r::text;
    r := app.set_order_sauce(a.id, t -> 'l');
    assert not (r ->> 'ok')::boolean and r -> 'errors' @> jsonb_build_array(jsonb_build_object('code', t ->> 'c')), 'also on an existing order: ' || t::text || ' -> ' || r::text;
  end loop;
  assert (select count(*) = 2 from app.orders where created_at = now() and placed_by = auth.uid()), 'a refused order is not saved';
  assert (select sum(qty) from app.order_items where order_id = a.id and deleted_at is null and price_source = 'sauce') = 4, 'a refused change leaves the packs as they were';

  -- change on the order page: more of one, one removed, one added
  r := app.set_order_sauce(a.id, jsonb_build_array(jsonb_build_object('product_id', v_bp, 'qty', 5), jsonb_build_object('product_id', v_bbq, 'qty', 2)));
  assert (r ->> 'ok')::boolean, 'the office changes the sauce packs: ' || r::text;
  assert (select count(*) = 1 from app.order_items where order_id = a.id and price_source = 'sauce' and product_id = v_bp and qty = 5 and deleted_at is null)
     and (select count(*) = 1 from app.order_items where order_id = a.id and price_source = 'sauce' and product_id = v_bp), 'a changed number changes the same line';
  assert (select count(*) = 0 from app.order_items where order_id = a.id and price_source = 'sauce' and product_id = v_mu and deleted_at is null), 'a sauce no longer given is removed';
  assert (select qty from app.order_items where order_id = a.id and price_source = 'sauce' and product_id = v_bbq and deleted_at is null) = 2, 'a new sauce is added';
  assert (select (subtotal, total, vat_amount, commission_base) from app.orders where id = a.id) = (b.subtotal, b.total, b.vat_amount, b.commission_base), 'the bill is still the same';
  assert app.product_reserved(v_mu) = 0, 'the removed packs are free stock again';

  -- "no sauce": everything removed, the ordered product stays
  r := app.set_order_sauce(a.id, '[]'::jsonb);
  assert (r ->> 'ok')::boolean and (select count(*) = 0 from app.order_items where order_id = a.id and deleted_at is null and price_source = 'sauce')
     and (select count(*) = 1 from app.order_items where order_id = a.id and deleted_at is null), 'no sauce: only the ordered product is left';
  r := app.set_order_sauce(a.id, jsonb_build_array(jsonb_build_object('product_id', v_bp, 'qty', 2)));
  assert (r ->> 'ok')::boolean, r::text;

  -- editing the order re-prices it; the sauce packs stay unless the edit sends a list
  r := app.edit_order(a.id, jsonb_build_object('items', jsonb_build_array(jsonb_build_object('product_id', v_rib, 'qty', 3))));
  assert (r ->> 'ok')::boolean, 'edit: ' || r::text;
  assert (select sum(qty) from app.order_items where order_id = a.id and deleted_at is null and price_source = 'sauce') = 2
     and (select qty from app.order_items where order_id = a.id and deleted_at is null and price_source <> 'sauce') = 3, 'an edit keeps the sauce packs';
  assert (select total from app.orders where id = a.id) = b.total / 2 * 3, 'and bills only the ordered product';
  r := app.edit_order(a.id, jsonb_build_object('items', jsonb_build_array(jsonb_build_object('product_id', v_rib, 'qty', 2)),
        'free_sauce', jsonb_build_array(jsonb_build_object('product_id', v_mu, 'qty', 1))));
  assert (r ->> 'ok')::boolean and (select count(*) = 1 from app.order_items where order_id = a.id and deleted_at is null and price_source = 'sauce' and product_id = v_mu and qty = 1)
     and (select count(*) = 1 from app.order_items where order_id = a.id and deleted_at is null and price_source = 'sauce'), 'an edit with a list replaces the sauce packs';
  r := app.set_order_sauce(a.id, jsonb_build_array(jsonb_build_object('product_id', v_bp, 'qty', 4)));
  assert (r ->> 'ok')::boolean and (select total from app.orders where id = a.id) = b.total, r::text;
end $$;

-- ---- only office staff give sauce packs: a customer, an agent and the warehouse cannot
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000030"}',false);
do $$
declare r jsonb; ok boolean := false; v uuid := current_setting('sf.sauce_order')::uuid; n int := (select count(*) from app.orders);
  v_bp uuid := (select id from app.products where sku='SA-BPEP');
begin
  assert app.sauce_products() = '[]'::jsonb, 'a customer is offered no sauce list';
  r := app.place_order(jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000030','delivery_method','pickup',
    'delivery_date', app.earliest_delivery_date()::text, 'payment_method','cod',
    'items', jsonb_build_array(jsonb_build_object('product_id',(select id from app.products where sku='ST-RIBEYE'),'qty',1)),
    'free_sauce', jsonb_build_array(jsonb_build_object('product_id', v_bp, 'qty', 9))));
  assert not (r ->> 'ok')::boolean and r -> 'errors' @> '[{"code":"sauce_not_allowed"}]' and (select count(*) from app.orders) = n, 'a customer cannot add free sauce to his own order: ' || r::text;
  begin perform app.set_order_sauce(v, jsonb_build_array(jsonb_build_object('product_id', v_bp, 'qty', 9)));
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Not allowed.'; end;
  assert ok, 'a customer cannot change the sauce packs of his order';
  assert (select count(*) = 1 and bool_and(is_free and qty = 4 and unit_price = 0) from app.v_order_items where order_id = v and deleted_at is null and price_source = 'sauce'),
    'the customer sees the free packs on his order';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000007"}',false);
do $$
declare r jsonb; ok boolean := false; v uuid := current_setting('sf.sauce_order')::uuid; n int;
  v_bp uuid := (select id from app.products where sku='SA-BPEP');
begin
  assert app.sauce_products() = '[]'::jsonb, 'an agent is offered no sauce list';
  r := app.place_order(jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000030','delivery_method','pickup',
    'delivery_date', app.earliest_delivery_date()::text, 'payment_method','cod',
    'items', jsonb_build_array(jsonb_build_object('product_id',(select id from app.products where sku='ST-RIBEYE'),'qty',1)),
    'free_sauce', jsonb_build_array(jsonb_build_object('product_id', v_bp, 'qty', 9))));
  assert not (r ->> 'ok')::boolean and r -> 'errors' @> '[{"code":"sauce_not_allowed"}]', 'an agent cannot add free sauce to an order: ' || r::text;
  r := app.place_order(jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000030','delivery_method','pickup',
    'delivery_date', app.earliest_delivery_date()::text, 'payment_method','cod',
    'items', jsonb_build_array(jsonb_build_object('product_id',(select id from app.products where sku='ST-RIBEYE'),'qty',1))));
  assert (r ->> 'ok')::boolean, 'the same agent order without sauce is saved: ' || r::text;
  perform set_config('sf.agent_order', r ->> 'order_id', false);
  begin perform app.set_order_sauce(v, jsonb_build_array(jsonb_build_object('product_id', v_bp, 'qty', 9)));
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Not allowed.'; end;
  assert ok, 'an agent cannot change the sauce packs of an order';
  select count(*) into n from jsonb_array_elements(app.agent_orders(date_trunc('month', app.today())::date)) x, jsonb_array_elements(x -> 'items') i
    where x ->> 'id' = v::text and (i ->> 'is_free')::boolean;
  assert n = 1, 'the agent sees the free packs on his customer''s order';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003"}',false);
do $$
declare ok boolean := false; v uuid := current_setting('sf.sauce_order')::uuid;
begin
  begin perform app.set_order_sauce(v, '[]'::jsonb);
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Not allowed.'; end;
  assert ok, 'the warehouse (orders: view only) cannot change the sauce packs';
end $$;

-- ---- an order that came from an agent: the office gives sauce on it while it is New
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$
declare r jsonb; v uuid := current_setting('sf.agent_order')::uuid; o app.orders;
begin
  select * into o from app.orders where id = v;
  assert o.status = 'new' and o.source = 'agent', 'the agent order waits as New';
  r := app.set_order_sauce(v, jsonb_build_array(jsonb_build_object('product_id', (select id from app.products where sku='SA-MUSH'), 'qty', 2)));
  assert (r ->> 'ok')::boolean and (select (subtotal, total) from app.orders where id = v) = (o.subtotal, o.total)
     and (select count(*) = 1 from app.order_items where order_id = v and deleted_at is null and price_source = 'sauce' and qty = 2), 'sauce packs on a New order from an agent: ' || r::text;
end $$;

-- ---- packing: the packs are on the packing list, leave the sauce stock, and the bill does not move
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003"}',false);
do $$
declare v uuid := current_setting('sf.sauce_order')::uuid; v_bp uuid := (select id from app.products where sku='SA-BPEP');
  v_stock numeric := app.product_stock(v_bp); item uuid;
begin
  perform app.set_order_status(v, 'packing');
  select id into item from app.order_items where order_id = v and deleted_at is null and price_source = 'sauce';
  assert (select count(*) >= 1 from app.order_packing_checks where order_id = v and order_item_id = item and deleted_at is null), 'the sauce packs are on the packing list';
  perform app.toggle_packing_check(id, true) from app.order_packing_checks where order_id = v;
  perform set_config('sf.sauce_stock', v_stock::text, false);
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$
declare ok boolean := false; v uuid := current_setting('sf.sauce_order')::uuid;
begin
  begin perform app.set_order_sauce(v, '[]'::jsonb);
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Sauce packs can be changed only while the order is New or Confirmed.'; end;
  assert ok, 'once packing has started the sauce packs are fixed';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003"}',false);
do $$
declare v uuid := current_setting('sf.sauce_order')::uuid; v_bp uuid := (select id from app.products where sku='SA-BPEP'); item uuid;
begin
  select id into item from app.order_items where order_id = v and deleted_at is null and price_source = 'sauce';
  perform app.mark_packed(v, null, jsonb_build_object(item::text, 3), true);   -- 4 given, 3 packed
end $$;
reset role;
select set_config('request.jwt.claims','',false);
do $$
declare v uuid := current_setting('sf.sauce_order')::uuid; b app.orders; a app.orders; v_bp uuid := (select id from app.products where sku='SA-BPEP');
begin
  select * into a from app.orders where id = v; select * into b from app.orders where id = current_setting('sf.twin_order')::uuid;
  assert a.status = 'packed' and (a.subtotal, a.total, a.vat_amount, a.commission_base) = (b.subtotal, b.total, b.vat_amount, b.commission_base),
    format('fewer sauce packs packed: the bill stays %s (was %s)', b.total, a.total);
  assert (select -sum(qty) from app.stock_movements where order_id = v and kind = 'order_out' and item_type = 'product' and product_id = v_bp) = 3, '3 packs left the sauce stock';
  assert app.product_stock(v_bp) = current_setting('sf.sauce_stock')::numeric - 3, 'the sauce stock is 3 lower';
  assert (select packed_qty = 3 and line_total = 0 and net_amount = 0 and line_subtotal = 0 from app.order_items where order_id = v and deleted_at is null and price_source = 'sauce'), 'the sauce line stays at 0';
end $$;

-- ---- only the Owner chooses which category is given free
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$
declare ok boolean := false; n int;
begin
  update app.categories set sort = sort where name = 'Steak Series';
  get diagnostics n = row_count;
  assert n = 1, 'the office can still save a category';
  begin update app.categories set is_sauce = true where name = 'Steak Series';
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Only the Owner can choose which products are given free.'; end;
  assert ok, 'the office cannot mark a category as given free';
  ok := false;
  begin update app.categories set is_sauce = false where name = 'Sauces';
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Only the Owner can choose which products are given free.'; end;
  assert ok, 'nor remove the mark';
  ok := false;
  begin insert into app.categories (name, is_sauce) values ('TEST free things', true);
  exception when sqlstate 'P0001' then ok := sqlerrm = 'Only the Owner can choose which products are given free.'; end;
  assert ok, 'nor add a marked category';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
do $$
declare n int;
begin
  update app.categories set is_sauce = false where name = 'Sauces';
  get diagnostics n = row_count;
  assert n = 1 and app.sauce_products() = '[]'::jsonb, 'the Owner removes the mark: no sauce is offered';
  assert app.sauce_errors(jsonb_build_array(jsonb_build_object('product_id', (select id from app.products where sku='SA-BPEP'), 'qty', 1)))
    @> '[{"code":"sauce_product_invalid"}]', 'and it can no longer be given';
  update app.categories set is_sauce = true where name = 'Sauces';
  assert jsonb_array_length(app.sauce_products()) = 3, 'the Owner sets the mark again';
end $$;
reset role;
select set_config('request.jwt.claims','',false);
rollback;
select 'free sauce packs OK' as result;

-- =====================================================================
-- 0040 The pack weight on every order line (0.10.2).
--   Users: 01 Owner, 02 Office, 30 customer login of Flow Cafe, 07 agent Maria (Flow Cafe is her customer).
--   An order line keeps the product's pack weight as it was when the line was made (like its name and price).
-- =====================================================================
begin;
reset role;
select set_config('request.jwt.claims','',false);
select set_config('sf.acting_area','',false);
do $$ begin assert auth.uid() is null, 'set-up must run with no logged-in test user (guard, lesson L-029)'; end $$;
update app.app_settings set value = '0' where key = 'min_order_amount';
update app.agents set status = 'active', referral_active = true, portal_locked_at = null where id = 'a0000000-0000-0000-0000-000000000002';
do $$ begin
  assert (select status = 'approved' and deleted_at is null from app.customers where id = 'c0000000-0000-0000-0000-000000000030')
     and exists (select 1 from app.agent_customers where customer_id = 'c0000000-0000-0000-0000-000000000030' and agent_id = 'a0000000-0000-0000-0000-000000000002' and end_date is null),
    'set-up: the test customer must be approved and belong to agent Maria';
  assert (select count(*) = 3 from app.products where sku in ('ST-RIBEYE','ST-CHUCK','SA-BPEP') and deleted_at is null and active),
    'set-up: the three products this block orders must exist';
end $$;
update app.products set pack_weight_g = 180 where sku = 'ST-RIBEYE';
update app.products set pack_weight_g = null where sku = 'ST-CHUCK';
update app.products set pack_weight_g = 20 where sku = 'SA-BPEP';
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);   -- the owner stocks in (office may not)
select test_support.stock_packs((select id from app.products where sku='ST-RIBEYE'), 'B40', current_date, current_date+10, 'freezer_1', 30) is not null as stocked_0040,
       test_support.stock_packs((select id from app.products where sku='ST-CHUCK'), 'B40', current_date, current_date+10, 'freezer_1', 30) is not null as stocked_0040b,
       test_support.stock_packs((select id from app.products where sku='SA-BPEP'), 'S40', current_date, current_date+90, 'freezer_1', 10) is not null as sauce_0040;

-- ---- the office places an order: a product with a weight, one without, and a free sauce pack
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$
declare r jsonb;
  v_rib uuid := (select id from app.products where sku='ST-RIBEYE'); v_chuck uuid := (select id from app.products where sku='ST-CHUCK');
  v_bp uuid := (select id from app.products where sku='SA-BPEP');
begin
  r := app.place_order(jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000030','delivery_method','pickup',
    'delivery_date', app.earliest_delivery_date()::text, 'payment_method','cod', 'confirm_now', true,
    'items', jsonb_build_array(jsonb_build_object('product_id', v_rib, 'qty', 2), jsonb_build_object('product_id', v_chuck, 'qty', 1)),
    'free_sauce', jsonb_build_array(jsonb_build_object('product_id', v_bp, 'qty', 1))));
  assert (r ->> 'ok')::boolean, 'order with three lines: ' || r::text;
  perform set_config('sf.weight_order', r ->> 'order_id', false);
  assert (select count(*) = 3 from app.order_items where order_id = (r ->> 'order_id')::uuid and deleted_at is null), 'three lines are saved';
  assert (select pack_weight_g from app.order_items where order_id = (r ->> 'order_id')::uuid and deleted_at is null and product_id = v_rib) = 180,
    'a new line keeps the product''s pack weight';
  assert (select pack_weight_g is null from app.order_items where order_id = (r ->> 'order_id')::uuid and deleted_at is null and product_id = v_chuck),
    'a product without a weight gives an empty weight, not 0';
  assert (select pack_weight_g from app.order_items where order_id = (r ->> 'order_id')::uuid and deleted_at is null and product_id = v_bp and price_source = 'sauce') = 20,
    'a free sauce line keeps its weight too';
end $$;

-- ---- the product's weight is changed later: the order keeps what was sold
reset role;
select set_config('request.jwt.claims','',false);
update app.products set pack_weight_g = 1000 where sku = 'ST-RIBEYE';
update app.products set pack_weight_g = 150 where sku = 'ST-CHUCK';
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$
declare v uuid := current_setting('sf.weight_order')::uuid;
begin
  assert (select string_agg(coalesce(pack_weight_g::text, 'none'), ',' order by sort) from app.v_order_items where order_id = v and deleted_at is null) = '180.00,none,20.00',
    'the office reads the saved weights on the order lines, not the product''s weight of today: '
      || (select string_agg(coalesce(pack_weight_g::text, 'none'), ',' order by sort) from app.v_order_items where order_id = v and deleted_at is null);
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000030"}',false);
do $$
declare v uuid := current_setting('sf.weight_order')::uuid;
begin
  assert (select count(*) = 3 and count(pack_weight_g) = 2 and max(pack_weight_g) = 180 from app.v_order_items where order_id = v and deleted_at is null),
    'the customer reads the same weights on his order';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000007"}',false);
do $$
declare v uuid := current_setting('sf.weight_order')::uuid; w text;
begin
  select string_agg(coalesce(i ->> 'pack_weight_g', 'none'), ',' order by i ->> 'product_name') into w
  from jsonb_array_elements(app.agent_orders(date_trunc('month', app.today())::date)) x, jsonb_array_elements(x -> 'items') i
  where x ->> 'id' = v::text;
  assert w = '20.00,none,180.00', 'the agent''s order list carries each line''s weight: ' || coalesce(w, 'no lines');
end $$;

-- ---- an edited order is written again, so it takes the weights of that day (like its prices)
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$
declare r jsonb; v uuid := current_setting('sf.weight_order')::uuid;
  v_rib uuid := (select id from app.products where sku='ST-RIBEYE'); v_bp uuid := (select id from app.products where sku='SA-BPEP');
begin
  r := app.edit_order(v, jsonb_build_object('items', jsonb_build_array(jsonb_build_object('product_id', v_rib, 'qty', 3)),
        'free_sauce', jsonb_build_array(jsonb_build_object('product_id', v_bp, 'qty', 1))));
  assert (r ->> 'ok')::boolean, 'the office edits the order: ' || r::text;
  assert (select pack_weight_g from app.order_items where order_id = v and deleted_at is null and product_id = v_rib) = 1000,
    'the edited line has the product''s weight of the day it was edited';
  assert (select pack_weight_g from app.order_items where order_id = v and deleted_at is null and product_id = v_bp) = 20, 'the sauce line that stayed keeps its weight';
  assert (select count(*) from app.order_items where order_id = v and product_id = v_rib and deleted_at is not null and pack_weight_g = 180) = 1,
    'the replaced line stays in the history with the weight it had';
end $$;
reset role;
select set_config('request.jwt.claims','',false);
do $$ begin
  assert (select count(*) = 1 from pg_trigger where tgrelid = 'app.order_items'::regclass and tgname = 'order_items_pack_weight' and tgenabled = 'O'),
    'the trigger that fills the weight is on';
end $$;
rollback;
select 'order line weight OK' as result;

-- =====================================================================
-- 0041 The pack weight wherever a product is named (0.10.3).
--   Users: 01 Owner, 02 Office, 03 Warehouse, 30 customer login of Flow Cafe.
--   Rule: a function that gives out a product's name gives its pack weight in grams beside it.
-- =====================================================================
begin;
reset role;
select set_config('request.jwt.claims','',false);
select set_config('sf.acting_area','',false);
do $$ begin assert auth.uid() is null, 'set-up must run with no logged-in test user (guard, lesson L-029)'; end $$;
update app.app_settings set value = '0' where key = 'min_order_amount';
do $$ begin
  assert (select status = 'approved' and deleted_at is null from app.customers where id = 'c0000000-0000-0000-0000-000000000030'),
    'set-up: the test customer must be approved';
  assert (select count(*) = 3 from app.products where sku in ('ST-RIBEYE','ST-CHUCK','SA-BPEP') and deleted_at is null and active),
    'set-up: the three products this block uses must exist';
end $$;
update app.products set pack_weight_g = 1000, low_stock_level = 100000 where sku = 'ST-RIBEYE';   -- always "low stock"
update app.products set pack_weight_g = null where sku = 'ST-CHUCK';
update app.products set pack_weight_g = 20 where sku = 'SA-BPEP';
delete from app.notifications where kind in ('low_stock', 'batch_expiring', 'packed_qty_changed');
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
select test_support.stock_packs((select id from app.products where sku='ST-RIBEYE'), 'B41', current_date, current_date+2, 'freezer_1', 30) is not null as stocked_0041,
       test_support.stock_packs((select id from app.products where sku='ST-CHUCK'), 'B41', current_date, current_date+60, 'freezer_1', 5) is not null as stocked_0041b,
       test_support.stock_packs((select id from app.products where sku='SA-BPEP'), 'S41', current_date, current_date+90, 'freezer_1', 10) is not null as sauce_0041;
select app.adjust_stock('product', (select id from app.products where sku='ST-RIBEYE'),
  (select id from app.batches where batch_no = 'B41' and product_id = (select id from app.products where sku='ST-RIBEYE')), -1, 'spoilage', 'test 0041') is not null as spoiled_0041;

-- ---- the boss: home page, sauce list, reports, Trash
do $$
declare d jsonb := app.dashboard(); s jsonb := app.sauce_products(); r jsonb; x jsonb;
  v_rib uuid := (select id from app.products where sku='ST-RIBEYE'); v_bp uuid := (select id from app.products where sku='SA-BPEP');
begin
  select e into x from jsonb_array_elements(d -> 'low_stock') e where e ->> 'id' = v_rib::text;
  assert (x ->> 'pack_weight_g')::numeric = 1000, 'home page, low stock: the product carries its weight: ' || coalesce(x::text, 'not listed');
  select e into x from jsonb_array_elements(d -> 'expiring') e where e ->> 'batch_no' = 'B41';
  assert (x ->> 'pack_weight_g')::numeric = 1000, 'home page, expiring batch: the product carries its weight: ' || coalesce(x::text, 'not listed');
  select e into x from jsonb_array_elements(s) e where e ->> 'id' = v_bp::text;
  assert (x ->> 'pack_weight_g')::numeric = 20, 'sauce packs: the sauce carries its weight: ' || coalesce(x::text, 'not listed');
  assert (select bool_and(e ? 'pack_weight_g') from jsonb_array_elements(s) e), 'every sauce on offer has the weight field';
  r := app.report('stock', current_date, current_date, 'day');
  select e into x from jsonb_array_elements(r) e where e ->> 'code' = 'ST-RIBEYE';
  assert (x ->> 'pack_weight_g')::numeric = 1000, 'stock report: ' || coalesce(x::text, 'not listed');
  select e into x from jsonb_array_elements(r) e where e ->> 'code' = 'ST-CHUCK';
  assert x ? 'pack_weight_g' and x ->> 'pack_weight_g' is null, 'stock report: a product without a weight has an empty one, not 0';
  assert (select bool_and(e ? 'pack_weight_g' and e ->> 'pack_weight_g' is null) from jsonb_array_elements(r) e where e ->> 'type' = 'material'),
    'stock report: packaging has no weight';
  r := app.report('spoilage', (app.today() - 1), (app.today() + 1), 'day');
  select e into x from jsonb_array_elements(r) e where e ->> 'reason' = 'test 0041';
  assert (x ->> 'pack_weight_g')::numeric = 1000, 'spoilage report: ' || coalesce(x::text, 'not listed');
  assert app.record_pack_weight('products', v_rib) = 1000, 'Trash: a deleted product''s weight can be read';
  assert app.record_pack_weight('customers', 'c0000000-0000-0000-0000-000000000030') is null, 'Trash: other records have no weight';
end $$;

-- ---- the office: order price (lines, warning, error), then an order that is packed short
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$
declare q jsonb; r jsonb; x jsonb;
  v_rib uuid := (select id from app.products where sku='ST-RIBEYE'); v_chuck uuid := (select id from app.products where sku='ST-CHUCK');
begin
  q := app.quote_order(jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000030','delivery_method','pickup','payment_method','cod',
    'items', jsonb_build_array(jsonb_build_object('product_id', v_rib, 'qty', 2), jsonb_build_object('product_id', v_chuck, 'qty', 99999))));
  select e into x from jsonb_array_elements(q -> 'lines') e where e ->> 'product_id' = v_rib::text;
  assert (x ->> 'pack_weight_g')::numeric = 1000, 'order price: a line carries the weight: ' || coalesce(x::text, 'no line');
  select e into x from jsonb_array_elements(q -> 'lines') e where e ->> 'product_id' = v_chuck::text;
  assert x ? 'pack_weight_g' and x ->> 'pack_weight_g' is null, 'order price: a product without a weight has an empty one';
  select e into x from jsonb_array_elements(q -> 'warnings') e where e ->> 'code' = 'low_stock' and e ->> 'product_id' = v_chuck::text;
  assert x ? 'pack_weight_g', 'order price: a stock warning has the weight field: ' || coalesce(x::text, 'no warning');
  r := app.place_order(jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000030','delivery_method','pickup',
    'delivery_date', app.earliest_delivery_date()::text, 'payment_method','cod', 'confirm_now', true,
    'items', jsonb_build_array(jsonb_build_object('product_id', v_rib, 'qty', 4))));
  assert (r ->> 'ok')::boolean, 'order of 4 packs: ' || r::text;
  perform set_config('sf.w41_order', r ->> 'order_id', false);
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);   -- reports are for the boss
do $$ declare r jsonb; x jsonb; begin
  r := app.report('sales_by_product', app.today(), app.today(), 'day');
  select e into x from jsonb_array_elements(r) e where e ->> 'sku' = 'ST-RIBEYE' and (e ->> 'pack_weight_g')::numeric = 1000;
  assert (x ->> 'qty')::numeric >= 4, 'sales by product: the row of the 1 kg pack: ' || coalesce(x::text, 'not listed') || ' in ' || r::text;
end $$;
reset role;
select set_config('request.jwt.claims','',false);
update app.products set active = false where sku = 'ST-CHUCK';
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$
declare q jsonb; x jsonb; v_chuck uuid := (select id from app.products where sku='ST-CHUCK');
begin
  q := app.quote_order(jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000030','delivery_method','pickup','payment_method','cod',
    'items', jsonb_build_array(jsonb_build_object('product_id', v_chuck, 'qty', 1))));
  select e into x from jsonb_array_elements(q -> 'errors') e where e ->> 'code' = 'product_unavailable';
  assert x ? 'pack_weight_g' and x ->> 'name' is not null, 'order price: "cannot be ordered" names the product with its weight field: ' || coalesce(x::text, q::text);
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003"}',false);
do $$ declare v uuid := current_setting('sf.w41_order')::uuid; item uuid; begin
  perform app.set_order_status(v, 'packing');
  perform app.toggle_packing_check(id, true) from app.order_packing_checks where order_id = v;
  select id into item from app.order_items where order_id = v and deleted_at is null;
  perform app.mark_packed(v, null, jsonb_build_object(item::text, 3), true);
end $$;
-- a customer has no use for the Trash helper
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000030"}',false);
do $$ begin
  assert app.record_pack_weight('products', (select id from app.products where sku='ST-RIBEYE')) is null, 'the Trash helper answers staff only';
end $$;
reset role;
select set_config('request.jwt.claims','',false);
select app.job_stock_alerts();
do $$
declare n jsonb; v_name text := (select name from app.products where sku='ST-RIBEYE');
begin
  select data into n from app.notifications where kind = 'packed_qty_changed' and data -> 'b' @> '[{"k":"packed_line"}]'::jsonb order by created_at desc limit 1;
  assert (select (p -> 'v' ->> 'pack_weight_g')::numeric = 1000 and (p -> 'v' ->> 'from')::numeric = 4 and (p -> 'v' ->> 'to')::numeric = 3
          from jsonb_array_elements(n -> 'b') p where p ->> 'k' = 'packed_line'),
    'packed-quantity notification: the changed line carries the weight and both quantities: ' || coalesce(n::text, 'no notification');
  select data into n from app.notifications where kind = 'low_stock' and data ->> 'tk' = 'low_stock' and data -> 'v' ->> 'name' = v_name limit 1;
  assert (n -> 'v' ->> 'pack_weight_g')::numeric = 1000, 'low stock alert carries the weight: ' || coalesce(n::text, 'no alert');
  select data into n from app.notifications where kind = 'batch_expiring' and data -> 'v' ->> 'batch' = 'B41' limit 1;
  assert (n -> 'v' ->> 'pack_weight_g')::numeric = 1000, 'expiring batch alert carries the weight: ' || coalesce(n::text, 'no alert');
end $$;
rollback;

-- 0041 guard: a function that reads products or order lines and gives out a name also gives the pack weight.
-- A function may be on the "no weight needed" list only with its reason written here.
do $$ declare r record; begin
  for r in select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'app' and p.prokind = 'f'
             and p.prosrc ~ '(app\.products|app\.v_products|app\.order_items|app\.v_order_items)'
             and p.prosrc ~ '(''(name|product|product_name|item)'', *[a-z_]+\.(product_)?name|[a-z_]+\.(product_)?name as (product|product_name|item|name)\M|[a-z]+\.sku as code, [a-z]+\.name|coalesce\([a-z]+\.name, [a-z]+\.name\))'
             and p.prosrc !~ 'pack_weight_g'
             and p.proname not in (
               'calc_commissions'      -- saves the product name in the commission's working detail; no screen shows it
             ) loop
    raise exception 'app.% gives out a product name without its pack weight (pack_weight_g): add it, lesson L-051', r.proname;
  end loop;
end $$;
select 'weight everywhere OK' as result;

-- =====================================================================
-- 0042 Saved pictures of a product (0.11.0).
--   Users: 01 Owner, 02 Office (products level 3), 03 Warehouse (products level 1), 30 customer login.
--   Rule: a product keeps every picture it has shown; products.photo_path is the one that is shown.
-- =====================================================================
begin;
reset role;
select set_config('request.jwt.claims','',false);
select set_config('sf.acting_area','',false);
do $$ begin assert auth.uid() is null, 'set-up must run with no logged-in test user (guard, lesson L-029)'; end $$;
do $$ begin
  assert (select count(*) = 2 from app.products where sku in ('ST-RIBEYE','ST-CHUCK') and deleted_at is null),
    'set-up: the two products this block uses must exist';
  assert (select level = 3 from app.role_permissions where role_key = 'office' and module = 'products'),
    'set-up: Office must be able to change products (level 3)';
  assert (select level = 1 from app.role_permissions where role_key = 'warehouse' and module = 'products'),
    'set-up: Warehouse must only read products (level 1)';
end $$;
update app.products set photo_path = null where sku in ('ST-RIBEYE','ST-CHUCK');
update app.product_photos set deleted_at = now()
  where product_id in (select id from app.products where sku in ('ST-RIBEYE','ST-CHUCK')) and deleted_at is null;

-- Office changes the picture three times: raw, cooked, raw again
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
update app.products set photo_path = 'public:products/t42-raw.jpg' where sku = 'ST-RIBEYE';
do $$ declare v uuid := (select id from app.products where sku = 'ST-RIBEYE'); begin
  assert (select count(*) = 1 from app.product_photos where product_id = v and deleted_at is null and path = 'public:products/t42-raw.jpg'),
    'the first picture of a product is saved';
end $$;
update app.products set photo_path = 'public:products/t42/cooked.webp' where sku = 'ST-RIBEYE';
do $$ declare v uuid := (select id from app.products where sku = 'ST-RIBEYE'); begin
  assert (select count(*) = 2 from app.product_photos where product_id = v and deleted_at is null),
    'a new picture is saved and the old one is kept';
  assert (select count(*) = 1 from app.product_photos where product_id = v and deleted_at is null and path = 'public:products/t42-raw.jpg'),
    'the old (raw) picture is still saved after the product shows the new one';
end $$;
update app.products set photo_path = 'public:products/t42-raw.jpg' where sku = 'ST-RIBEYE';
update app.products set name = name where sku = 'ST-RIBEYE';
do $$ declare v uuid := (select id from app.products where sku = 'ST-RIBEYE'); begin
  assert (select photo_path = 'public:products/t42-raw.jpg' from app.products where id = v), 'the product shows the raw picture again';
  assert (select count(*) = 2 from app.product_photos where product_id = v and deleted_at is null),
    'going back to a saved picture adds no second line for it';
  assert (select count(*) = 0 from app.product_photos p join app.products x on x.id = p.product_id where x.sku = 'ST-CHUCK' and p.deleted_at is null),
    'another product got no picture from this';
end $$;
-- nobody writes the saved pictures directly, not even a person who may change products
do $$ declare v uuid := (select id from app.products where sku = 'ST-CHUCK'); n int; ok boolean := false; begin
  begin
    insert into app.product_photos (product_id, path) values (v, 'public:products/t42-direct.jpg');
  exception when insufficient_privilege then ok := true;
  end;
  assert ok, 'a direct insert into the saved pictures must be refused';
  update app.product_photos set deleted_at = now() where path like 'public:products/t42%';
  get diagnostics n = row_count;
  assert n = 0, 'a direct change of the saved pictures must change nothing';
end $$;

-- Warehouse reads the saved pictures and cannot change the picture
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003"}',false);
do $$ declare v uuid := (select id from app.products where sku = 'ST-RIBEYE'); n int; begin
  assert (select count(*) = 2 from app.product_photos where product_id = v and deleted_at is null), 'Warehouse reads the saved pictures';
  update app.products set photo_path = 'public:products/t42/cooked.webp' where id = v;
  get diagnostics n = row_count;
  assert n = 0, 'Warehouse must not change the picture of a product';
end $$;

-- a customer reads no saved pictures (the shop shows only the chosen one, from the product itself)
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000030"}',false);
do $$ begin
  assert (select count(*) = 0 from app.product_photos), 'a customer login reads no saved pictures';
  assert (select photo_path = 'public:products/t42-raw.jpg' from app.products where sku = 'ST-RIBEYE'), 'the shop still reads the chosen picture';
end $$;

-- the boss: a new product with a picture, a product without one, a picture taken away
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
insert into app.products (sku, name, category_id, photo_path)
  select 'T42-NEW', 'T42 New product', category_id, 'public:products/t42-new.png' from app.products where sku = 'ST-RIBEYE';
insert into app.products (sku, name, category_id)
  select 'T42-NONE', 'T42 No picture', category_id from app.products where sku = 'ST-RIBEYE';
update app.products set photo_path = null where sku = 'ST-RIBEYE';
do $$ begin
  assert (select count(*) = 1 from app.product_photos p join app.products x on x.id = p.product_id where x.sku = 'T42-NEW' and p.path = 'public:products/t42-new.png'),
    'a new product saves its first picture';
  assert (select count(*) = 0 from app.product_photos p join app.products x on x.id = p.product_id where x.sku = 'T42-NONE'),
    'a product without a picture has no saved picture';
  assert (select count(*) = 2 from app.product_photos p join app.products x on x.id = p.product_id where x.sku = 'ST-RIBEYE' and p.deleted_at is null),
    'taking the picture away from a product keeps its saved pictures';
end $$;

-- nothing is ever removed for good, and the first-pictures step of the migration can run twice
reset role;
select set_config('request.jwt.claims','',false);
do $$ declare ok boolean := false; n int; begin
  begin
    delete from app.product_photos where path like 'public:products/t42%';
  exception when others then ok := true;
  end;
  assert ok, 'a saved picture cannot be deleted for good';
  insert into app.product_photos (product_id, path)
    select p.id, p.photo_path from app.products p where p.photo_path is not null
    on conflict (product_id, path) where deleted_at is null do nothing;
  get diagnostics n = row_count;
  assert n = 0, 'the first-pictures step adds nothing when every shown picture is already saved (added: ' || n || ')';
end $$;
rollback;
select 'product pictures OK' as result;

-- =====================================================================
-- 0043 Order price: an order whose paid lines add up to ₱0 (0.11.0).
--   Users: 01 Owner, 30 customer of Flow Cafe.
--   Fault since the first build: the discount share divided by the lines' total inside a window sum, which a CASE
--   does not protect. It passed while the database planned each run with the real values (the first runs on a
--   connection) and stopped with "division by zero" once it kept one plan for all values. This block runs with
--   that kept plan (plan_cache_mode = force_generic_plan), so it fails on the old function at its first call.
-- =====================================================================
begin;
reset role;
select set_config('request.jwt.claims','',false);
select set_config('sf.acting_area','',false);
do $$ begin assert auth.uid() is null, 'set-up must run with no logged-in test user (guard, lesson L-029)'; end $$;
update app.app_settings set value = '0' where key = 'min_order_amount';
update app.products set default_price = 0 where sku = 'ST-CHUCK';
do $$ begin
  assert (select status = 'approved' and deleted_at is null from app.customers where id = 'c0000000-0000-0000-0000-000000000030'),
    'set-up: the test customer must be approved';
  assert (select pp.unit_price = 0 from app.products pr cross join lateral app.price_for('c0000000-0000-0000-0000-000000000030', pr.id) pp where pr.sku = 'ST-CHUCK' and pr.active and pr.deleted_at is null),
    'set-up: ST-CHUCK must cost 0 for the test customer';
  assert (select pp.unit_price > 100 from app.products pr cross join lateral app.price_for('c0000000-0000-0000-0000-000000000030', pr.id) pp where pr.sku = 'ST-RIBEYE' and pr.active and pr.deleted_at is null),
    'set-up: ST-RIBEYE must have a price above 100 for the test customer';
end $$;
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
do $$
declare q jsonb; kept jsonb; fresh jsonb; x jsonb;
  v_rib uuid := (select id from app.products where sku='ST-RIBEYE'); v_chuck uuid := (select id from app.products where sku='ST-CHUCK');
  v_zero jsonb; v_normal jsonb;
begin
  v_zero := jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000030','delivery_method','pickup','payment_method','cod',
    'items', jsonb_build_array(jsonb_build_object('product_id', v_chuck, 'qty', 2)));
  v_normal := jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000030','delivery_method','pickup','payment_method','cod',
    'manual_discount', jsonb_build_object('amount', 50, 'reason', 'TEST 0043'),
    'items', jsonb_build_array(jsonb_build_object('product_id', v_rib, 'qty', 2), jsonb_build_object('product_id', v_chuck, 'qty', 1)));

  -- the kept plan (what a connection uses after its first runs)
  set local plan_cache_mode = force_generic_plan;
  q := app.quote_order(v_zero);     -- the old function stops here: division by zero
  assert jsonb_array_length(q -> 'lines') = 1, 'order of ₱0: one line: ' || (q -> 'lines')::text;
  x := q -> 'lines' -> 0;
  assert (x ->> 'line_total')::numeric = 0 and (x ->> 'order_disc')::numeric = 0 and (x ->> 'net')::numeric = 0,
    'order of ₱0: the line has no discount share and a net of 0: ' || x::text;
  assert (q ->> 'subtotal')::numeric = 0 and (q ->> 'total')::numeric = 0, 'order of ₱0 for pickup: total 0, got ' || (q ->> 'total');
  assert not exists (select 1 from jsonb_array_elements(q -> 'errors') e), 'order of ₱0: no error: ' || (q -> 'errors')::text;
  kept := app.quote_order(v_normal);
  assert not exists (select 1 from jsonb_array_elements(kept -> 'errors') e), 'normal order: no error: ' || (kept -> 'errors')::text;
  select e into x from jsonb_array_elements(kept -> 'lines') e where e ->> 'product_id' = v_rib::text;
  assert (x ->> 'order_disc')::numeric = 50, 'normal order: the paid line carries the whole discount of 50, got ' || (x ->> 'order_disc');
  select e into x from jsonb_array_elements(kept -> 'lines') e where e ->> 'product_id' = v_chuck::text;
  assert (x ->> 'order_disc')::numeric = 0 and (x ->> 'net')::numeric = 0, 'normal order: the ₱0 line carries none of it: ' || x::text;

  -- the same orders planned with the real values (the first runs): the same answers
  set local plan_cache_mode = force_custom_plan;
  fresh := app.quote_order(v_normal);
  assert fresh = kept, 'normal order: both ways of planning give the same answer';
  assert app.quote_order(v_zero) = q, 'order of ₱0: both ways of planning give the same answer';
end $$;
rollback;
select 'order of zero OK' as result;

-- =====================================================================
-- 0044 One key per save (0.11.2): app.save_keys, written by the app in the same step as each save.
--   Users: 01 Owner, 05 (another staff login).
--   The app's own steps are run here as the app runs them: write the key first ("on conflict do nothing"),
--   save, then store the answer. A second arrival with the same key finds the key, saves nothing, reads the answer.
-- =====================================================================
begin;
reset role;
select set_config('request.jwt.claims','',false);
select set_config('sf.acting_area','',false);
do $$ begin assert auth.uid() is null, 'set-up must run with no logged-in test user (guard, lesson L-029)'; end $$;
do $$ begin
  assert (select relrowsecurity from pg_class where oid = 'app.save_keys'::regclass), 'save_keys has row security on';
  assert (select count(*) = 3 from pg_policies where schemaname = 'app' and tablename = 'save_keys'), 'save_keys has its 3 rules (insert, read, update)';
  assert not has_table_privilege('authenticated', 'app.save_keys', 'delete'), 'a logged-in person cannot delete a key';
  assert not has_function_privilege('authenticated', 'app.job_clear_save_keys()', 'execute'), 'a logged-in person cannot run the clean-up';
  assert pg_get_functiondef('app.run_daily_jobs()'::regprocedure) like '%app.job_clear_save_keys()%', 'the nightly job clears old keys';
end $$;
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
do $$ declare k text := repeat('a', 64); got text; n int; begin
  -- first arrival: the key is free
  insert into app.save_keys (key) values (k) on conflict (key) do nothing returning key into got;
  assert got = k, 'first arrival: the key is written';
  assert (select user_id = auth.uid() and result is null from app.save_keys where key = k), 'the key belongs to the person who saves';
  update app.save_keys set result = '{"data": "T-0044", "auditId": 7}'::jsonb where key = k;
  -- second arrival of the same save: the key is taken, the first answer is read
  got := null;
  insert into app.save_keys (key) values (k) on conflict (key) do nothing returning key into got;
  assert got is null, 'second arrival: the key is taken, nothing is written';
  assert (select result ->> 'data' = 'T-0044' and (result ->> 'auditId')::int = 7 from app.save_keys where key = k), 'second arrival reads the first answer';
  assert (select count(*) = 1 from app.save_keys where key = k), 'one line per key';
  -- a key must look like a key
  begin insert into app.save_keys (key) values ('not a key'); assert false, 'a text that is no key must be refused';
  exception when check_violation then null; end;
  -- a person cannot write a key in another person's name
  begin insert into app.save_keys (key, user_id) values (repeat('b', 64), '00000000-0000-0000-0000-000000000005'); assert false, 'a key in another name must be refused';
  exception when insufficient_privilege then null; end;
  -- and cannot delete one
  begin delete from app.save_keys where key = k; assert false, 'deleting a key must be refused';
  exception when insufficient_privilege then null; end;
end $$;
-- another person sees and changes nothing of it
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000005"}',false);
do $$ declare k text := repeat('a', 64); n int; begin
  assert auth.uid() = '00000000-0000-0000-0000-000000000005', 'the second test user is set';
  assert not exists (select 1 from app.save_keys where key = k), 'another person cannot read the key';
  update app.save_keys set result = '{"data": "changed"}'::jsonb where key = k;
  get diagnostics n = row_count;
  assert n = 0, 'another person cannot change the key';
end $$;
-- the nightly clean-up removes keys older than 2 days and keeps the others
reset role;
select set_config('request.jwt.claims','',false);
do $$ declare n int; begin
  assert (select result ->> 'data' = 'T-0044' from app.save_keys where key = repeat('a', 64)), 'the key is unchanged';
  insert into app.save_keys (key, user_id, created_at) values (repeat('c', 64), '00000000-0000-0000-0000-000000000001', now() - interval '49 hours'),
                                                              (repeat('d', 64), '00000000-0000-0000-0000-000000000001', now() - interval '47 hours');
  n := app.job_clear_save_keys();
  assert n = 1, 'the clean-up removed 1 old key, got ' || n;
  assert not exists (select 1 from app.save_keys where key = repeat('c', 64)), 'the key of 49 hours ago is gone';
  assert (select count(*) = 2 from app.save_keys where key in (repeat('a', 64), repeat('d', 64))), 'the keys of today and of 47 hours ago stay';
end $$;
rollback;
select 'save keys OK' as result;

-- =====================================================================
-- 0045 Custom packaging (0.12.0): a customer's usual packaging and a change on one order.
--   Users: 01 Owner (the boss), 02 Office, 03 Warehouse, 30 customer login of Flow Cafe, 07 agent Maria.
--   Rules (Earvin, 2026-12-18): the boss and office staff change it; office changes wait for the boss, who
--   approves or rejects; while one waits the order is not packed; Start packing copies the packaging onto the
--   order and Mark Packed takes the stock from that copy. Counts are compared before and after (lesson L-047).
-- =====================================================================
begin;
reset role;
select set_config('request.jwt.claims','',false);
select set_config('sf.acting_area','',false);
do $$ begin assert auth.uid() is null, 'set-up must run with no logged-in test user (guard, lesson L-029)'; end $$;
update app.app_settings set value = '0' where key = 'min_order_amount';
-- since 0046 the usual packaging of an order line is the product's "when an order is packed" part: this block
-- tests that part, so the 3 materials of Rib Eye and Chuck are put there (the 0046 block tests the "when the meat is packed" part)
update app.product_packaging set stage = 'order' where product_id in (select id from app.products where sku in ('ST-RIBEYE', 'ST-CHUCK'));
do $$ begin
  assert (select status = 'approved' and deleted_at is null from app.customers where id = 'c0000000-0000-0000-0000-000000000030'),
    'set-up: the test customer must be approved';
  assert (select level = 4 from app.role_permissions where role_key = 'office' and module = 'orders' and deleted_at is null)
     and (select level = 4 from app.role_permissions where role_key = 'office' and module = 'customers' and deleted_at is null),
    'set-up: Office must be at level 4 for orders and customers (changes wait for the boss)';
  assert (select level = 3 from app.role_permissions where role_key = 'warehouse' and module = 'packing' and deleted_at is null),
    'set-up: Warehouse must pack (packing level 3)';
  assert (select count(*) = 3 from app.product_packaging pp join app.products p on p.id = pp.product_id
          where p.sku = 'ST-RIBEYE' and pp.deleted_at is null), 'set-up: ST-RIBEYE has a recipe of 3 materials';
  assert not has_function_privilege('authenticated', 'app.packaging_for(uuid, uuid, uuid)', 'execute'), 'the inner look-up cannot be called by a logged-in person';
  assert not has_table_privilege('authenticated', 'app.packaging_changes', 'insert')
     and not has_table_privilege('authenticated', 'app.packaging_changes', 'update'), 'nobody writes a packaging change directly';
end $$;

-- ---- each person counts their own notifications first (nobody reads another person's)
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
select set_config('sf.pk_boss_n', (select count(*) from app.notifications where user_id = auth.uid() and data ->> 'tk' in ('packaging_request_usual', 'packaging_request_order'))::text, false) is not null as boss_counted_0045;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
select set_config('sf.pk_office_n', (select count(*) from app.notifications where user_id = auth.uid() and data ->> 'tk' like 'packaging_%')::text, false) is not null as office_counted_0045;

-- ---- the office places two orders for Flow Cafe and asks for its usual packaging of Rib Eye
do $$
declare r jsonb; v jsonb; n_rows int;
  v_rib uuid := (select id from app.products where sku='ST-RIBEYE'); v_chuck uuid := (select id from app.products where sku='ST-CHUCK');
  v_vbl uuid := (select id from app.packaging_materials where code='VB-L'); v_box uuid := (select id from app.packaging_materials where code='BOX');
  v_ice uuid := (select id from app.packaging_materials where code='ICE');
  base jsonb := jsonb_build_object('customer_id','c0000000-0000-0000-0000-000000000030','delivery_method','pickup',
    'delivery_date', app.earliest_delivery_date()::text, 'payment_method','cod', 'confirm_now', true);
begin
  r := app.place_order(base || jsonb_build_object('items', jsonb_build_array(jsonb_build_object('product_id', v_rib, 'qty', 4))));
  assert (r ->> 'ok')::boolean, 'order A: ' || r::text;
  perform set_config('sf.pk_a', r ->> 'order_id', false);
  r := app.place_order(base || jsonb_build_object('items', jsonb_build_array(jsonb_build_object('product_id', v_rib, 'qty', 2), jsonb_build_object('product_id', v_chuck, 'qty', 1))));
  assert (r ->> 'ok')::boolean, 'order B: ' || r::text;
  perform set_config('sf.pk_b', r ->> 'order_id', false);

  v := app.item_packaging('c0000000-0000-0000-0000-000000000030', v_rib, current_setting('sf.pk_a')::uuid);
  assert v ->> 'source' = 'standard' and jsonb_array_length(v -> 'lines') = 3 and v -> 'pending_order' = 'null'::jsonb, 'at first: the standard recipe: ' || v::text;
  assert (select bool_and(x ? 'name' and x ? 'name_zh_hans') from jsonb_array_elements(v -> 'lines') x), 'each line carries the material names';

  -- refused lists: nothing is saved
  n_rows := (select count(*) from app.packaging_changes);
  for r in select * from jsonb_array_elements(jsonb_build_array(
      jsonb_build_object('l', jsonb_build_array(jsonb_build_object('material_id', v_vbl, 'amount', '1', 'per_packs', '1'), jsonb_build_object('material_id', v_vbl, 'amount', '2', 'per_packs', '1')), 'e', 'Each material can be listed only once.'),
      jsonb_build_object('l', jsonb_build_array(jsonb_build_object('material_id', v_vbl, 'amount', '0', 'per_packs', '1')), 'e', 'Enter an amount above 0 for each material.'),
      jsonb_build_object('l', jsonb_build_array(jsonb_build_object('material_id', v_vbl, 'amount', '', 'per_packs', '1')), 'e', 'Enter an amount above 0 for each material.'),
      jsonb_build_object('l', jsonb_build_array(jsonb_build_object('material_id', v_vbl, 'amount', '1', 'per_packs', '0')), 'e', 'Enter how many packs each material is for (1 or more).'),
      jsonb_build_object('l', jsonb_build_array(jsonb_build_object('material_id', v_vbl, 'amount', '1', 'per_packs', '1.5')), 'e', 'Enter how many packs each material is for (1 or more).'),
      jsonb_build_object('l', jsonb_build_array(jsonb_build_object('material_id', 'x', 'amount', '1', 'per_packs', '1')), 'e', 'Choose a packaging material for each line.'),
      jsonb_build_object('l', jsonb_build_array(jsonb_build_object('material_id', gen_random_uuid(), 'amount', '1', 'per_packs', '1')), 'e', 'Choose a packaging material for each line.'))) loop
    begin
      perform app.request_packaging('customer', 'c0000000-0000-0000-0000-000000000030', v_rib, null, false, r -> 'l', null);
      assert false, 'a wrong list was saved: ' || r::text;
    exception when raise_exception then assert sqlerrm = r ->> 'e', 'wrong message: ' || sqlerrm || ' for ' || r::text;
    end;
  end loop;
  begin
    perform app.request_packaging('customer', 'c0000000-0000-0000-0000-000000000030', v_rib, null, false, '[]', repeat('x', 501));
    assert false, 'a long note was saved';
  exception when raise_exception then assert sqlerrm = 'The packing note is too long (500 characters at most).', sqlerrm;
  end;
  assert (select count(*) from app.packaging_changes) = n_rows, 'a refused change saves nothing';

  -- the office asks for the customer's usual packaging: it waits, the boss is told
  r := to_jsonb(app.request_packaging('customer', 'c0000000-0000-0000-0000-000000000030', v_rib, null, false,
         jsonb_build_array(jsonb_build_object('material_id', v_vbl, 'amount', '1', 'per_packs', '1'), jsonb_build_object('material_id', v_box, 'amount', '1', 'per_packs', '20')),
         '  Big bags, carton per 20  '));
  assert r = '"waiting"', 'an office change waits: ' || r::text;
  v := app.item_packaging('c0000000-0000-0000-0000-000000000030', v_rib, null);
  assert v ->> 'source' = 'standard' and v -> 'pending_usual' ->> 'note' = 'Big bags, carton per 20' and jsonb_array_length(v -> 'pending_usual' -> 'lines') = 2,
    'while it waits the standard stays in use: ' || v::text;

  -- a one-order change on order A, sent twice (lost answer, second tap): one waiting row, the second content
  r := to_jsonb(app.request_packaging('order', null, v_rib, current_setting('sf.pk_a')::uuid, false,
         jsonb_build_array(jsonb_build_object('material_id', v_ice, 'amount', '2', 'per_packs', '1')), 'Two ice packs'));
  r := to_jsonb(app.request_packaging('order', null, v_rib, current_setting('sf.pk_a')::uuid, false,
         jsonb_build_array(jsonb_build_object('material_id', v_ice, 'amount', '3', 'per_packs', '1')), 'Three ice packs'));
  assert r = '"waiting"', r::text;
  assert (select count(*) = 1 from app.packaging_changes where order_id = current_setting('sf.pk_a')::uuid and status = 'pending'), 'one waiting change per order line';
  assert (select note = 'Three ice packs' from app.packaging_changes where order_id = current_setting('sf.pk_a')::uuid and status = 'pending'), 'the newer content is kept';
  begin
    perform app.request_packaging('order', null, v_chuck, current_setting('sf.pk_a')::uuid, false, '[]', null);
    assert false, 'a product not on the order was changed';
  exception when raise_exception then assert sqlerrm = 'This product is not on this order.', sqlerrm;
  end;
  -- the office cannot approve
  begin
    perform app.decide_packaging((select id from app.packaging_changes where order_id = current_setting('sf.pk_a')::uuid and status = 'pending'), true);
    assert false, 'the office approved a change';
  exception when raise_exception then assert sqlerrm = 'Only the boss can approve packaging changes.', sqlerrm;
  end;
  -- the office cannot start packing while it waits (B); order B waits too (the customer's usual one waits)
  begin
    perform app.set_order_status(current_setting('sf.pk_b')::uuid, 'packing');
    assert false, 'packing started while a change waits';
  exception when raise_exception then assert sqlerrm = 'The packaging waits for the boss. Do not pack yet.', sqlerrm;
  end;
end $$;

-- ---- the warehouse cannot change packaging and cannot start packing while a change waits
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003"}',false);
do $$ declare v_rib uuid := (select id from app.products where sku='ST-RIBEYE'); begin
  assert app.packaging_waiting(current_setting('sf.pk_a')::uuid), 'the packing screen can see that order A waits';
  begin
    perform app.set_order_status(current_setting('sf.pk_a')::uuid, 'packing');
    assert false, 'the warehouse started packing while a change waits';
  exception when raise_exception then assert sqlerrm = 'The packaging waits for the boss. Do not pack yet.', sqlerrm;
  end;
  begin
    perform app.request_packaging('order', null, v_rib, current_setting('sf.pk_a')::uuid, false, '[]', null);
    assert false, 'the warehouse changed packaging';
  exception when raise_exception then assert sqlerrm = 'Not allowed.', sqlerrm;
  end;
  assert (app.item_packaging('c0000000-0000-0000-0000-000000000030', v_rib, current_setting('sf.pk_a')::uuid) ->> 'source') = 'standard', 'the warehouse reads the packaging';
end $$;

-- ---- a customer and an agent see nothing
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000030"}',false);
do $$ begin
  assert (select count(*) = 0 from app.packaging_changes) and (select count(*) = 0 from app.order_packing_items), 'a customer reads no packaging rows';
  begin perform app.item_packaging('c0000000-0000-0000-0000-000000000030', (select id from app.products where sku='ST-RIBEYE'), null); assert false, 'customer read packaging';
  exception when raise_exception then assert sqlerrm = 'Not allowed.', sqlerrm; end;
  assert not app.packaging_waiting(current_setting('sf.pk_a')::uuid), 'a customer learns nothing';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000007"}',false);
do $$ begin
  assert (select count(*) = 0 from app.packaging_changes), 'an agent reads no packaging rows';
  begin perform app.request_packaging('customer', 'c0000000-0000-0000-0000-000000000030', (select id from app.products where sku='ST-RIBEYE'), null, true, null, null); assert false, 'agent changed packaging';
  exception when raise_exception then assert sqlerrm = 'Not allowed.', sqlerrm; end;
end $$;

-- ---- the boss approves both; the office is told; a double tap changes nothing more
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
do $$
declare v jsonb; v_o uuid; v_u uuid; v_rib uuid := (select id from app.products where sku='ST-RIBEYE');
begin
  -- the boss was told once for each change (the order change was sent twice: still one waiting row)
  assert (select count(*) from app.notifications where user_id = auth.uid() and data ->> 'tk' in ('packaging_request_usual', 'packaging_request_order'))
       = current_setting('sf.pk_boss_n')::int + 3, 'the boss is told of each office change (usual 1, order 2 sends)';
  assert (select bool_and(data -> 'v' ? 'pack_weight_g' and data -> 'v' ->> 'who' <> '') from app.notifications where user_id = auth.uid() and data ->> 'tk' like 'packaging_request_%'),
    'each names the product with its weight and who changed it';
  v_o := (select id from app.packaging_changes where order_id = current_setting('sf.pk_a')::uuid and status = 'pending');
  v_u := (select id from app.packaging_changes where kind = 'customer' and product_id = v_rib and status = 'pending');
  assert app.decide_packaging(v_o, true) = 'approved' and app.decide_packaging(v_u, true) = 'approved', 'the boss approves';
  assert app.decide_packaging(v_o, false) = 'approved', 'a second tap leaves the decision as it is';
  assert not app.packaging_waiting(current_setting('sf.pk_a')::uuid), 'nothing waits any more';
  v := app.item_packaging('c0000000-0000-0000-0000-000000000030', v_rib, current_setting('sf.pk_a')::uuid);
  assert v ->> 'source' = 'order' and v -> 'lines' -> 0 ->> 'amount' = '3' and v ->> 'note' = 'Three ice packs'
     and v -> 'change' ->> 'requested_by' is not null and v -> 'change' ->> 'decided_by' is not null, 'order A: this order''s packaging, who asked and who approved: ' || v::text;
  assert (app.item_packaging('c0000000-0000-0000-0000-000000000030', v_rib, current_setting('sf.pk_b')::uuid) ->> 'source') = 'customer', 'order B: the customer''s usual packaging';
  -- the boss's own change applies at once: order A back to the usual packaging
  assert app.request_packaging('order', null, v_rib, current_setting('sf.pk_a')::uuid, true, null, null) = 'applied', 'the boss''s change applies at once';
  assert (app.item_packaging('c0000000-0000-0000-0000-000000000030', v_rib, current_setting('sf.pk_a')::uuid) ->> 'source') = 'customer', 'order A: back to the usual packaging';
end $$;

-- ---- Start packing copies the packaging; later changes do not reach an order being packed (A)
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003"}',false);
do $$
declare v_a uuid := current_setting('sf.pk_a')::uuid;
  v_vbl uuid := (select id from app.packaging_materials where code='VB-L'); v_box uuid := (select id from app.packaging_materials where code='BOX');
begin
  perform app.set_order_status(v_a, 'packing');
  assert (select count(*) = 2 from app.order_packing_checks where order_id = v_a and check_type = 'material' and deleted_at is null), 'two materials to tick';
  assert (select required_qty = 4 from app.order_packing_checks where order_id = v_a and material_id = v_vbl and deleted_at is null), '1 large bag per pack: 4';
  assert (select required_qty = 1 from app.order_packing_checks where order_id = v_a and material_id = v_box and deleted_at is null), '1 carton per 20 packs: 1 for 4 packs';
  assert (select source = 'customer' and note = 'Big bags, carton per 20' from app.order_packing_items where order_id = v_a and deleted_at is null), 'where it came from and its note are kept';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
do $$ declare v_rib uuid := (select id from app.products where sku='ST-RIBEYE'); begin
  assert app.request_packaging('customer', 'c0000000-0000-0000-0000-000000000030', v_rib, null, true, null, null) = 'applied', 'the boss sets the customer back to standard';
  begin
    perform app.request_packaging('order', null, v_rib, current_setting('sf.pk_a')::uuid, true, null, null);
    assert false, 'an order being packed was changed';
  exception when raise_exception then assert sqlerrm = 'This order is already being packed. The packaging can no longer be changed.', sqlerrm;
  end;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003"}',false);
do $$
declare v_a uuid := current_setting('sf.pk_a')::uuid; v_item uuid;
  v_vbl uuid := (select id from app.packaging_materials where code='VB-L'); v_box uuid := (select id from app.packaging_materials where code='BOX');
  v_vbm uuid := (select id from app.packaging_materials where code='VB-M');
begin
  assert (select count(*) = 2 from app.order_packing_checks where order_id = v_a and check_type = 'material' and deleted_at is null), 'the copied list did not change';
  perform app.toggle_packing_check(id, true) from app.order_packing_checks where order_id = v_a and deleted_at is null;
  v_item := (select id from app.order_items where order_id = v_a and deleted_at is null);
  perform app.mark_packed(v_a, null, jsonb_build_object(v_item::text, 3), true);   -- 3 packed of 4
  assert (select -sum(qty) from app.stock_movements where order_id = v_a and material_id = v_vbl) = 3, 'stock: 3 large bags for 3 packed';
  assert (select -sum(qty) from app.stock_movements where order_id = v_a and material_id = v_box) = 1, 'stock: 1 carton';
  assert not exists (select 1 from app.stock_movements where order_id = v_a and material_id = v_vbm), 'stock: nothing from the recipe the order did not use';
end $$;

-- ---- order B: the customer is on standard again; a line packed as 0 takes no packaging stock
do $$
declare v_b uuid := current_setting('sf.pk_b')::uuid; v_chuck uuid := (select id from app.products where sku='ST-CHUCK'); v_item uuid;
begin
  perform app.set_order_status(v_b, 'packing');
  assert (select count(*) = 6 from app.order_packing_checks where order_id = v_b and check_type = 'material' and deleted_at is null), 'order B: the two recipes (3 + 3)';
  assert (select count(*) = 2 and bool_and(source = 'standard') from app.order_packing_items where order_id = v_b and deleted_at is null), 'order B: standard';
  perform app.toggle_packing_check(id, true) from app.order_packing_checks where order_id = v_b and deleted_at is null;
  v_item := (select id from app.order_items where order_id = v_b and product_id = v_chuck and deleted_at is null);
  perform app.mark_packed(v_b, null, jsonb_build_object(v_item::text, 0), true);   -- before 0045: refused (a stock movement of 0)
  assert (select count(*) = 3 from app.stock_movements where order_id = v_b and item_type = 'material'), 'order B: only the Rib Eye packaging was taken';
end $$;

-- ---- a rejected change leaves the packaging as it is; the boss's own change closes a waiting one
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$ declare v_chuck uuid := (select id from app.products where sku='ST-CHUCK'); v_ice uuid := (select id from app.packaging_materials where code='ICE'); begin
  assert app.request_packaging('customer', 'c0000000-0000-0000-0000-000000000030', v_chuck, null, false,
    jsonb_build_array(jsonb_build_object('material_id', v_ice, 'amount', '1', 'per_packs', '1')), null) = 'waiting', 'office asks again';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
do $$ declare v_chuck uuid := (select id from app.products where sku='ST-CHUCK'); v_id uuid; begin
  v_id := (select id from app.packaging_changes where kind = 'customer' and product_id = v_chuck and status = 'pending');
  assert app.decide_packaging(v_id, false) = 'rejected', 'the boss rejects';
  assert (app.item_packaging('c0000000-0000-0000-0000-000000000030', v_chuck, null) ->> 'source') = 'standard', 'rejected: still standard';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
do $$ begin
  -- the office was told of each decision: 2 approved, 1 rejected (the boss's own changes tell nobody)
  assert (select count(*) from app.notifications where user_id = auth.uid() and data ->> 'tk' like 'packaging_%') = current_setting('sf.pk_office_n')::int + 3,
    'the office is told of each decision';
  assert (select count(*) from app.notifications where user_id = auth.uid() and data ->> 'tk' = 'packaging_rejected_usual') >= 1, 'including the rejected one';
end $$;
select app.request_packaging('customer', 'c0000000-0000-0000-0000-000000000030', (select id from app.products where sku='ST-CHUCK'), null, true, null, null) = 'waiting' as office_waits_0045;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
do $$ declare v_chuck uuid := (select id from app.products where sku='ST-CHUCK'); v_lbl uuid := (select id from app.packaging_materials where code='LBL'); v jsonb; begin
  assert app.request_packaging('customer', 'c0000000-0000-0000-0000-000000000030', v_chuck, null, false,
    jsonb_build_array(jsonb_build_object('material_id', v_lbl, 'amount', '2', 'per_packs', '1')), 'Two labels') = 'applied', 'the boss saves his own';
  assert (select count(*) = 0 from app.packaging_changes where kind = 'customer' and product_id = v_chuck and status = 'pending'), 'the waiting one is closed';
  v := app.item_packaging('c0000000-0000-0000-0000-000000000030', v_chuck, null);
  assert v ->> 'source' = 'customer' and v ->> 'note' = 'Two labels', v::text;
end $$;
rollback;
select 'custom packaging OK' as result;

-- 0031 guard: every database function that makes a notification gives each call a text key ('tk')
do $$ declare r record; begin
  for r in select p.proname, (length(p.prosrc) - length(replace(p.prosrc, 'app.notify', ''))) / 10 as calls,
                  (length(p.prosrc) - length(replace(p.prosrc, '''tk'', ', ''))) / 6 as keys
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'app' and p.prosrc like '%app.notify%'
             and p.proname not in ('notify', 'notify_staff', 'notify_customer', 'notify_agent', 'notify_staff_once') loop
    assert r.calls = r.keys, format('%s makes %s notifications but gives %s text keys', r.proname, r.calls, r.keys);
  end loop;
end $$;
select 'notify texts OK' as result;

-- =====================================================================
-- 0046 Pack meat (0.13.0): raw kg in, packs made with their packaging in one step, boss-only raw price
-- =====================================================================
begin;
reset role;
select set_config('request.jwt.claims','',false);
select set_config('sf.acting_area','',false);
do $$ begin assert auth.uid() is null, 'set-up must run with no logged-in test user (guard, lesson L-029)'; end $$;
-- set-up: a raw item; Rib Eye is cut from it, weighs 180 g, and its 3 materials (+ one new bag nobody has yet) are used at packing
insert into app.raw_items (id, code, name, kind, low_stock_level) values ('e0000000-0000-0000-0000-000000000046', 'T46-RIB', 'Rib Eye (raw)', 'meat', 0);
update app.products set raw_item_id = 'e0000000-0000-0000-0000-000000000046', pack_weight_g = 180 where sku = 'ST-RIBEYE';
update app.products set raw_item_id = 'e0000000-0000-0000-0000-000000000046', pack_weight_g = null where sku = 'ST-STRIP';
update app.products set raw_item_id = 'e0000000-0000-0000-0000-000000000046', pack_weight_g = 150 where sku = 'ST-TOPBL';
update app.product_packaging set stage = 'order' where product_id = (select id from app.products where sku = 'ST-TOPBL');
insert into app.packaging_materials (id, code, name) values ('e1000000-0000-0000-0000-000000000046', 'T46-BAG', 'Outer bag');
insert into app.product_packaging (product_id, material_id, qty_per_unit) values ((select id from app.products where sku = 'ST-RIBEYE'), 'e1000000-0000-0000-0000-000000000046', 1);
do $$ begin
  assert (select count(*) = 4 from app.product_packaging pp join app.products p on p.id = pp.product_id
          where p.sku = 'ST-RIBEYE' and pp.stage = 'pack' and pp.deleted_at is null), 'set-up: Rib Eye has 4 materials used at packing';
  assert (select level = 3 from app.role_permissions where role_key = 'office' and module = 'inventory' and deleted_at is null), 'office inventory is 3 (same as the warehouse)';
  assert not has_table_privilege('authenticated', 'app.stock_movements', 'insert') and not has_table_privilege('authenticated', 'app.batches', 'insert'),
    'nobody writes stock directly';
  assert not has_table_privilege('authenticated', 'app.pack_runs', 'insert') and not has_table_privilege('authenticated', 'app.raw_batch_costs', 'insert'),
    'pack runs and raw prices are written only by their functions';
  -- packing-time items are no longer taken when an order is packed: the packs are sealed already
  assert (app.packaging_for('c0000000-0000-0000-0000-000000000001', (select id from app.products where sku = 'ST-RIBEYE'), null) -> 'lines') = '[]'::jsonb,
    'the usual packaging of an order line is the order part only';
end $$;

set role authenticated;
-- the warehouse counts its own alerts first
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003"}',false);
select set_config('sf.pm_alerts', (select count(*) from app.notifications where user_id = auth.uid() and data ->> 'tk' in ('low_stock_raw', 'batch_expiring')
  and (data -> 'v' ->> 'name') = 'Rib Eye (raw)')::text, false) is not null as ware_counted_0046;
do $$
declare v_raw uuid := 'e0000000-0000-0000-0000-000000000046'; v_rib uuid := (select id from app.products where sku = 'ST-RIBEYE');
  v_bag uuid := 'e1000000-0000-0000-0000-000000000046'; v_rb uuid; v_run uuid; r app.pack_runs; v_prod numeric; v_mat jsonb; v_bad text;
begin
  -- nobody writes a stock row directly (ready packs at Stock in: the 0047 block); raw in kg is stocked in
  begin insert into app.stock_movements (item_type, product_id, qty, kind) values ('product', v_rib, 5, 'stock_in'); v_bad := 'a direct stock row was saved';
  exception when insufficient_privilege then null; end;
  assert v_bad is null, v_bad;
  v_rb := app.stock_in('raw', v_raw, 'T46-RAW1', current_date, current_date + 5, 'freezer_1', 20.5, 'supplier A');
  assert app.raw_stock(v_raw) = 20.5, 'raw stock 20.5 kg';
  perform set_config('sf.pm_rb', v_rb::text, false);
  perform app.stock_in('material', m.id, 'T46-' || m.code, current_date, null, 'shelf', 200) from app.packaging_materials m where m.code in ('VB-M', 'LBL', 'STK-FRZ');
  -- the new bag is not in stock: nothing is packed, and the screen is told which material
  begin perform app.pack_meat(v_rb, v_rib, 10, 52, 0.3, null, current_date, current_date + 90, 'freezer_1'); v_bad := 'packed without the bag';
  exception when raise_exception then assert sqlerrm = 'Not enough packaging in stock: T46-BAG.', sqlerrm; end;
  assert v_bad is null, v_bad;
  assert app.raw_stock(v_raw) = 20.5 and not exists (select 1 from app.pack_runs), 'a refused packing saved nothing';
  perform app.stock_in('material', v_bag, 'T46-BAG1', current_date, null, 'shelf', 100);
  -- before: packs of Rib Eye and each material
  v_prod := app.product_stock(v_rib);
  select jsonb_object_agg(m.code, app.material_stock(m.id)) into v_mat from app.packaging_materials m where m.code in ('VB-M', 'LBL', 'STK-FRZ', 'T46-BAG');
  v_run := app.pack_meat(v_rb, v_rib, 10, 52, 0.3, null, current_date, current_date + 90, 'freezer_2', 'first run');
  select * into r from app.pack_runs where id = v_run;
  assert r.packed_kg = 9.360 and r.waste_kg = 0.300 and r.back_kg = 0.340 and r.weight_taken_kg = 10 and r.pack_weight_g = 180, row_to_json(r)::text;
  assert r.run_no = 'PK-' || to_char(app.today(), 'YYMMDD') || '-1', r.run_no;
  assert (select batch_no = 'P-ST-RIBEYE-' || to_char(current_date, 'YYMMDD') || '-1' and expiry_date = current_date + 90 and location = 'freezer_2'
          from app.batches where id = r.batch_id), 'the packs batch: number made, expiry and place as typed';
  assert app.product_stock(v_rib) = v_prod + 52, 'packs in: 52';
  assert app.raw_stock(v_raw) = 20.5 - 9.36 - 0.3, 'raw out: 9.360 kg packed + 0.300 kg waste; the 0.340 kg left over stays';
  assert (select bool_and(app.material_stock(m.id) = (v_mat ->> m.code)::numeric - 52) from app.packaging_materials m where m.code in ('VB-M', 'LBL', 'STK-FRZ', 'T46-BAG')),
    'packaging out: 52 of each of the 4 materials';
  assert (select count(*) from app.stock_movements where pack_run_id = v_run) = 7, 'one save: raw packed, raw waste, packs, 4 materials';
  assert (select kind = 'spoilage' and qty = -0.3 from app.stock_movements where pack_run_id = v_run and item_type = 'raw' and kind <> 'packed'), 'the waste is spoilage of the raw item';
  -- refusals (each one saves nothing)
  begin perform app.pack_meat(v_rb, v_rib, 5, 28, 0, null, current_date, current_date + 90, 'freezer_1'); v_bad := 'more packs than the weight';
  exception when raise_exception then assert sqlerrm = 'The packs and the waste weigh more than the weight taken out.', sqlerrm; end;
  begin perform app.pack_meat(v_rb, v_rib, 11, 1, 0, null, current_date, current_date + 90, 'freezer_1'); v_bad := 'more than the raw batch has';
  exception when raise_exception then assert sqlerrm = 'Only 10.840 kg is left in this raw batch.', sqlerrm; end;
  begin perform app.pack_meat(v_rb, v_rib, 1, 1, 0, null, current_date, null, 'freezer_1'); v_bad := 'no expiry';
  exception when raise_exception then assert sqlerrm = 'Enter the expiry date of the packs.', sqlerrm; end;
  begin perform app.pack_meat(v_rb, v_rib, 1, 1, 0, null, current_date, current_date - 1, 'freezer_1'); v_bad := 'expiry before packing';
  exception when raise_exception then assert sqlerrm = 'The expiry date cannot be before the packing date.', sqlerrm; end;
  begin perform app.pack_meat(v_rb, v_rib, 1, 0, 0, null, current_date, current_date + 9, 'freezer_1'); v_bad := '0 packs';
  exception when raise_exception then assert sqlerrm = 'Enter the packs made (1 or more).', sqlerrm; end;
  begin perform app.pack_meat(v_rb, v_rib, 0, 1, 0, null, current_date, current_date + 9, 'freezer_1'); v_bad := '0 kg';
  exception when raise_exception then assert sqlerrm = 'Enter the weight taken out (more than 0 kg).', sqlerrm; end;
  begin perform app.pack_meat(v_rb, v_rib, 1, 1, -0.1, null, current_date, current_date + 9, 'freezer_1'); v_bad := 'waste below 0';
  exception when raise_exception then assert sqlerrm = 'The waste cannot be below 0.', sqlerrm; end;
  begin perform app.pack_meat(v_rb, (select id from app.products where sku = 'ST-CHUCK'), 1, 1, 0, null, current_date, current_date + 9, 'freezer_1'); v_bad := 'a product cut from something else';
  exception when raise_exception then assert sqlerrm = 'This product is not cut from that raw meat or sauce.', sqlerrm; end;
  begin perform app.pack_meat(v_rb, (select id from app.products where sku = 'ST-STRIP'), 1, 1, 0, null, current_date, current_date + 9, 'freezer_1'); v_bad := 'no pack weight';
  exception when raise_exception then assert sqlerrm = 'This product has no pack weight. Add it on the product page first.', sqlerrm; end;
  begin perform app.pack_meat(v_rb, (select id from app.products where sku = 'ST-TOPBL'), 1, 1, 0, null, current_date, current_date + 9, 'freezer_1'); v_bad := 'no packing-time packaging';
  exception when raise_exception then assert sqlerrm = 'This product has no packaging for packing. Add it on the product page first.', sqlerrm; end;
  begin perform app.pack_meat((select id from app.batches where batch_no = 'T46-BAG1'), v_rib, 1, 1, 0, null, current_date, current_date + 9, 'freezer_1'); v_bad := 'a packaging batch as raw';
  exception when raise_exception then assert sqlerrm = 'Choose a raw meat or sauce batch.', sqlerrm; end;
  assert v_bad is null, v_bad;
  assert (select count(*) from app.pack_runs) = 1 and app.raw_stock(v_raw) = 10.84, 'the refusals saved nothing';
  -- exactly all of it: packs + waste = weight taken, nothing left over (the "0" case)
  v_run := app.pack_meat(v_rb, v_rib, 1.8, 10, 0, 'MY-BATCH', current_date, current_date, 'freezer_1');
  select * into r from app.pack_runs where id = v_run;
  assert r.back_kg = 0 and r.waste_kg = 0 and r.run_no like 'PK-%-2', row_to_json(r)::text;
  assert (select batch_no from app.batches where id = r.batch_id) = 'MY-BATCH', 'a typed batch number is kept';
  assert not exists (select 1 from app.stock_movements where pack_run_id = v_run and kind = 'spoilage'), 'no waste row for 0 waste';
  -- the warehouse never sees or sets the raw price
  begin perform app.set_raw_cost(v_rb, 350); v_bad := 'the warehouse set the raw price';
  exception when raise_exception then assert sqlerrm = 'Only the boss can enter the price of raw meat.', sqlerrm; end;
  assert v_bad is null, v_bad;
  -- raw stock can be adjusted and counted
  perform app.adjust_stock('raw', v_raw, v_rb, -0.04, 'adjustment', 'scale check');
  assert app.raw_stock(v_raw) = 9.0, 'raw adjusted to 9.000 kg';
  assert (select count(*) >= 1 from app.pack_runs), 'the warehouse reads pack runs';
end $$;
-- the office packs too (same stock rights as the warehouse)
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000002"}',false);
select app.pack_meat(current_setting('sf.pm_rb')::uuid, (select id from app.products where sku = 'ST-RIBEYE'), 0.18, 1, 0, null, current_date, current_date + 30, 'freezer_1') is not null as office_packs_0046;
-- a driver and a customer cannot
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000004"}',false);
do $$ declare v_bad text; begin
  begin perform app.pack_meat(current_setting('sf.pm_rb')::uuid, (select id from app.products where sku = 'ST-RIBEYE'), 0.18, 1, 0, null, current_date, current_date + 30, 'freezer_1'); v_bad := 'a driver packed';
  exception when raise_exception then assert sqlerrm = 'Not allowed.', sqlerrm; end;
  assert v_bad is null, v_bad;
  assert not exists (select 1 from app.pack_runs), 'a driver reads no pack runs';
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000005"}',false);
do $$ begin
  assert not exists (select 1 from app.pack_runs) and not exists (select 1 from app.raw_items), 'a customer reads no pack runs and no raw items';
end $$;
-- the boss sets the price; only he reads it; his reports value raw stock and packing waste with it
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
do $$ declare v jsonb; begin
  perform app.set_raw_cost(current_setting('sf.pm_rb')::uuid, 350);
  perform app.set_raw_cost(current_setting('sf.pm_rb')::uuid, 360);   -- changed: one row, the new price
  assert (select count(*) = 1 and min(cost_per_kg) = 360 from app.raw_batch_costs), 'the boss reads his price';
  v := app.report('stock', current_date, current_date);
  assert exists (select 1 from jsonb_array_elements(v) e where e ->> 'type' = 'raw' and e ->> 'code' = 'T46-RIB'
                 and (e ->> 'qty')::numeric = 8.82 and e ->> 'unit' = 'kg' and (e ->> 'stock_value')::numeric = 8.82 * 360), v::text;
  v := app.report('spoilage', current_date, current_date);
  assert exists (select 1 from jsonb_array_elements(v) e where e ->> 'item' = 'Rib Eye (raw)' and e ->> 'reason' like 'PK-%'
                 and e ->> 'unit' = 'kg' and (e ->> 'value')::numeric = 0.3 * 360), v::text;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003"}',false);
do $$ declare v jsonb; begin
  assert not exists (select 1 from app.raw_batch_costs), 'the warehouse reads no raw price';
  v := app.dashboard();
  assert not exists (select 1 from jsonb_array_elements(v -> 'low_stock') e where e ->> 'type' = 'raw'), 'no raw low stock yet (no level set)';
  assert exists (select 1 from jsonb_array_elements(v -> 'expiring') e where e ->> 'batch_no' = 'T46-RAW1' and (e ->> 'raw')::boolean), 'the raw batch expiring in 5 days is on the home page';
end $$;
-- raw low stock and the expiring raw batch reach the warehouse as alerts (text keys, built in each language by the app)
reset role;
update app.raw_items set low_stock_level = 10 where id = 'e0000000-0000-0000-0000-000000000046';
select app.job_stock_alerts();
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000003"}',false);
do $$ declare v jsonb; begin
  assert (select count(*) from app.notifications where user_id = auth.uid() and data ->> 'tk' in ('low_stock_raw', 'batch_expiring')
          and (data -> 'v' ->> 'name') = 'Rib Eye (raw)') = current_setting('sf.pm_alerts')::int + 2, 'one low raw stock alert and one expiring raw batch alert';
  assert (select count(*) = 1 from app.notifications where user_id = auth.uid() and data ->> 'tk' = 'low_stock_raw'
          and (data -> 'v' ->> 'name') = 'Rib Eye (raw)'), 'the low raw stock alert has its own text key';
  v := app.dashboard();
  assert exists (select 1 from jsonb_array_elements(v -> 'low_stock') e where e ->> 'type' = 'raw' and (e ->> 'qty')::numeric = 8.82), v::text;
  -- a stock count lists the raw batch, and the boss's approval posts the difference
  perform set_config('sf.pm_count', app.create_stock_count('T46')::text, false);
  assert (select system_qty = 8.82 from app.stock_count_lines where count_id = current_setting('sf.pm_count')::uuid and item_type = 'raw'
          and batch_id = current_setting('sf.pm_rb')::uuid), 'the count lists the raw batch with 8.820 kg';
  update app.stock_count_lines set counted_qty = 8.5 where count_id = current_setting('sf.pm_count')::uuid and item_type = 'raw' and batch_id = current_setting('sf.pm_rb')::uuid;
end $$;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000001"}',false);
select app.approve_stock_count(current_setting('sf.pm_count')::uuid) is null as count_approved_0046;
do $$ begin assert app.raw_stock('e0000000-0000-0000-0000-000000000046') = 8.5, 'the count set raw stock to 8.500 kg'; end $$;
rollback;
select 'pack meat OK' as result;

-- =====================================================================
-- 0047 Ready packs at Stock in: whole packs, no packaging taken, no approval; boss, office and warehouse.
-- =====================================================================
begin;
reset role;
select set_config('request.jwt.claims','',false);
select set_config('sf.acting_area','',false);
do $$ begin assert auth.uid() is null, 'set-up must run with no logged-in test user (guard, lesson L-029)'; end $$;
-- before: packs of Rib Eye, its batches, movements and runs, and every material's stock
select set_config('sf.rp_before', jsonb_build_object(
  'packs', app.product_stock(p.id),
  'batches', (select count(*) from app.batches b where b.product_id = p.id),
  'moves', (select count(*) from app.stock_movements m where m.product_id = p.id),
  'runs', (select count(*) from app.pack_runs r where r.product_id = p.id),
  'mats', (select jsonb_object_agg(m.code, app.material_stock(m.id)) from app.packaging_materials m))::text, false) is not null as counted_0047,
  set_config('sf.rp_rib', p.id::text, false) is not null as rib_0047
from app.products p where p.sku = 'ST-RIBEYE';
set role authenticated;
do $$
declare v_rib uuid := current_setting('sf.rp_rib')::uuid; v_bad text; v_b uuid; u text;  -- read at set-up: with no login set, products are hidden
begin
  -- the warehouse and the office stock in ready packs; the boss can (inventory level 2)
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000003"}', false);
  v_b := app.stock_in('product', v_rib, 'T47-OLD', current_date - 3, current_date + 60, 'freezer_2', 5, 'packed by hand before the app');
  assert (select item_type = 'product' and product_id = v_rib and received_qty = 5 and batch_no = 'T47-OLD' and location = 'freezer_2'
          and expiry_date = current_date + 60 from app.batches where id = v_b), 'the ready packs are their own batch';
  assert (select count(*) = 1 from app.stock_movements where batch_id = v_b and kind = 'stock_in' and qty = 5 and status = 'posted'
          and pack_run_id is null), 'one posted stock-in movement, not a packing';
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-000000000002"}', false);
  perform app.stock_in('product', v_rib, 'T47-BOUGHT', current_date, null, 'freezer_1', 3);
  -- refusals: whole packs only, 0, a product that is not there; driver and customer may not
  foreach u in array array['00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000002'] loop
    perform set_config('request.jwt.claims', '{"sub":"' || u || '"}', false);
    begin perform app.stock_in('product', v_rib, 'T47-X', current_date, null, 'freezer_1', 2.5); v_bad := 'half a pack was stocked in';
    exception when raise_exception then assert sqlerrm = 'Enter whole packs (1 or more).', sqlerrm; end;
    assert v_bad is null, v_bad;
    begin perform app.stock_in('product', v_rib, 'T47-X', current_date, null, 'freezer_1', 0); v_bad := '0 packs were stocked in';
    exception when raise_exception then assert sqlerrm = 'Quantity must be more than 0.', sqlerrm; end;
    assert v_bad is null, v_bad;
    begin perform app.stock_in('product', gen_random_uuid(), 'T47-X', current_date, null, 'freezer_1', 1); v_bad := 'an unknown product was stocked in';
    exception when raise_exception then assert sqlerrm = 'Product not found.', sqlerrm; end;
    assert v_bad is null, v_bad;
  end loop;
  foreach u in array array['00000000-0000-0000-0000-000000000004', '00000000-0000-0000-0000-000000000005'] loop
    perform set_config('request.jwt.claims', '{"sub":"' || u || '"}', false);
    begin perform app.stock_in('product', v_rib, 'T47-X', current_date, null, 'freezer_1', 1); v_bad := 'stocked in by ' || u;
    exception when raise_exception then assert sqlerrm = 'Not allowed.', sqlerrm; end;
    assert v_bad is null, v_bad;
  end loop;
end $$;
reset role;
select set_config('request.jwt.claims','',false);
-- after: exactly 8 packs, 2 batches and 2 movements more; no packing run; no material changed
do $$
declare b jsonb := current_setting('sf.rp_before')::jsonb; v_rib uuid := (select id from app.products where sku = 'ST-RIBEYE');
begin
  assert app.product_stock(v_rib) = (b ->> 'packs')::numeric + 8, 'Rib Eye has exactly 8 packs more: ' || app.product_stock(v_rib) || ' after ' || (b ->> 'packs');
  assert (select count(*) from app.batches where product_id = v_rib) = (b ->> 'batches')::int + 2, 'exactly 2 new batches';
  assert (select count(*) from app.stock_movements where product_id = v_rib) = (b ->> 'moves')::int + 2, 'exactly 2 new movements';
  assert (select count(*) from app.pack_runs where product_id = v_rib) = (b ->> 'runs')::int, 'no packing run';
  assert (select jsonb_object_agg(m.code, app.material_stock(m.id)) from app.packaging_materials m) = b -> 'mats', 'no packaging was taken';
end $$;
rollback;
select 'ready packs OK' as result;

-- =====================================================================
-- 0033 No Admin role; "Office / sales staff" is now "Office staff".
-- =====================================================================
do $$ begin
  assert (select deleted_at is not null and not active from app.roles where key = 'admin'), 'the Admin role is removed';
  assert not exists (select 1 from app.roles where deleted_at is null and key = 'admin'), 'no list shows the Admin role';
  assert not exists (select 1 from app.role_permissions where role_key = 'admin' and deleted_at is null)
     and not exists (select 1 from app.field_visibility where role_key = 'admin' and deleted_at is null), 'the Admin access rows are removed';
  assert (select name = 'Office staff' from app.roles where key = 'office'), 'the Office role is named Office staff';
end $$;
select 'roles cleanup OK' as result;
