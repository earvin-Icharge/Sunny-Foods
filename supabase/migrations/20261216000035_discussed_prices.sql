-- =====================================================================
-- 0035 DISCUSSED PRICES: an agent enters the price agreed with a customer, the boss approves it
-- (Earvin, 2026-12-16: "For sales or agents that create customers. They can add the discussed price for each
-- product in the price line first then for approval of boss account.")
--
-- His answers: only a boss account approves (the same people who set a customer's special prices today:
-- Customers level 5); for new AND existing customers of the agent; the boss approves, changes or rejects each
-- price; agents only (the staff app keeps its own screens).
--
-- A. A discussed price waits in app.customer_price_requests. It changes nothing until it is approved:
--    orders keep the customer's current price.
-- B. Approved: it becomes the customer's special price (app.customer_prices, the table app.price_for reads),
--    at the agent's price or at the price the boss typed. Rejected: nothing changes. The agent is told.
-- C. A NEW customer with discussed prices waits for the boss: other staff cannot approve or reject it, and the
--    boss decides each price before he approves the customer.
-- =====================================================================

create table app.customer_price_requests (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references app.customers (id),
  product_id uuid not null references app.products (id),
  agent_id uuid not null references app.agents (id),
  price numeric(12,2) not null check (price > 0),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  approved_price numeric(12,2) check (approved_price is null or approved_price > 0),
  decided_by uuid,
  decided_at timestamptz,
  constraint customer_price_requests_approved check ((status = 'approved') = (approved_price is not null)),
  constraint customer_price_requests_decided check ((status in ('approved', 'rejected')) = (decided_at is not null))
);
select app.make_business_table('customer_price_requests');

-- One waiting price per customer and product (also makes a double tap safe).
create unique index customer_price_requests_pending_uq on app.customer_price_requests (customer_id, product_id)
  where status = 'pending' and deleted_at is null;
create index customer_price_requests_customer_idx on app.customer_price_requests (customer_id, created_at desc);

-- Read: staff who may open customers and see prices. The agent reads his own through app.agent_price_requests().
-- Nobody writes a line directly: there is no insert or update policy, lines are made and decided only by the
-- functions below.
create policy customer_price_requests_read on app.customer_price_requests for select to authenticated
  using (app.is_staff() and app.can('customers', 1::smallint) and app.field_on('price'));

-- ---------------------------------------------------------------------
-- A. The agent sends discussed prices for one of his customers.
--    p_prices: [{"product_id": "...", "price": "123.45"}, ...]; an empty price takes a waiting price back.
--    Returns how many prices now wait that did not wait (at that price) before.
-- ---------------------------------------------------------------------
create or replace function app.agent_propose_prices(p_customer uuid, p_prices jsonb)
returns int
language plpgsql security definer set search_path = app, public as $$
declare
  a app.agents := app.agent_me();
  c app.customers;
  e jsonb; v_product uuid; v_txt text; v_price numeric; v_cur numeric;
  q app.customer_price_requests;
  v_n int := 0;
begin
  if a.id is null or a.portal_locked_at is not null then
    raise exception 'Only an agent can send discussed prices.' using errcode = 'P0001';
  end if;
  if a.status <> 'active' then
    raise exception 'Your agent account is not active.' using errcode = 'P0001';
  end if;
  if app.field('ag_prices') = 'hidden' then
    raise exception 'Not allowed.' using errcode = 'P0001';
  end if;
  select * into c from app.customers
    where id = p_customer and id = any (app.agent_customer_ids(a.id)) and deleted_at is null
    for update;
  if c.id is null then raise exception 'This is not one of your customers.' using errcode = 'P0001'; end if;
  if c.is_employee_account or c.status not in ('pending', 'approved') then
    raise exception 'This customer cannot be changed here. Please contact Sunny Foods.' using errcode = 'P0001';
  end if;
  if jsonb_typeof(p_prices) is distinct from 'array' then return 0; end if;

  for e in select * from jsonb_array_elements(p_prices) loop
    if coalesce(e ->> 'product_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Not allowed.' using errcode = 'P0001';
    end if;
    v_product := (e ->> 'product_id')::uuid;
    if not exists (select 1 from app.products where id = v_product and active and archived_at is null and deleted_at is null) then
      raise exception 'Not allowed.' using errcode = 'P0001';
    end if;
    v_txt := nullif(btrim(e ->> 'price'), '');
    select * into q from app.customer_price_requests
      where customer_id = c.id and product_id = v_product and status = 'pending' and deleted_at is null
      for update;
    if v_txt is null then
      -- the box was emptied: a waiting price is taken back
      if q.id is not null then update app.customer_price_requests set status = 'withdrawn' where id = q.id; end if;
      continue;
    end if;
    if v_txt !~ '^[0-9]{1,7}(\.[0-9]{1,4})?$' then raise exception 'Enter a valid price.' using errcode = 'P0001'; end if;
    v_price := round(v_txt::numeric, 2);
    if v_price <= 0 then raise exception 'Enter a valid price.' using errcode = 'P0001'; end if;
    select unit_price into v_cur from app.price_for(c.id, v_product);
    if v_price = v_cur then
      -- the price this customer already pays: nothing to approve
      if q.id is not null then update app.customer_price_requests set status = 'withdrawn' where id = q.id; end if;
      continue;
    end if;
    if q.id is null then
      insert into app.customer_price_requests (customer_id, product_id, agent_id, price) values (c.id, v_product, a.id, v_price);
      v_n := v_n + 1;
    elsif q.price <> v_price then
      update app.customer_price_requests set price = v_price, agent_id = a.id where id = q.id;
      v_n := v_n + 1;
    end if;
  end loop;

  if v_n > 0 then
    perform app.notify_staff('customers', 5::smallint, 'price_request',
      'Agent ' || a.name || ' sent discussed prices for ' || c.name || ' (' || v_n || ')', null, '/customers/' || c.id,
      jsonb_build_object('customer_id', c.id, 'agent_id', a.id,
        'tk', 'price_request', 'v', jsonb_build_object('agent', a.name, 'customer', c.name, 'count', v_n)));
  end if;
  return v_n;
end $$;

comment on function app.agent_propose_prices(uuid, jsonb) is
  'Agent app: send the prices discussed with one of my customers. They wait for the boss; nothing changes until he approves.';

-- ---------------------------------------------------------------------
-- The agent reads the discussed prices of one of his customers: per product the waiting one,
-- otherwise the last decided one.
-- ---------------------------------------------------------------------
create or replace function app.agent_price_requests(p_customer uuid)
returns jsonb
language plpgsql stable security definer set search_path = app, public as $$
declare a app.agents := app.agent_me();
begin
  if a.id is null or a.portal_locked_at is not null then raise exception 'Not an agent.' using errcode = 'P0001'; end if;
  if app.field('ag_prices') = 'hidden' or not (p_customer = any (app.agent_customer_ids(a.id))) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(to_jsonb(x)) from (
      select distinct on (r.product_id) r.product_id, r.price, r.status, r.approved_price, r.decided_at
      from app.customer_price_requests r
      where r.customer_id = p_customer and r.deleted_at is null and r.status <> 'withdrawn'
      order by r.product_id, (r.status = 'pending') desc, coalesce(r.decided_at, r.created_at) desc) x), '[]'::jsonb);
