-- =====================================================================
-- 0024 PAY FIRST also blocks HAND-OVER (Earvin, 2026-12-01)
-- A "pay first" order (bank transfer / GCash / Maya below the amount in
-- Settings, not yet paid) cannot leave: no dispatch, no delivery, no
-- pickup hand-over until the payment is recorded and verified.
-- There is no override here: record the payment first.
-- =====================================================================
select app._patch_function('app.mark_delivered(uuid,text,numeric,text)'::regprocedure,
$old$    raise exception 'You cannot record cash. Ask the office to record the payment.' using errcode = 'P0001';
  end if;$old$,
$new$    raise exception 'You cannot record cash. Ask the office to record the payment.' using errcode = 'P0001';
  end if;
  if app.payment_first_needed(p_order) then
    raise exception 'Payment first: this order must be paid and verified before it is handed over.' using errcode = 'P0001';
  end if;$new$);

select app._patch_function('app.set_order_status(uuid,text,text)'::regprocedure,
$old$then raise exception 'Cannot dispatch.' using errcode = 'P0001'; end if;$old$,
$new$then raise exception 'Cannot dispatch.' using errcode = 'P0001'; end if;
    if app.payment_first_needed(p_order) then
      raise exception 'Payment first: this order must be paid and verified before it is sent out.' using errcode = 'P0001';
    end if;$new$);

-- Orders view: the "payment first" mark now stays until the order is handed over (was: only New / Confirmed)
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
  d.driver_id, dp.full_name as driver_name, d.status as delivery_status, d.scheduled_date, d.proof_path as delivery_proof_path,
  d.cod_collected,
  o.created_at, o.updated_at, o.deleted_at,
  o.overdue_flagged, o.rebilled_at,
  (o.status in ('new', 'confirmed', 'packing', 'packed', 'out_for_delivery') and app.payment_first_needed(o.id)) as payment_first
from app.orders o
join app.customers c on c.id = o.customer_id
left join app.agents ag on ag.id = o.agent_id
left join app.deliveries d on d.order_id = o.id and d.deleted_at is null
left join app.profiles dp on dp.id = d.driver_id;
