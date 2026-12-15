-- 0031: notifications in each person's own language (Earvin, 2026-12-15: "notification title is not in mandarin").
-- Before: the database wrote every title in English and the app showed that text as is.
-- Now: each notification also saves a text key (data.tk), its values (data.v) and body parts (data.b);
-- the app writes the title and body from messages/<language>/notify.json (bell and phone alerts).
-- The English title and body are still saved (history, and the text for anything without a key).
-- Only the notify calls change; the rest of each function is its current version, unchanged.

-- notify_staff_once gets the same values (one more argument)
drop function app.notify_staff_once(text, text, text, text, text);
create function app.notify_staff_once(p_module text, p_kind text, p_key text, p_title text, p_link text,
  p_data jsonb default '{}'::jsonb) returns void
language plpgsql security definer set search_path = app, public as $$
begin
  if exists (select 1 from app.notifications where kind = p_kind and data ->> 'key' = p_key
             and created_at > now() - interval '20 hours') then return; end if;
  perform app.notify_staff(p_module, 1::smallint, p_kind, p_title, null, p_link, jsonb_build_object('key', p_key) || coalesce(p_data, '{}'::jsonb));
end $$;
revoke execute on function app.notify_staff_once(text, text, text, text, text, jsonb) from public, authenticated;

-- agent_add_customer
CREATE OR REPLACE FUNCTION app.agent_add_customer(p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare
  a app.agents := app.agent_me();
  v_name text := nullif(btrim(p ->> 'name'), '');
  v_contact text := nullif(btrim(p ->> 'contact_person'), '');
  v_phone text := nullif(btrim(p ->> 'phone'), '');
  v_email text := nullif(lower(btrim(p ->> 'email')), '');
  v_address text := nullif(btrim(p ->> 'address'), '');
  v_type text := coalesce(nullif(btrim(p ->> 'business_type'), ''), 'restaurant');
  v_id uuid;
begin
  if a.id is null or a.portal_locked_at is not null then
    raise exception 'Only an agent can add a customer.' using errcode = 'P0001';
  end if;
  if a.status <> 'active' or not a.referral_active or app.field('ag_act_refer') <> 'on' then
    raise exception 'Your agent account cannot add customers. Please contact Sunny Foods.' using errcode = 'P0001';
  end if;
  if v_name is null then raise exception 'Enter the business name.' using errcode = 'P0001'; end if;
  if v_contact is null then raise exception 'Enter the contact person.' using errcode = 'P0001'; end if;
  if v_phone is null then raise exception 'Enter the phone number.' using errcode = 'P0001'; end if;
  if v_address is null then raise exception 'Enter the delivery address.' using errcode = 'P0001'; end if;
  if v_email is not null and v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'The email address is not complete.' using errcode = 'P0001';
  end if;
  if v_type not in ('restaurant', 'cafe', 'retailer', 'distributor', 'private_label', 'other') then
    raise exception 'Choose the business type.' using errcode = 'P0001';
  end if;
  if length(v_name) > 200 or length(v_contact) > 200 or length(v_phone) > 50 or length(coalesce(v_email, '')) > 200 or length(v_address) > 500 then
    raise exception 'One of the details is too long.' using errcode = 'P0001';
  end if;
  -- the same customer twice (also a double tap): one agent cannot add the same business name again
  perform pg_advisory_xact_lock(hashtext('agent_add_customer:' || a.id::text));
  if exists (select 1 from app.customers c join app.agent_customers ac on ac.customer_id = c.id and ac.deleted_at is null
             where ac.agent_id = a.id and c.deleted_at is null and c.status in ('pending', 'approved')
               and lower(btrim(c.name)) = lower(v_name)) then
    raise exception 'You already have a customer with this name.' using errcode = 'P0001';
  end if;

  insert into app.customers (name, business_type, contact_person, phone, email, address, status, agent_id, referral_code_used)
    values (v_name, v_type, v_contact, v_phone, v_email, v_address, 'pending', a.id, a.referral_code)
    returning id into v_id;
  insert into app.customer_addresses (customer_id, label, address, is_default) values (v_id, 'Main', v_address, true);
  insert into app.agent_customers (agent_id, customer_id, source, note)
    values (a.id, v_id, 'referral', 'Added by the agent in the agent app');
  perform app.notify_staff('customers', 3::smallint, 'new_customer',
    'New customer added by agent ' || a.name || ': ' || v_name, v_contact, '/customers/' || v_id,
    jsonb_build_object('customer_id', v_id, 'agent_id', a.id, 'tk', 'new_customer', 'v', jsonb_build_object('agent', a.name, 'customer', v_name)));
  return v_id;
end $function$
;

-- agent_update_customer
CREATE OR REPLACE FUNCTION app.agent_update_customer(p_customer uuid, p jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare
  a app.agents := app.agent_me();
  v_lvl text := app.field('ag_customer');
  c app.customers;
  v_contact_ok boolean;
  v_address_ok boolean;
  v_name text; v_contact text; v_phone text; v_email text; v_address text;
begin
  if a.id is null or a.portal_locked_at is not null then
    raise exception 'Only an agent can change a customer.' using errcode = 'P0001';
  end if;
  if a.status <> 'active' then
    raise exception 'Your agent account is not active.' using errcode = 'P0001';
  end if;
  select * into c from app.customers
    where id = p_customer and id = any (app.agent_customer_ids(a.id)) and deleted_at is null
    for update;
  if c.id is null then raise exception 'This is not one of your customers.' using errcode = 'P0001'; end if;
  if c.is_employee_account or c.status not in ('pending', 'approved') then
    raise exception 'This customer cannot be changed here. Please contact Sunny Foods.' using errcode = 'P0001';
  end if;
  v_contact_ok := v_lvl in ('contact', 'address', 'balance');
  v_address_ok := v_lvl in ('address', 'balance');

  -- a detail that is not sent, or that the agent may not see, stays as it is
  v_name := case when p ? 'name' then nullif(btrim(p ->> 'name'), '') else c.name end;
  v_contact := case when v_contact_ok and p ? 'contact_person' then nullif(btrim(p ->> 'contact_person'), '') else c.contact_person end;
  v_phone := case when v_contact_ok and p ? 'phone' then nullif(btrim(p ->> 'phone'), '') else c.phone end;
  v_email := case when v_contact_ok and p ? 'email' then nullif(lower(btrim(p ->> 'email')), '') else c.email end;
  v_address := case when v_address_ok and p ? 'address' then nullif(btrim(p ->> 'address'), '') else c.address end;

  if v_name is null then raise exception 'Enter the business name.' using errcode = 'P0001'; end if;
  if v_contact_ok and p ? 'contact_person' and v_contact is null then raise exception 'Enter the contact person.' using errcode = 'P0001'; end if;
  if v_contact_ok and p ? 'phone' and v_phone is null then raise exception 'Enter the phone number.' using errcode = 'P0001'; end if;
  if v_address_ok and p ? 'address' and v_address is null then raise exception 'Enter the delivery address.' using errcode = 'P0001'; end if;
  if v_email is distinct from c.email and v_email is not null and v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'The email address is not complete.' using errcode = 'P0001';
  end if;
  if length(v_name) > 200 or length(coalesce(v_contact, '')) > 200 or length(coalesce(v_phone, '')) > 50
     or length(coalesce(v_email, '')) > 200 or length(coalesce(v_address, '')) > 500 then
    raise exception 'One of the details is too long.' using errcode = 'P0001';
  end if;
  if lower(v_name) <> lower(btrim(c.name)) and exists (
       select 1 from app.customers o join app.agent_customers ac on ac.customer_id = o.id and ac.deleted_at is null
       where ac.agent_id = a.id and o.id <> c.id and o.deleted_at is null and o.status in ('pending', 'approved')
         and lower(btrim(o.name)) = lower(v_name)) then
    raise exception 'You already have a customer with this name.' using errcode = 'P0001';
  end if;

  if v_name is not distinct from c.name and v_contact is not distinct from c.contact_person and v_phone is not distinct from c.phone
     and v_email is not distinct from c.email and v_address is not distinct from c.address then
    return c.id;   -- nothing changed
  end if;

  if v_address is distinct from c.address then
    -- a new address: the old map pin no longer fits, and the customer's main delivery address follows
    update app.customers set name = v_name, contact_person = v_contact, phone = v_phone, email = v_email,
      address = v_address, lat = null, lng = null where id = c.id;
    update app.customer_addresses set address = v_address, lat = null, lng = null
      where customer_id = c.id and is_default and deleted_at is null and address is not distinct from c.address;
  else
    update app.customers set name = v_name, contact_person = v_contact, phone = v_phone, email = v_email where id = c.id;
  end if;
  perform app.notify_staff('customers', 3::smallint, 'customer_changed',
    'Agent ' || a.name || ' changed the details of ' || v_name, null, '/customers/' || c.id,
    jsonb_build_object('customer_id', c.id, 'agent_id', a.id, 'tk', 'customer_changed', 'v', jsonb_build_object('agent', a.name, 'customer', v_name)));
  return c.id;
end $function$
;

-- approve_customer
CREATE OR REPLACE FUNCTION app.approve_customer(p_customer uuid, p_terms text, p_tier uuid, p_approve boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare c app.customers; v_agent uuid;
begin
  if not (app.is_staff() and app.can('customers', 3::smallint)) then
    raise exception 'Not allowed.' using errcode = 'P0001';
  end if;
  select * into c from app.customers where id = p_customer and deleted_at is null;
  if c.id is null then raise exception 'Customer not found.' using errcode = 'P0001'; end if;
  if not p_approve then
    update app.customers set status = 'rejected' where id = p_customer;
    perform app.notify_customer(p_customer, 'account_rejected', 'Your Sunny Foods account was not approved', null, '/', jsonb_build_object('tk', 'account_rejected'));
    if c.agent_id is not null then
      perform app.notify_agent(c.agent_id, 'customer_rejected', c.name || ' was not approved by Sunny Foods', null, '/customers', jsonb_build_object('tk', 'customer_rejected', 'v', jsonb_build_object('customer', c.name)));
    end if;
    return;
  end if;
  if p_terms like 'credit_%' and app.needs_approval('credit_terms') then
    raise exception 'Only the boss can give credit terms.' using errcode = 'P0001';
  end if;
  update app.customers set status = 'approved', payment_terms = coalesce(p_terms, payment_terms),
    price_tier_id = coalesce(p_tier, price_tier_id), approved_at = now(), approved_by = auth.uid()
  where id = p_customer;
  if c.agent_id is not null then
    perform app.notify_agent(c.agent_id, 'referral_approved', c.name || ' was approved — you can order for this customer now', null, '/customers', jsonb_build_object('tk', 'referral_approved_order', 'v', jsonb_build_object('customer', c.name)));
  elsif c.referral_code_used is not null then
    select id into v_agent from app.agents
      where upper(referral_code) = upper(c.referral_code_used) and status = 'active' and referral_active and deleted_at is null;
    if v_agent is not null then
      insert into app.agent_customers (agent_id, customer_id, source) values (v_agent, p_customer, 'referral');
      update app.customers set agent_id = v_agent where id = p_customer;
      perform app.notify_agent(v_agent, 'referral_approved', c.name || ' was approved and linked to you', null, '/customers', jsonb_build_object('tk', 'referral_approved', 'v', jsonb_build_object('customer', c.name)));
    end if;
  end if;
  perform app.notify_customer(p_customer, 'account_approved', 'Your Sunny Foods account is approved — you can order now', null, '/', jsonb_build_object('tk', 'account_approved'));
end $function$
;

-- assign_delivery
CREATE OR REPLACE FUNCTION app.assign_delivery(p_order uuid, p_driver uuid, p_date date, p_name text DEFAULT NULL::text, p_phone text DEFAULT NULL::text, p_vehicle text DEFAULT NULL::text, p_plate text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare pr app.profiles; last app.deliveries;
  v_name text := nullif(trim(p_name), ''); v_phone text := nullif(trim(p_phone), '');
  v_vehicle text := nullif(trim(p_vehicle), ''); v_plate text := upper(nullif(trim(p_plate), ''));
begin
  if not app.can('deliveries', 3::smallint) or app.scope('deliveries') <> 'all' then
    raise exception 'Not allowed.' using errcode = 'P0001';
  end if;
  if p_driver is not null then
    select * into pr from app.profiles where id = p_driver and role_key = 'driver' and active and deleted_at is null;
    if pr.id is null then raise exception 'Driver not found.' using errcode = 'P0001'; end if;
    select * into last from app.deliveries where driver_id = p_driver and deleted_at is null and order_id <> p_order
      and (vehicle is not null or plate_no is not null) order by coalesce(delivered_at, created_at) desc limit 1;
    v_name := coalesce(v_name, nullif(pr.full_name, ''));
    v_phone := coalesce(v_phone, nullif(trim(pr.phone), ''), last.driver_phone);
    v_vehicle := coalesce(v_vehicle, last.vehicle);
    v_plate := coalesce(v_plate, last.plate_no);
  end if;
  if v_name is null then raise exception 'Type the driver''s name.' using errcode = 'P0001'; end if;
  if exists (select 1 from app.deliveries where order_id = p_order and deleted_at is null) then
    update app.deliveries set driver_id = p_driver, scheduled_date = p_date, driver_name = v_name, driver_phone = v_phone,
      vehicle = v_vehicle, plate_no = v_plate where order_id = p_order and deleted_at is null;
  else
    insert into app.deliveries (order_id, driver_id, scheduled_date, driver_name, driver_phone, vehicle, plate_no)
    values (p_order, p_driver, p_date, v_name, v_phone, v_vehicle, v_plate);
  end if;
  if p_driver is not null then
    perform app.notify(p_driver, 'delivery_assigned', 'New delivery assigned', null, '/deliveries',
      jsonb_build_object('order_id', p_order, 'tk', 'delivery_assigned'));
  end if;
end $function$
;

-- cancel_commissions
CREATE OR REPLACE FUNCTION app.cancel_commissions(p_ids uuid[], p_customer uuid, p_all_future boolean, p_reason text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare v_n int := 0; v_id uuid; r record;
begin
  perform app.assert_commission_boss();
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required.' using errcode = 'P0001'; end if;
  if p_ids is not null and array_length(p_ids, 1) > 0 then
    for r in select * from app.commissions where id = any (p_ids) and status in ('pending','earned','approved') loop
      if r.payout_id is not null then
        update app.commission_payouts set gross = gross - r.amount, net = net - r.amount where id = r.payout_id and status <> 'paid';
      end if;
      update app.commissions set status = 'voided', void_reason = 'Cancelled: ' || p_reason, payout_id = null where id = r.id;
      perform app.notify_agent(r.agent_id, 'commission_cancelled', 'Commission cancelled by Sunny Foods', p_reason, '/commissions', jsonb_build_object('tk', 'commission_cancelled'));
      v_n := v_n + 1;
    end loop;
  end if;
  if p_all_future and p_customer is not null then
    update app.agent_customers set end_date = app.today() - 1
      where customer_id = p_customer and deleted_at is null and (end_date is null or end_date >= app.today());
    update app.customers set agent_id = null where id = p_customer;
  end if;
  insert into app.commission_transfers (kind, customer_id, scope, commission_ids, reason, moved_count)
  values ('cancel', p_customer, case when p_all_future then 'all_future' else 'selected' end, p_ids, p_reason, v_n)
  returning id into v_id;
  return v_id;
end $function$
;

-- customer_cancel_order
CREATE OR REPLACE FUNCTION app.customer_cancel_order(p_order uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare o app.orders;
begin
  select * into o from app.orders where id = p_order and deleted_at is null;
  if o.id is null or not (o.customer_id = any (app.my_customer_ids())
      or (app.my_agent_id() is not null and o.customer_id = any (app.agent_customer_ids(app.my_agent_id())))) then
    raise exception 'Order not found.' using errcode = 'P0001';
  end if;
  if o.status <> 'new' then raise exception 'This order is already being prepared. Use "Request change".' using errcode = 'P0001'; end if;
  perform app.cancel_order_effects(p_order, coalesce(nullif(trim(p_reason), ''), 'Cancelled by customer'));
  perform app.notify_staff('orders', 1::smallint, 'order_cancelled_by_customer', 'Order ' || o.order_no || ' cancelled by customer',
    p_reason, '/orders/' || p_order, jsonb_build_object('order_id', p_order, 'tk', 'order_cancelled_by_customer', 'v', jsonb_build_object('no', o.order_no)));
end $function$
;

-- decide_data_request
CREATE OR REPLACE FUNCTION app.decide_data_request(p_id uuid, p_approve boolean, p_export_path text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare r app.data_requests;
begin
  if not app.can('settings', 5::smallint) then raise exception 'Only the boss can decide.' using errcode = 'P0001'; end if;
  select * into r from app.data_requests where id = p_id and status = 'pending';
  if r.id is null then raise exception 'Request not found.' using errcode = 'P0001'; end if;
  if not p_approve then
    update app.data_requests set status = 'rejected', decided_by = auth.uid(), decided_at = now() where id = p_id;
    return;
  end if;
  if r.kind = 'deletion' then
    perform app.anonymize_profile(r.profile_id);
  else
    perform app.notify(r.profile_id, 'data_copy_ready', 'Your data copy is ready', null, '/account/privacy', jsonb_build_object('tk', 'data_copy_ready'));
  end if;
  update app.data_requests set status = 'done', decided_by = auth.uid(), decided_at = now(), export_path = p_export_path where id = p_id;
end $function$
;

-- decide_delete_request
CREATE OR REPLACE FUNCTION app.decide_delete_request(p_request uuid, p_approve boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare r app.delete_requests;
begin
  select * into r from app.delete_requests where id = p_request and status = 'pending';
  if r.id is null then raise exception 'Request not found.' using errcode = 'P0001'; end if;
  if not app.can(app.trash_module(r.table_name), 5::smallint) then
    raise exception 'Only the boss can approve deletes.' using errcode = 'P0001';
  end if;
  if p_approve then
    perform app.assert_deletable(r.table_name, r.record_id);
    perform app.soft_delete(r.table_name, r.record_id);
  end if;
  update app.delete_requests set status = case when p_approve then 'approved' else 'rejected' end,
    decided_by = auth.uid(), decided_at = now() where id = p_request;
  perform app.notify(r.requested_by, 'delete_decided',
    case when p_approve then 'Delete approved: ' else 'Delete rejected: ' end || coalesce(r.record_label, ''), null, '/trash',
    jsonb_build_object('tk', case when p_approve then 'delete_approved' else 'delete_rejected' end, 'v', jsonb_build_object('label', coalesce(r.record_label, ''))));
end $function$
;

-- edit_order
CREATE OR REPLACE FUNCTION app.edit_order(p_order uuid, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare o app.orders; q jsonb; v_errors jsonb;
begin
  select * into o from app.orders where id = p_order and deleted_at is null;
  if o.id is null then raise exception 'Order not found.' using errcode = 'P0001'; end if;
  if not (app.is_staff() and app.can('orders', 3::smallint) and app.in_scope('orders', o.placed_by)) then
    raise exception 'Not allowed.' using errcode = 'P0001';
  end if;
  if o.status not in ('new','confirmed') then raise exception 'Only New or Confirmed orders can be edited.' using errcode = 'P0001'; end if;
  if not (p ? 'voucher_code') then
    p := p || jsonb_build_object('voucher_code', (select code from app.order_discounts where order_id = p_order
      and deleted_at is null and code is not null limit 1));
  end if;
  q := app.quote_order(p || jsonb_build_object('customer_id', o.customer_id, 'order_id', p_order,
    'delivery_method', coalesce(p ->> 'delivery_method', o.delivery_method)));
  v_errors := coalesce(q -> 'errors', '[]'::jsonb);
  if jsonb_array_length(v_errors) > 0 then return jsonb_build_object('ok', false, 'errors', v_errors, 'quote', q); end if;
  perform app.write_order_lines(p_order, q);
  update app.orders set
    delivery_date = coalesce(nullif(p ->> 'delivery_date', '')::date, delivery_date),
    time_window = coalesce(p ->> 'time_window', time_window),
    delivery_method = coalesce(p ->> 'delivery_method', delivery_method),
    payment_method = coalesce(p ->> 'payment_method', payment_method),
    courier_name = coalesce(p ->> 'courier_name', courier_name),
    internal_notes = coalesce(p ->> 'internal_notes', internal_notes),
    changed_by_staff = true
  where id = p_order;
  perform app.calc_commissions(p_order);
  perform app.notify_customer(o.customer_id, 'order_changed', 'Order ' || o.order_no || ' was updated by Sunny Foods',
    p ->> 'change_note', '/orders/' || p_order, jsonb_build_object('order_id', p_order, 'tk', 'order_changed', 'v', jsonb_build_object('no', o.order_no)));
  return jsonb_build_object('ok', true, 'quote', q);
end $function$
;

-- job_mark_overdue
CREATE OR REPLACE FUNCTION app.job_mark_overdue()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare r record; n int := 0;
begin
  for r in select o.id, o.order_no, o.customer_id from app.orders o
           where o.deleted_at is null and o.status <> 'cancelled' and o.payment_status in ('unpaid','partial')
             and o.due_date is not null and o.due_date < app.today() loop
    update app.orders set payment_status = 'overdue' where id = r.id;
    perform app.notify_staff('payments', 1::smallint, 'payment_overdue', 'Payment overdue: ' || r.order_no, null, '/orders/' || r.id,
      jsonb_build_object('order_id', r.id, 'tk', 'payment_overdue', 'v', jsonb_build_object('no', r.order_no)));
    perform app.notify_customer(r.customer_id, 'payment_overdue', 'Payment overdue: ' || r.order_no, null, '/orders/' || r.id,
      jsonb_build_object('order_id', r.id, 'tk', 'payment_overdue', 'v', jsonb_build_object('no', r.order_no)));
    n := n + 1;
  end loop;
  return n;
end $function$
;

-- job_remind_new_orders
CREATE OR REPLACE FUNCTION app.job_remind_new_orders()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare v_min int := app.setting_num('new_order_reminder_minutes', 30)::int; r record; v_n int := 0;
begin
  if v_min <= 0 then return 0; end if;
  for r in select o.id, o.order_no, o.created_at, c.name from app.orders o join app.customers c on c.id = o.customer_id
           where o.status = 'new' and o.deleted_at is null
             and o.created_at < now() - make_interval(mins => v_min)
             and (o.new_reminded_at is null or o.new_reminded_at < now() - interval '12 hours')
           order by o.created_at loop
    perform app.notify_staff('orders', 3::smallint, 'new_order_waiting', 'Still waiting: order ' || r.order_no || ' — ' || r.name,
      'Placed ' || to_char(r.created_at at time zone 'Asia/Manila', 'Mon DD, HH12:MI AM') || '. Please confirm or cancel it.',
      '/orders/' || r.id, jsonb_build_object('order_id', r.id, 'sound', true, 'tk', 'new_order_waiting', 'v', jsonb_build_object('no', r.order_no, 'customer', r.name, 'placed', r.created_at), 'b', jsonb_build_array(jsonb_build_object('k', 'new_order_waiting_body', 'v', jsonb_build_object('placed', r.created_at)))));
    update app.orders set new_reminded_at = now() where id = r.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end $function$
;

-- job_stock_alerts
CREATE OR REPLACE FUNCTION app.job_stock_alerts()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare r record; v_days int := app.setting_num('expiry_alert_days', 14)::int;
begin
  for r in select p.id, p.name from app.products p where p.active and p.deleted_at is null and p.low_stock_level > 0
           and app.product_stock(p.id) <= p.low_stock_level loop
    perform app.notify_staff_once('inventory', 'low_stock', 'p:' || r.id, 'Low stock: ' || r.name, '/inventory',
      jsonb_build_object('tk', 'low_stock', 'v', jsonb_build_object('name', r.name)));
  end loop;
  for r in select m.id, m.name from app.packaging_materials m where m.active and m.deleted_at is null and m.low_stock_level > 0
           and app.material_stock(m.id) <= m.low_stock_level loop
    perform app.notify_staff_once('inventory', 'low_stock', 'm:' || r.id, 'Low packaging stock: ' || r.name, '/inventory',
      jsonb_build_object('tk', 'low_stock_packaging', 'v', jsonb_build_object('name', r.name)));
  end loop;
  for r in select s.batch_id, s.batch_no, p.name, s.expiry_date from app.v_batch_stock s join app.products p on p.id = s.product_id
           where s.qty > 0 and s.expiry_date <= app.today() + v_days loop
    perform app.notify_staff_once('inventory', 'batch_expiring', 'b:' || r.batch_id,
      'Batch ' || r.batch_no || ' (' || r.name || ') expires ' || to_char(r.expiry_date, 'Mon DD'), '/inventory/batches',
      jsonb_build_object('tk', 'batch_expiring', 'v', jsonb_build_object('batch', r.batch_no, 'name', r.name, 'date', r.expiry_date)));
  end loop;
end $function$
;

-- job_voucher_alerts
CREATE OR REPLACE FUNCTION app.job_voucher_alerts()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare r record;
begin
  for r in select v.id, v.name, v.end_at, v.total_limit,
             (select count(*) from app.voucher_redemptions x where x.voucher_id = v.id and x.status = 'active') as used
           from app.vouchers v where v.active and not v.paused and v.deleted_at is null and v.archived_at is null loop
    if r.end_at is not null and r.end_at between now() and now() + interval '3 days' then
      perform app.notify_staff_once('vouchers', 'voucher_expiring', 'v:' || r.id, 'Voucher ending soon: ' || r.name, '/vouchers/' || r.id,
        jsonb_build_object('tk', 'voucher_expiring', 'v', jsonb_build_object('name', r.name)));
    end if;
    if r.total_limit is not null and r.used >= r.total_limit * 0.9 then
      perform app.notify_staff_once('vouchers', 'voucher_running_out', 'vr:' || r.id, 'Voucher almost used up: ' || r.name, '/vouchers/' || r.id,
        jsonb_build_object('tk', 'voucher_running_out', 'v', jsonb_build_object('name', r.name)));
    end if;
  end loop;
end $function$
;

-- mark_packed
CREATE OR REPLACE FUNCTION app.mark_packed(p_order uuid, p_photo text DEFAULT NULL::text, p_packed jsonb DEFAULT '{}'::jsonb, p_confirm_qty_change boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare
  o app.orders; i record; ch record; v_qty numeric; v_left numeric; b record; r record; v_changed text := ''; v_bill jsonb; v_parts jsonb := '[]'::jsonb;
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
      v_parts := v_parts || jsonb_build_array(jsonb_build_object('k', 'packed_line', 'v', jsonb_build_object('name', i.product_name, 'from', i.qty, 'to', v_qty)));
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
    -- packaging auto-deduct from recipe
    for r in select * from app.product_packaging where product_id = i.product_id and deleted_at is null loop
      insert into app.stock_movements (item_type, material_id, qty, kind, order_id, reason)
      values ('material', r.material_id, -ceil(v_qty * r.qty_per_unit), 'order_out', p_order, o.order_no);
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
end $function$
;

-- mark_payout_paid
CREATE OR REPLACE FUNCTION app.mark_payout_paid(p_payout uuid, p_paid_at date, p_method text, p_reference text, p_proof text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare v app.commission_payouts;
begin
  perform app.assert_commission_boss();
  select * into v from app.commission_payouts where id = p_payout and status = 'approved';
  if v.id is null then raise exception 'Approve the payout first.' using errcode = 'P0001'; end if;
  update app.commission_payouts set status = 'paid', paid_at = coalesce(p_paid_at, app.today()), method = p_method,
    reference = p_reference, proof_path = p_proof where id = p_payout;
  update app.commissions set status = 'paid' where payout_id = p_payout and status = 'approved';
  update app.commission_adjustments set status = 'applied' where payout_id = p_payout;
  perform app.notify_agent(v.agent_id, 'payout_paid', 'Commission payout sent', to_char(v.net, 'FM999,999,990.00'), '/payouts', jsonb_build_object('tk', 'payout_paid'));
end $function$
;

-- orders_after_update
CREATE OR REPLACE FUNCTION app.orders_after_update()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare cm record;
begin
  if new.status is distinct from old.status then
    perform app.notify_customer(new.customer_id, 'order_status', 'Order ' || new.order_no || ': ' || app.status_label(new.status),
      case when new.status = 'out_for_delivery' then app.driver_line(new.id) end,
      '/orders/' || new.id, jsonb_build_object('order_id', new.id, 'status', new.status, 'tk', 'order_status', 'v', jsonb_build_object('no', new.order_no, 'status', new.status)));
    if new.agent_id is not null then
      perform app.notify_agent(new.agent_id, 'order_status', 'Order ' || new.order_no || ': ' || app.status_label(new.status),
        null, '/orders/' || new.id, jsonb_build_object('order_id', new.id, 'status', new.status, 'tk', 'order_status', 'v', jsonb_build_object('no', new.order_no, 'status', new.status)));
    end if;
  end if;
  -- Earned = Delivered AND fully Paid
  if new.status in ('delivered','completed') and new.payment_status = 'paid'
     and (old.status not in ('delivered','completed') or old.payment_status <> 'paid') then
    update app.commissions set status = 'earned', earned_at = now() where order_id = new.id and status = 'pending';
    if new.status = 'delivered' then
      update app.orders set status = 'completed', completed_at = now() where id = new.id;
    end if;
  end if;
  -- Cancelled: void unpaid commissions; paid ones get a negative adjustment
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    for cm in select * from app.commissions where order_id = new.id and status <> 'voided' loop
      if cm.status = 'paid' then
        insert into app.commission_adjustments (agent_id, commission_id, order_id, amount, reason)
        values (cm.agent_id, cm.id, new.id, -cm.amount, 'Order ' || new.order_no || ' cancelled after payout');
      else
        if cm.payout_id is not null then
          update app.commission_payouts set gross = gross - cm.amount, net = net - cm.amount where id = cm.payout_id and status <> 'paid';
        end if;
        update app.commissions set status = 'voided', void_reason = 'Order cancelled', payout_id = null where id = cm.id;
      end if;
      perform app.notify_agent(cm.agent_id, 'commission_voided', 'Commission voided: order ' || new.order_no || ' cancelled', null, '/commissions',
        jsonb_build_object('order_id', new.id, 'tk', 'commission_voided', 'v', jsonb_build_object('no', new.order_no)));
    end loop;
  end if;
  return new;
end $function$
;

-- place_order
CREATE OR REPLACE FUNCTION app.place_order(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare
  v_customer uuid := (p ->> 'customer_id')::uuid;
  v_source text := app.order_source_for(v_customer);
  q jsonb; v_errors jsonb; c app.customers; v_id uuid; v_no text; v_addr text; v_lat numeric; v_lng numeric;
  v_pay text := p ->> 'payment_method'; v_overdue numeric;
begin
  if v_source is null then raise exception 'You cannot place orders for this customer.' using errcode = 'P0001'; end if;
  select * into c from app.customers where id = v_customer;
  q := app.quote_order(p || jsonb_build_object('record_attempt', false));
  v_errors := coalesce(q -> 'errors', '[]'::jsonb) || app.validate_order_rules(p, q, v_source);
  if jsonb_typeof(q -> 'voucher') = 'object' and not coalesce((q -> 'voucher' ->> 'ok')::boolean, false) then
    v_errors := v_errors || jsonb_build_object('code', 'voucher_' || (q -> 'voucher' ->> 'reason'));
  end if;
  if jsonb_array_length(v_errors) > 0 then
    return jsonb_build_object('ok', false, 'errors', v_errors, 'quote', q);
  end if;
  if v_pay is null then v_pay := case when c.payment_terms in ('credit_7','credit_15','credit_30') then c.payment_terms else 'cod' end; end if;

  -- delivery address
  if nullif(p ->> 'address_id', '') is not null then
    select address, lat, lng into v_addr, v_lat, v_lng from app.customer_addresses
      where id = (p ->> 'address_id')::uuid and customer_id = v_customer and deleted_at is null;
  end if;
  v_addr := coalesce(v_addr, nullif(p ->> 'delivery_address', ''), c.address);
  v_lat := coalesce(v_lat, nullif(p ->> 'lat', '')::numeric, c.lat);
  v_lng := coalesce(v_lng, nullif(p ->> 'lng', '')::numeric, c.lng);
  if p ->> 'delivery_method' = 'pickup' then v_addr := coalesce(app.setting('pickup_address') #>> '{}', 'Pickup'); end if;

  insert into app.orders (customer_id, source, placed_by, agent_id, delivery_date, time_window, delivery_method, courier_name,
    delivery_address, lat, lng, payment_method, notes, internal_notes)
  values (v_customer, v_source, auth.uid(),
    case when v_source = 'agent' then app.my_agent_id() else c.agent_id end,
    nullif(p ->> 'delivery_date', '')::date, p ->> 'time_window', coalesce(p ->> 'delivery_method', c.default_delivery_method),
    p ->> 'courier_name', v_addr, v_lat, v_lng, v_pay, p ->> 'notes',
    case when v_source = 'staff' then p ->> 'internal_notes' end)
  returning id, order_no into v_id, v_no;

  perform app.write_order_lines(v_id, q);
  perform app.calc_commissions(v_id);

  if v_source = 'staff' and (p ->> 'confirm_now')::boolean then
    update app.orders set status = 'confirmed', confirmed_at = now(), confirmed_by = auth.uid() where id = v_id;
  end if;
  if (q ->> 'manual_discount')::numeric > 0 then
    perform app.notify_staff('orders', 5::smallint, 'manual_discount', 'Manual discount on ' || v_no,
      q ->> 'manual_discount_reason', '/orders/' || v_id, jsonb_build_object('order_id', v_id, 'amount', q ->> 'manual_discount', 'tk', 'manual_discount', 'v', jsonb_build_object('no', v_no)));
  end if;
  if v_source in ('portal','agent') then
    perform app.notify_staff('orders', 1::smallint, 'new_order', 'New order ' || v_no || ' — ' || c.name,
      to_char((q ->> 'total')::numeric, 'FM999,999,990.00'), '/orders/' || v_id, jsonb_build_object('order_id', v_id, 'sound', true, 'tk', 'new_order', 'v', jsonb_build_object('no', v_no, 'customer', c.name)));
  end if;
  if v_pay like 'credit_%' and exists (select 1 from app.orders x where x.customer_id = v_customer and x.deleted_at is null
       and x.status <> 'cancelled' and x.id <> v_id
       and (x.payment_status = 'overdue' or (x.payment_status <> 'paid' and x.due_date < app.today()))) then
    update app.orders set overdue_flagged = true where id = v_id;
    v_overdue := (select coalesce(sum(x.total - x.paid_amount), 0) from app.orders x
        where x.customer_id = v_customer and x.deleted_at is null and x.status <> 'cancelled' and x.id <> v_id
          and (x.payment_status = 'overdue' or (x.payment_status <> 'paid' and x.due_date < app.today())));
    perform app.notify_staff('orders', 5::smallint, 'overdue_customer_order', 'Overdue customer ordered on credit: ' || c.name,
      'Order ' || v_no || ' · unpaid overdue: ' || to_char(v_overdue, 'FM999,999,990.00'),
      '/orders/' || v_id, jsonb_build_object('order_id', v_id, 'tk', 'overdue_customer_order', 'v', jsonb_build_object('customer', c.name), 'b', jsonb_build_array(jsonb_build_object('k', 'overdue_customer_order_body', 'v', jsonb_build_object('no', v_no, 'amount', to_char(v_overdue, 'FM999,999,990.00'))))));
  end if;
  if app.payment_first_needed(v_id) then
    perform app.notify_customer(v_customer, 'payment_first', 'Order ' || v_no || ': please pay and upload your proof',
      'We pack this order after your payment is verified.', '/orders/' || v_id, jsonb_build_object('order_id', v_id,
      'tk', 'payment_first', 'v', jsonb_build_object('no', v_no), 'b', jsonb_build_array(jsonb_build_object('k', 'payment_first_body'))));
  end if;
  if v_source in ('staff','agent') then
    perform app.notify_customer(v_customer, 'order_placed_for_you', 'Order ' || v_no || ' was placed for you', null,
      '/orders/' || v_id, jsonb_build_object('order_id', v_id, 'tk', 'order_placed_for_you', 'v', jsonb_build_object('no', v_no)));
  end if;
  return jsonb_build_object('ok', true, 'order_id', v_id, 'order_no', v_no, 'quote', q);
end $function$
;

-- request_delete
CREATE OR REPLACE FUNCTION app.request_delete(p_table text, p_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare
  v_module text := app.trash_module(p_table);
  v_label text;
begin
  if v_module is null then raise exception 'This item cannot be deleted.' using errcode = 'P0001'; end if;
  perform app.assert_deletable(p_table, p_id);
  v_label := app.record_label(p_table, p_id);
  if app.can(v_module, 5::smallint) and not app.needs_approval('delete_request') then
    perform app.soft_delete(p_table, p_id);
    return 'deleted';
  end if;
  if not app.can(v_module, 4::smallint) then
    raise exception 'You are not allowed to delete this.' using errcode = 'P0001';
  end if;
  if exists (select 1 from app.delete_requests where table_name = p_table and record_id = p_id and status = 'pending') then
    return 'requested';
  end if;
  insert into app.delete_requests (table_name, record_id, record_label, reason) values (p_table, p_id, v_label, p_reason);
  perform app.notify_staff('trash', 5::smallint, 'delete_request', 'Delete request: ' || coalesce(v_label, p_table),
    p_reason, '/delete-requests', jsonb_build_object('table', p_table, 'id', p_id, 'tk', 'delete_request', 'v', jsonb_build_object('label', coalesce(v_label, p_table))));
  return 'requested';
end $function$
;

-- request_my_data
CREATE OR REPLACE FUNCTION app.request_my_data(p_kind text, p_notes text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare v_id uuid; v_me app.profiles := app.me();
begin
  if v_me.id is null then raise exception 'Please log in.' using errcode = 'P0001'; end if;
  insert into app.data_requests (profile_id, customer_id, agent_id, kind, notes)
  values (v_me.id, v_me.customer_id, v_me.agent_id, p_kind, p_notes) returning id into v_id;
  perform app.notify_staff('settings', 5::smallint, 'data_request',
    case p_kind when 'copy' then 'Data copy request' else 'Data deletion request' end || ': ' || coalesce(v_me.full_name, ''),
    p_notes, '/settings/data-requests', jsonb_build_object('id', v_id, 'tk', case p_kind when 'copy' then 'data_request_copy' else 'data_request_delete' end, 'v', jsonb_build_object('name', coalesce(v_me.full_name, ''))));
  return v_id;
end $function$
;

-- request_order_change
CREATE OR REPLACE FUNCTION app.request_order_change(p_order uuid, p_message text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare o app.orders;
begin
  select * into o from app.orders where id = p_order and deleted_at is null;
  if o.id is null or not (o.customer_id = any (app.my_customer_ids())
      or (app.my_agent_id() is not null and o.customer_id = any (app.agent_customer_ids(app.my_agent_id())))) then
    raise exception 'Order not found.' using errcode = 'P0001';
  end if;
  perform app.notify_staff('orders', 1::smallint, 'change_request', 'Change request for ' || o.order_no, p_message,
    '/orders/' || p_order, jsonb_build_object('order_id', p_order, 'tk', 'change_request', 'v', jsonb_build_object('no', o.order_no)));
end $function$
;

-- review_payment_proof
CREATE OR REPLACE FUNCTION app.review_payment_proof(p_proof uuid, p_approve boolean, p_note text DEFAULT NULL::text, p_order uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare pp app.payment_proofs; v_pay uuid; v_order uuid;
begin
  if not app.can('payments', 3::smallint) then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  select * into pp from app.payment_proofs where id = p_proof and status = 'pending';
  if pp.id is null then raise exception 'Proof not found.' using errcode = 'P0001'; end if;
  v_order := coalesce(p_order, pp.order_id);
  if p_approve then
    if v_order is null then raise exception 'Choose which order this payment is for.' using errcode = 'P0001'; end if;
    insert into app.payments (order_id, customer_id, amount, method, reference, proof_path, notes)
    values (v_order, pp.customer_id, pp.amount, pp.method, pp.reference, pp.file_path, 'Verified proof')
    returning id into v_pay;
  end if;
  update app.payment_proofs set status = case when p_approve then 'verified' else 'rejected' end, reviewed_by = auth.uid(),
    reviewed_at = now(), review_note = p_note, payment_id = v_pay, order_id = v_order where id = p_proof;
  perform app.notify_customer(pp.customer_id, 'payment_proof_' || case when p_approve then 'verified' else 'rejected' end,
    case when p_approve then 'Payment verified' else 'Payment proof rejected' end, p_note, '/account',
    jsonb_build_object('tk', case when p_approve then 'payment_proof_verified' else 'payment_proof_rejected' end));
end $function$
;

-- signup_confirmed
CREATE OR REPLACE FUNCTION app.signup_confirmed(p_user uuid)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare r app.signup_requests;
begin
  select * into r from app.signup_requests where user_id = p_user and deleted_at is null;
  if not found then return null; end if;
  if r.status = 'pending' and r.email_confirmed_at is null then
    update app.signup_requests set email_confirmed_at = now() where id = r.id;
    perform app.notify_staff(
      case r.area when 'internal' then 'settings' else 'agents' end,
      case r.area when 'internal' then 3 else 5 end::smallint,
      'signup_request',
      case r.area when 'internal' then 'New staff sign-up: ' else 'New agent sign-up: ' end || r.full_name,
      r.email, '/signup-requests', jsonb_build_object('request_id', r.id, 'tk', case r.area when 'internal' then 'signup_request_staff' else 'signup_request_agent' end, 'v', jsonb_build_object('name', r.full_name)));
  end if;
  return r.status;
end $function$
;

-- submit_payment_proof
CREATE OR REPLACE FUNCTION app.submit_payment_proof(p_customer uuid, p_order uuid, p_amount numeric, p_method text, p_reference text, p_file text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare v_id uuid; v_no text;
begin
  if not (p_customer = any (app.my_customer_ids())) then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  if p_order is not null and not exists (select 1 from app.orders where id = p_order and customer_id = p_customer) then
    raise exception 'Order not found.' using errcode = 'P0001';
  end if;
  insert into app.payment_proofs (customer_id, order_id, amount, method, reference, file_path)
  values (p_customer, p_order, p_amount, p_method, p_reference, p_file) returning id into v_id;
  select order_no into v_no from app.orders where id = p_order;
  perform app.notify_staff('payments', 3::smallint, 'payment_proof', 'Payment proof uploaded' || coalesce(' for ' || v_no, ''),
    to_char(p_amount, 'FM999,999,990.00'), '/payments', jsonb_build_object('proof_id', v_id, 'tk', case when v_no is null then 'payment_proof_none' else 'payment_proof' end, 'v', jsonb_build_object('no', v_no)));
  return v_id;
end $function$
;

-- transfer_customer
CREATE OR REPLACE FUNCTION app.transfer_customer(p_customer uuid, p_from uuid, p_to uuid, p_scope text, p_effective date, p_reason text, p_split_from_pct numeric DEFAULT NULL::numeric, p_split_until date DEFAULT NULL::date)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare v_moved int := 0; v_id uuid; v_cname text;
begin
  perform app.assert_commission_boss();
  if coalesce(trim(p_reason), '') = '' then raise exception 'A reason is required.' using errcode = 'P0001'; end if;
  if p_scope not in ('future','future_unpaid') then raise exception 'Invalid scope.' using errcode = 'P0001'; end if;
  select name into v_cname from app.customers where id = p_customer;
  update app.agent_customers set end_date = p_effective - 1
    where customer_id = p_customer and agent_id = p_from and deleted_at is null and (end_date is null or end_date >= p_effective);
  if p_split_from_pct is not null and p_split_until is not null then
    insert into app.agent_customers (agent_id, customer_id, share_pct, start_date, end_date, source, note) values
      (p_from, p_customer, p_split_from_pct, p_effective, p_split_until, 'split', p_reason),
      (p_to, p_customer, 100 - p_split_from_pct, p_effective, p_split_until, 'split', p_reason),
      (p_to, p_customer, 100, p_split_until + 1, null, 'transfer', p_reason);
  else
    insert into app.agent_customers (agent_id, customer_id, start_date, source, note)
    values (p_to, p_customer, p_effective, 'transfer', p_reason);
  end if;
  update app.customers set agent_id = p_to where id = p_customer;
  if p_scope = 'future_unpaid' then
    with moved as (
      update app.commissions set agent_id = p_to, transferred_from_agent_id = p_from
      where agent_id = p_from and customer_id = p_customer and status in ('pending','earned','approved')
        and (payout_id is null or exists (select 1 from app.commission_payouts cp where cp.id = payout_id and cp.status = 'draft'))
      returning 1)
    select count(*) into v_moved from moved;
    update app.commissions set payout_id = null where agent_id = p_to and transferred_from_agent_id = p_from
      and customer_id = p_customer and payout_id is not null and status <> 'paid';
  end if;
  insert into app.commission_transfers (kind, customer_id, from_agent_id, to_agent_id, scope, effective_date, split_from_pct,
    split_until, reason, moved_count)
  values ('transfer', p_customer, p_from, p_to, p_scope, p_effective, p_split_from_pct, p_split_until, p_reason, v_moved)
  returning id into v_id;
  perform app.notify_agent(p_from, 'customer_transferred_out', v_cname || ': transferred by Sunny Foods', p_reason, '/customers',
    jsonb_build_object('tk', 'customer_transferred_out', 'v', jsonb_build_object('customer', v_cname)));
  perform app.notify_agent(p_to, 'customer_transferred_in', v_cname || ': now linked to you', p_reason, '/customers',
    jsonb_build_object('tk', 'customer_transferred_in', 'v', jsonb_build_object('customer', v_cname)));
  return v_id;
end $function$
;

-- Notifications saved before this change: add the same text key and values where the record still exists
-- (on 15 Dec only these kinds were in the real database). Anything else keeps its English text.
update app.notifications n set data = n.data || jsonb_build_object('tk', 'new_order', 'v', jsonb_build_object('no', o.order_no, 'customer', c.name))
from app.orders o join app.customers c on c.id = o.customer_id
where n.kind = 'new_order' and not n.data ? 'tk' and o.id = (n.data ->> 'order_id')::uuid;

update app.notifications n set data = n.data || jsonb_build_object('tk', 'new_order_waiting',
    'v', jsonb_build_object('no', o.order_no, 'customer', c.name, 'placed', o.created_at),
    'b', jsonb_build_array(jsonb_build_object('k', 'new_order_waiting_body', 'v', jsonb_build_object('placed', o.created_at))))
from app.orders o join app.customers c on c.id = o.customer_id
where n.kind = 'new_order_waiting' and not n.data ? 'tk' and o.id = (n.data ->> 'order_id')::uuid;

update app.notifications n set data = n.data || jsonb_build_object('tk', 'order_status', 'v', jsonb_build_object('no', o.order_no, 'status', n.data ->> 'status'))
from app.orders o
where n.kind = 'order_status' and not n.data ? 'tk' and n.data ? 'status' and o.id = (n.data ->> 'order_id')::uuid;

update app.notifications n set data = n.data || jsonb_build_object('tk', 'new_customer', 'v', jsonb_build_object('agent', a.name, 'customer', c.name))
from app.customers c, app.agents a
where n.kind = 'new_customer' and not n.data ? 'tk' and c.id = (n.data ->> 'customer_id')::uuid and a.id = (n.data ->> 'agent_id')::uuid;

update app.notifications n set data = n.data || jsonb_build_object('tk', 'low_stock', 'v', jsonb_build_object('name', p.name))
from app.products p
where n.kind = 'low_stock' and not n.data ? 'tk' and n.data ->> 'key' = 'p:' || p.id;

update app.notifications n set data = n.data || jsonb_build_object('tk', 'low_stock_packaging', 'v', jsonb_build_object('name', m.name))
from app.packaging_materials m
where n.kind = 'low_stock' and not n.data ? 'tk' and n.data ->> 'key' = 'm:' || m.id;

update app.notifications n set data = n.data || jsonb_build_object('tk', 'batch_expiring',
    'v', jsonb_build_object('batch', s.batch_no, 'name', p.name, 'date', s.expiry_date))
from app.v_batch_stock s join app.products p on p.id = s.product_id
where n.kind = 'batch_expiring' and not n.data ? 'tk' and n.data ->> 'key' = 'b:' || s.batch_id;