end $$;

-- How many discussed prices wait, per customer of mine (for the My customers list): {"<customer id>": 2, ...}
create or replace function app.agent_price_waiting()
returns jsonb
language plpgsql stable security definer set search_path = app, public as $$
declare a app.agents := app.agent_me();
begin
  if a.id is null or a.portal_locked_at is not null then raise exception 'Not an agent.' using errcode = 'P0001'; end if;
  if app.field('ag_prices') = 'hidden' then return '{}'::jsonb; end if;
  return coalesce((select jsonb_object_agg(x.customer_id, x.n) from (
      select r.customer_id, count(*) as n from app.customer_price_requests r
      where r.customer_id = any (app.agent_customer_ids(a.id)) and r.status = 'pending' and r.deleted_at is null
      group by r.customer_id) x), '{}'::jsonb);
end $$;

-- ---------------------------------------------------------------------
-- B. The boss decides. p_decisions: [{"id": "...", "action": "approve" | "reject", "price": "120"}, ...];
--    "price" (approve only) is the price the boss typed; without it the agent's price is approved.
--    A line that is already decided is skipped (double tap, two bosses). Returns how many were decided.
-- ---------------------------------------------------------------------
create or replace function app.decide_price_requests(p_customer uuid, p_decisions jsonb)
returns int
language plpgsql security definer set search_path = app, public as $$
declare
  c app.customers;
  e jsonb; q app.customer_price_requests; v_txt text; v_price numeric;
  v_ids uuid[] := '{}';
  g record;
