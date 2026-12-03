-- =====================================================================
-- 0025 DRIVER AND CAR DETAILS ON EACH DELIVERY (Earvin, 2026-12-03)
-- The office picks a staff driver OR types a hired driver (Lalamove,
-- Grab, hired truck). Each delivery keeps the driver's name, mobile,
-- car (type / colour) and plate number, so Sunny and the customer both
-- know who is coming. A delivery cannot be sent out without the driver's
-- name, mobile and plate. The customer sees the details once the order
-- is sent out (and in the "sent out" message).
-- =====================================================================

alter table app.deliveries
  add column if not exists driver_name text,
  add column if not exists driver_phone text,
  add column if not exists vehicle text,
  add column if not exists plate_no text;

-- Old deliveries: copy the staff driver's name and mobile
update app.deliveries d set driver_name = p.full_name, driver_phone = coalesce(d.driver_phone, p.phone)
  from app.profiles p where p.id = d.driver_id and d.driver_name is null;

-- Assign (or change) the driver. p_driver = a staff driver, or null for a hired driver.
-- For a staff driver, empty boxes are filled from their profile and their last delivery's car.
drop function if exists app.assign_delivery(uuid, uuid, date);
create or replace function app.assign_delivery(p_order uuid, p_driver uuid, p_date date,
  p_name text default null, p_phone text default null, p_vehicle text default null, p_plate text default null) returns void
language plpgsql security definer set search_path = app, public as $$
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
    perform app.notify(p_driver, 'delivery_assigned', 'New delivery assigned', null, '/deliveries');
  end if;
end $$;

-- One line for messages and receipts: "Juan Cruz · 0917 123 4567 · White Toyota Hiace · ABC 1234"
create or replace function app.driver_line(p_order uuid) returns text
language sql stable security definer set search_path = app, public as $$
  select nullif(concat_ws(' · ', d.driver_name, d.driver_phone, d.vehicle, d.plate_no), '')
  from app.deliveries d where d.order_id = p_order and d.deleted_at is null limit 1
$$;

-- Sending out needs the driver's name, mobile and plate (not for pickup)
select app._patch_function('app.set_order_status(uuid,text,text)'::regprocedure,
$old$      raise exception 'Payment first: this order must be paid and verified before it is sent out.' using errcode = 'P0001';
    end if;$old$,
$new$      raise exception 'Payment first: this order must be paid and verified before it is sent out.' using errcode = 'P0001';
    end if;
    if o.delivery_method <> 'pickup' and not exists (select 1 from app.deliveries where order_id = p_order and deleted_at is null
        and nullif(trim(driver_name), '') is not null and nullif(trim(driver_phone), '') is not null and nullif(trim(plate_no), '') is not null) then
      raise exception 'Add the driver''s name, mobile and plate number before sending out.' using errcode = 'P0001';
    end if;$new$);

-- The customer's "sent out" message carries the driver and car
select app._patch_function('app.orders_after_update()'::regprocedure,
$old$    perform app.notify_customer(new.customer_id, 'order_status', 'Order ' || new.order_no || ': ' || app.status_label(new.status),
      null, '/orders/' || new.id, jsonb_build_object('order_id', new.id, 'status', new.status));$old$,
$new$    perform app.notify_customer(new.customer_id, 'order_status', 'Order ' || new.order_no || ': ' || app.status_label(new.status),
      case when new.status = 'out_for_delivery' then app.driver_line(new.id) end,
      '/orders/' || new.id, jsonb_build_object('order_id', new.id, 'status', new.status));$new$);

-- Orders view: driver name now comes from the delivery (staff or hired); add mobile, car and plate
create or replace view app.v_orders with (security_invoker = true) as
select o.id, o.order_no, o.customer_id, c.name as customer_name, o.source, o.placed_by, o.agent_id, ag.name as agent_name,
  o.status, o.cancel_reason, o.delivery_date, o.time_window, o.delivery_method, o.courier_name,
  case when app.field_on('customer_address') then o.delivery_address end as delivery_address,
  case when app.field_on('customer_address') then o.lat end as lat,
  case when app.field_on('customer_address') then o.lng end as lng,
  case when app.field_on('customer_contact') then c.phone end as customer_phone,
  case when app.field_on('customer_contact') then c.contact_person end as contact_person,
  o.payment_method, o.payment_status, o.due_date,
  case when app.field_on('price') then o.subtotal end as subtotal,
  case when app.field_on('price') then o.tier_discount end as tier_discount,
  case when app.field_on('price') then o.voucher_discount end as voucher_discount,
  case when app.field_on('price') then o.manual_discount end as manual_discount,
  o.manual_discount_reason, o.manual_discount_flagged,
  case when app.field_on('price') then o.delivery_fee end as delivery_fee,
  case when app.field_on('price') then o.vatable_sales end as vatable_sales,
  case when app.field_on('price') then o.vat_exempt_sales end as vat_exempt_sales,
  case when app.field_on('price') then o.vat_amount end as vat_amount,
  case when app.field_on('price') then o.total end as total,
  case when app.field_on('payment_details') or app.field_on('price') then o.paid_amount end as paid_amount,
  case when app.field_on('commission_rates') or app.can('agents', 1::smallint) then o.commission_base end as commission_base,
  o.notes, o.internal_notes, o.bir_invoice_no, o.changed_by_staff,
  o.confirmed_at, o.packed_at, o.packing_photo_path, o.delivered_at, o.completed_at, o.cancelled_at,
  d.driver_id, coalesce(d.driver_name, dp.full_name) as driver_name, d.status as delivery_status, d.scheduled_date, d.proof_path as delivery_proof_path,
  d.cod_collected,
  o.created_at, o.updated_at, o.deleted_at,
  o.overdue_flagged, o.rebilled_at,
  (o.status in ('new', 'confirmed', 'packing', 'packed', 'out_for_delivery') and app.payment_first_needed(o.id)) as payment_first,
  d.driver_phone, d.vehicle, d.plate_no
from app.orders o
join app.customers c on c.id = o.customer_id
left join app.agents ag on ag.id = o.agent_id
left join app.deliveries d on d.order_id = o.id and d.deleted_at is null
left join app.profiles dp on dp.id = d.driver_id;

-- Customer (or their agent) sees the driver and car once the order is sent out
create or replace function app.portal_order_driver(p_order uuid)
returns table (driver_name text, driver_phone text, vehicle text, plate_no text)
language sql stable security definer set search_path = app, public as $$
  select d.driver_name, d.driver_phone, d.vehicle, d.plate_no
  from app.deliveries d join app.orders o on o.id = d.order_id
  where d.order_id = p_order and d.deleted_at is null and o.deleted_at is null
    and o.customer_id = any (app.my_customer_ids())
    and o.status in ('out_for_delivery', 'delivered', 'completed')
  limit 1
$$;
