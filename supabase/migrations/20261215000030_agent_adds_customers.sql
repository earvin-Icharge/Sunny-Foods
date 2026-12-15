-- =====================================================================
-- 0030 AGENTS ADD AND UPDATE THEIR OWN CUSTOMERS
-- (Earvin, 2026-12-15)
--
-- A. An agent adds a new customer in the agent app. The customer waits as
--    "pending" (like a customer who signed up by himself) and is linked to
--    the agent at once, so the agent sees it under My customers. The boss /
--    office approves it in the staff app and sets the payment terms and the
--    price list there; only then can anyone order for it. No customer login
--    is made (the office can add one later).
-- B. An agent may change the CONTACT DETAILS of his own customers: name,
--    contact person, phone, email, address. Never payment terms, prices or
--    status. He changes only the details Master Control lets him see
--    (Agents > Customer details).
-- C. The agent is told when his customer is approved or not approved.
-- D. The agent's ordering page shows the live available stock (exact
--    quantity) and the regular price.
--
-- No new table: both writes go through security-definer functions that
-- check the caller is the agent of that customer. Nothing else changes.
-- =====================================================================

-- ---------------------------------------------------------------------
-- A. Add a customer
-- ---------------------------------------------------------------------
create or replace function app.agent_add_customer(p jsonb)
returns uuid
language plpgsql security definer set search_path = app, public as $$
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
    jsonb_build_object('customer_id', v_id, 'agent_id', a.id));
  return v_id;
end $$;

comment on function app.agent_add_customer(jsonb) is
  'Agent app: add a new customer. Saved as pending and linked to the agent; staff approve it (terms, price list) before anyone can order.';

-- ---------------------------------------------------------------------
-- B. One of my customers, for the "Edit details" screen: only what the
--    agent may see (same levels as app.agent_customers_list)
-- ---------------------------------------------------------------------
create or replace function app.agent_customer_get(p_customer uuid)
returns jsonb
language plpgsql stable security definer set search_path = app, public as $$
declare a app.agents := app.agent_me(); v_lvl text := app.field('ag_customer'); v jsonb;
begin
  if a.id is null or a.portal_locked_at is not null then raise exception 'Not an agent.' using errcode = 'P0001'; end if;
  select jsonb_build_object(
      'id', c.id, 'name', c.name, 'business_type', c.business_type, 'status', c.status,
      'level', v_lvl,
      'contact_person', case when v_lvl in ('contact', 'address', 'balance') then c.contact_person end,
      'phone', case when v_lvl in ('contact', 'address', 'balance') then c.phone end,
      'email', case when v_lvl in ('contact', 'address', 'balance') then c.email end,
      'address', case when v_lvl in ('address', 'balance') then c.address end,
      'can_edit', a.status = 'active' and c.status in ('pending', 'approved') and not c.is_employee_account)
    into v
    from app.customers c
    where c.id = p_customer and c.id = any (app.agent_customer_ids(a.id)) and c.deleted_at is null;
  return v;   -- null: not one of my customers
end $$;

create or replace function app.agent_update_customer(p_customer uuid, p jsonb)
returns uuid
language plpgsql security definer set search_path = app, public as $$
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
    jsonb_build_object('customer_id', c.id, 'agent_id', a.id));
  return c.id;
end $$;

comment on function app.agent_update_customer(uuid, jsonb) is
  'Agent app: change the contact details (name, contact person, phone, email, address) of one of my customers. Never terms, prices or status.';

-- ---------------------------------------------------------------------
-- C. Approval: tell the agent of a customer that already has one
--    (same function as before, with the two notify_agent lines added)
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
  if not p_approve then
    update app.customers set status = 'rejected' where id = p_customer;
    perform app.notify_customer(p_customer, 'account_rejected', 'Your Sunny Foods account was not approved', null, '/');
    if c.agent_id is not null then
      perform app.notify_agent(c.agent_id, 'customer_rejected', c.name || ' was not approved by Sunny Foods', null, '/customers');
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
    perform app.notify_agent(c.agent_id, 'referral_approved', c.name || ' was approved — you can order for this customer now', null, '/customers');
  elsif c.referral_code_used is not null then
    select id into v_agent from app.agents
      where upper(referral_code) = upper(c.referral_code_used) and status = 'active' and referral_active and deleted_at is null;
    if v_agent is not null then
      insert into app.agent_customers (agent_id, customer_id, source) values (v_agent, p_customer, 'referral');
      update app.customers set agent_id = v_agent where id = p_customer;
      perform app.notify_agent(v_agent, 'referral_approved', c.name || ' was approved and linked to you', null, '/customers');
    end if;
  end if;
  perform app.notify_customer(p_customer, 'account_approved', 'Your Sunny Foods account is approved — you can order now', null, '/');