begin
  if not (app.is_staff() and app.can('customers', 5::smallint) and app.field_on('price')) then
    raise exception 'Only the boss can approve discussed prices.' using errcode = 'P0001';
  end if;
  select * into c from app.customers where id = p_customer and deleted_at is null for update;
  if c.id is null then raise exception 'Customer not found.' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_decisions) is distinct from 'array' then return 0; end if;

  for e in select * from jsonb_array_elements(p_decisions) loop
    if coalesce(e ->> 'id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or coalesce(e ->> 'action', '') not in ('approve', 'reject') then
      raise exception 'Not allowed.' using errcode = 'P0001';
    end if;
    select * into q from app.customer_price_requests
      where id = (e ->> 'id')::uuid and customer_id = c.id and status = 'pending' and deleted_at is null
      for update;
    if q.id is null then continue; end if;
    if e ->> 'action' = 'reject' then
      update app.customer_price_requests set status = 'rejected', decided_by = auth.uid(), decided_at = now() where id = q.id;
    else
      v_txt := nullif(btrim(e ->> 'price'), '');
      if v_txt is null then v_price := q.price;
      else
        if v_txt !~ '^[0-9]{1,7}(\.[0-9]{1,4})?$' then raise exception 'Enter a valid price.' using errcode = 'P0001'; end if;
        v_price := round(v_txt::numeric, 2);
        if v_price <= 0 then raise exception 'Enter a valid price.' using errcode = 'P0001'; end if;
      end if;
      update app.customer_prices set price = v_price
        where customer_id = c.id and product_id = q.product_id and deleted_at is null;
      if not found then
        insert into app.customer_prices (customer_id, product_id, price) values (c.id, q.product_id, v_price);
      end if;
      update app.customer_price_requests set status = 'approved', approved_price = v_price, decided_by = auth.uid(), decided_at = now()
        where id = q.id;
    end if;
    v_ids := v_ids || q.id;
  end loop;

  -- each agent is told once what happened to the prices he sent
  for g in select r.agent_id, count(*) filter (where r.status = 'approved') as approved, count(*) filter (where r.status = 'rejected') as rejected
           from app.customer_price_requests r where r.id = any (v_ids) group by r.agent_id loop
    perform app.notify_agent(g.agent_id, 'price_request_decided',
      'Discussed prices for ' || c.name || ': ' || g.approved || ' approved, ' || g.rejected || ' not approved', null,
      '/customers/' || c.id || '/prices',
      jsonb_build_object('customer_id', c.id,
        'tk', 'price_request_decided', 'v', jsonb_build_object('customer', c.name, 'approved', g.approved, 'rejected', g.rejected)));
  end loop;
  return coalesce(array_length(v_ids, 1), 0);
end $$;

comment on function app.decide_price_requests(uuid, jsonb) is
  'Staff app, boss only (Customers level 5): approve (at the agent''s price or another), or reject, discussed prices. Approved ones become the customer''s special price.';

-- ---------------------------------------------------------------------
-- C. A new customer with discussed prices waits for the boss.
--    Same function as in 0031, with one block added after the customer is read.
-- ---------------------------------------------------------------------
create or replace function app.approve_customer(p_customer uuid, p_terms text, p_tier uuid, p_approve boolean)
returns void
language plpgsql security definer set search_path = app, public as $$
declare c app.customers; v_agent uuid;
begin
  if not (app.is_staff() and app.can('customers', 3::smallint)) then
    raise exception 'Not allowed.' using errcode = 'P0001';
  end if;
  select * into c from app.customers where id = p_customer and deleted_at is null;
  if c.id is null then raise exception 'Customer not found.' using errcode = 'P0001'; end if;
  if exists (select 1 from app.customer_price_requests where customer_id = p_customer and status = 'pending' and deleted_at is null) then
    if not app.can('customers', 5::smallint) then
      raise exception 'This customer has discussed prices. Only the boss can approve or reject it.' using errcode = 'P0001';
    end if;
    if p_approve then
      raise exception 'Decide each discussed price first.' using errcode = 'P0001';
    end if;
    -- the customer is not approved: its waiting prices are closed with it
    update app.customer_price_requests set status = 'rejected', decided_by = auth.uid(), decided_at = now()
      where customer_id = p_customer and status = 'pending' and deleted_at is null;
  end if;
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
end $$;
