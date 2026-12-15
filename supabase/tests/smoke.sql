-- Smoke run of the main flow (local test DB only)
\set ON_ERROR_STOP 1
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
select app.stock_in('product', :'ribeye', 'B1', current_date, current_date+10, 'freezer_1', 50) is not null as stocked;
select app.stock_in('product', :'ribeye', 'B0', current_date, current_date+5, 'freezer_2', 3) is not null as stocked2;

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
select 'flow fixes OK' as result;