end $$;

-- ---------------------------------------------------------------------
-- D. Ordering page for agents: live available stock and the regular price
--    (Earvin, 2026-12-15: "need to see the real time stock of existing
--    product and their regular price"). Agents and brokers see the exact
--    available quantity (stock minus what open orders hold) where their
--    Stock switch is still on the first-build default "Badge only".
--    The catalog never shows a quantity below 0. Customers keep the badge.
-- ---------------------------------------------------------------------
update app.field_visibility set value = 'exact'
  where role_key in ('agent', 'broker') and field = 'ag_stock' and value = 'badge' and deleted_at is null;

create or replace function app.portal_catalog(p_customer uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'app', 'public'
AS $function$
declare
  v_area text := app.my_area(); c app.customers;
  v_prices text; v_stock text; v_cats jsonb; v_products text;
begin
  select * into c from app.customers where id = p_customer;
  if v_area = 'portal' then
    if not (p_customer = any (app.my_customer_ids())) then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
    v_prices := case when c.status = 'approved' then 'customer' else 'hidden' end;
    v_stock := 'badge'; v_products := 'all';
  elsif v_area = 'agent' then
    if p_customer is not null and not (p_customer = any (app.agent_customer_ids(app.my_agent_id()))) then
      raise exception 'Not allowed.' using errcode = 'P0001';
    end if;
    v_prices := app.field('ag_prices'); v_stock := app.field('ag_stock'); v_products := app.field('ag_products');
    v_cats := coalesce(nullif(app.field('ag_categories'), '')::jsonb, '[]'::jsonb);
    if p_customer is null and v_prices = 'customer' then v_prices := 'regular'; end if;
  elsif v_area = 'internal' then
    v_prices := case when app.field_on('price') then 'customer' else 'hidden' end;
    v_stock := case when app.field_on('stock_qty') then 'exact' else 'badge' end; v_products := 'all';
  else
    -- not logged in / unknown: browse without prices
    v_prices := 'hidden'; v_stock := 'badge'; v_products := 'all';
  end if;

  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', p.id, 'sku', p.sku, 'name', p.name, 'name_zh_hans', p.name_zh_hans, 'name_zh_hant', p.name_zh_hant, 'name_tl', p.name_tl,
      'description', p.description, 'description_zh_hans', p.description_zh_hans, 'description_zh_hant', p.description_zh_hant,
      'description_tl', p.description_tl,
      'category_id', p.category_id, 'category', cat.name, 'category_zh_hans', cat.name_zh_hans, 'category_zh_hant', cat.name_zh_hant,
      'category_tl', cat.name_tl, 'category_sort', cat.sort,
      'photo_path', p.photo_path, 'unit', p.unit, 'pack_weight_g', p.pack_weight_g, 'storage', p.storage,
      'price', case v_prices when 'hidden' then null when 'regular' then p.default_price
                 else (select unit_price from app.price_for(p_customer, p.id)) end,
      'regular_price', case when v_prices = 'hidden' then null else p.default_price end,
      'stock_badge', case when v_stock = 'hidden' then null else app.stock_badge(p.id) end,
      'stock_qty', case when v_stock = 'exact' then greatest(app.product_stock(p.id) - app.product_reserved(p.id), 0) end
    ) order by cat.sort, p.name)
    from app.products p left join app.categories cat on cat.id = p.category_id
    where p.active and p.deleted_at is null and p.archived_at is null
      and (v_products = 'all' or p.category_id in (select (x #>> '{}')::uuid from jsonb_array_elements(v_cats) x))
  ), '[]'::jsonb);
end $function$;

revoke execute on function app.agent_add_customer(jsonb), app.agent_customer_get(uuid), app.agent_update_customer(uuid, jsonb) from public, anon;
grant execute on function app.agent_add_customer(jsonb), app.agent_customer_get(uuid), app.agent_update_customer(uuid, jsonb) to authenticated;
