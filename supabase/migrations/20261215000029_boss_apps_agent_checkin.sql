-- =====================================================================
-- 0029 BOSS IN THE AGENT AND ORDER APPS + AGENT CHECK-IN WITH LOCATION
-- (Earvin, 2026-12-15)
--
-- A. The boss (Owner) logs in to the agent app and the order app with the
--    same boss login and uses them FOR REAL, with his own agent record and
--    his own customer record. Inside those apps he is an agent / a customer:
--    he sees and does only what that agent / customer may. In the staff app
--    nothing changes.
--    How: the app server says which app the request is for (setting
--    "sf.acting_area", per transaction). Only an Owner can act; the setting
--    is ignored for everyone else. Acting can only LOWER what the boss sees.
--
-- B. Agents check in and check out; the phone's location is saved each time.
--    Seen by the agent himself, the boss and HR only.
-- =====================================================================

-- ---------------------------------------------------------------------
-- A1. The boss's own records
-- ---------------------------------------------------------------------
alter table app.profiles
  add column if not exists own_agent_id uuid default null references app.agents (id),
  add column if not exists own_customer_id uuid default null references app.customers (id);

comment on column app.profiles.own_agent_id is 'Owner only: the agent record he uses in the agent app with his boss login';
comment on column app.profiles.own_customer_id is 'Owner only: the customer record he uses in the order app with his boss login';

-- Only an Owner has these links, and only he sets them (through app.set_own_agent / app.set_own_customer).
create or replace function app.guard_profile_own_links() returns trigger
language plpgsql security definer set search_path = app, public as $$
begin
  if new.role_key <> 'owner' then
    new.own_agent_id := null;
    new.own_customer_id := null;
    return new;
  end if;
  if auth.uid() is not null and not (new.id = auth.uid() and app.is_owner()) then
    if tg_op = 'INSERT' and (new.own_agent_id is not null or new.own_customer_id is not null) then
      raise exception 'Only the Owner can link his own agent or customer record.' using errcode = 'P0001';
    end if;
    if tg_op = 'UPDATE' and (new.own_agent_id is distinct from old.own_agent_id or new.own_customer_id is distinct from old.own_customer_id) then
      raise exception 'Only the Owner can link his own agent or customer record.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger profiles_own_links before insert or update on app.profiles
  for each row execute function app.guard_profile_own_links();

-- ---------------------------------------------------------------------
-- A2. Which app is the boss using right now?
-- ---------------------------------------------------------------------
-- 'agent' or 'portal' when an Owner is using that app; null for everybody else and in the staff app.
create or replace function app.acting_area() returns text
language sql stable security definer set search_path = app, public as $$
  select s.a from (select nullif(current_setting('sf.acting_area', true), '') as a) s
  where s.a in ('agent', 'portal')
    and exists (select 1 from app.profiles p where p.id = auth.uid() and p.role_key = 'owner' and p.active and p.deleted_at is null)
$$;

-- The role the boss has inside that app: his agent record's role, or customer.
create or replace function app.acting_role() returns text
language sql stable security definer set search_path = app, public as $$
  select case app.acting_area()
    when 'agent' then coalesce((select a.role_key from app.profiles p join app.agents a on a.id = p.own_agent_id
                                where p.id = auth.uid() and a.deleted_at is null), 'agent')
    when 'portal' then 'customer'
  end
$$;

create or replace function app.acting_perm(p_module text) returns smallint
language sql stable security definer set search_path = app, public as $$
  select rp.level from app.role_permissions rp join app.roles r on r.key = rp.role_key
  where rp.role_key = app.acting_role() and rp.module = p_module and rp.deleted_at is null and r.active
$$;

create or replace function app.acting_scope(p_module text) returns text
language sql stable security definer set search_path = app, public as $$
  select rp.scope from app.role_permissions rp
  where rp.role_key = app.acting_role() and rp.module = p_module and rp.deleted_at is null
$$;

create or replace function app.acting_field(p_field text) returns text
language sql stable security definer set search_path = app, public as $$
  select f.value from app.field_visibility f
  where f.role_key = app.acting_role() and f.field = p_field and f.deleted_at is null
$$;

-- ---------------------------------------------------------------------
-- A3. The "who am I" rules follow the app the boss is using.
--     For everybody else each rule answers exactly as before.
-- ---------------------------------------------------------------------
create or replace function app.my_role() returns text
language sql stable security definer set search_path = app, public as $$
  select coalesce(app.acting_role(),
    (select role_key from app.profiles where id = auth.uid() and active and deleted_at is null))
$$;

create or replace function app.my_area() returns text
language sql stable security definer set search_path = app, public as $$
  select coalesce(app.acting_area(),
    (select r.area from app.profiles p join app.roles r on r.key = p.role_key
     where p.id = auth.uid() and p.active and p.deleted_at is null and r.active))
$$;

create or replace function app.perm(p_module text) returns smallint
language sql stable as $$
  select coalesce(case when app.acting_area() is null then app.perm_for(auth.uid(), p_module)
                       else app.acting_perm(p_module) end, 0::smallint)
$$;

create or replace function app.scope(p_module text) returns text
language sql stable as $$
  select coalesce(case when app.acting_area() is null then app.scope_for(auth.uid(), p_module)
                       else app.acting_scope(p_module) end, 'own')
$$;

create or replace function app.field(p_field text) returns text
language sql stable as $$
  select coalesce(case when app.acting_area() is null then app.field_for(auth.uid(), p_field)
                       else app.acting_field(p_field) end, 'off')
$$;

create or replace function app.my_customer_ids() returns uuid[]
language sql stable security definer set search_path = app, public as $$
  select case
    when app.acting_area() = 'portal' then coalesce(
      (select array[c.id] from app.profiles p join app.customers c on c.id = p.own_customer_id
       where p.id = auth.uid() and p.active and c.deleted_at is null), '{}'::uuid[])
    when app.acting_area() = 'agent' then '{}'::uuid[]
    else (select coalesce(array_agg(cu.customer_id), '{}') from app.customer_users cu
          join app.profiles p on p.id = cu.profile_id
          where cu.profile_id = auth.uid() and cu.deleted_at is null and p.active)
  end
$$;

create or replace function app.my_agent_id() returns uuid
language sql stable security definer set search_path = app, public as $$
  select a.id from app.profiles p
  join app.agents a on a.id = case when app.acting_area() = 'agent' then p.own_agent_id
                                   when app.acting_area() is null then p.agent_id end
  where p.id = auth.uid() and p.active and a.deleted_at is null and a.portal_locked_at is null
$$;

create or replace function app.agent_me() returns app.agents
language sql stable security definer set search_path = app, public as $$
  select a.* from app.profiles p
  join app.agents a on a.id = case when app.acting_area() = 'agent' then p.own_agent_id
                                   when app.acting_area() is null then p.agent_id end
  where p.id = auth.uid() and p.active and a.deleted_at is null
$$;

-- ---------------------------------------------------------------------
-- A4. The boss chooses his own records (staff app, Owner only). null = remove the link.
-- ---------------------------------------------------------------------
create or replace function app.set_own_agent(p_agent uuid) returns void
language plpgsql security definer set search_path = app, public as $$
declare a app.agents;
begin
  if not app.is_owner() then
    raise exception 'Only the Owner can do this.' using errcode = 'P0001';
  end if;
  if p_agent is not null then
    select * into a from app.agents where id = p_agent and deleted_at is null;
    if not found then raise exception 'Agent not found.' using errcode = 'P0001'; end if;
    if a.profile_id is not null then
      raise exception 'This agent already has its own login. Choose an agent record without a login.' using errcode = 'P0001';
    end if;
    if exists (select 1 from app.profiles where own_agent_id = p_agent and id <> auth.uid()) then
      raise exception 'This agent record is already used by another Owner.' using errcode = 'P0001';
    end if;
  end if;
  update app.profiles set own_agent_id = p_agent where id = auth.uid();
end $$;

create or replace function app.set_own_customer(p_customer uuid) returns void
language plpgsql security definer set search_path = app, public as $$
declare c app.customers;
begin
  if not app.is_owner() then
    raise exception 'Only the Owner can do this.' using errcode = 'P0001';
  end if;
  if p_customer is not null then
    select * into c from app.customers where id = p_customer and deleted_at is null;
    if not found then raise exception 'Customer not found.' using errcode = 'P0001'; end if;
    if c.is_employee_account then
      raise exception 'An employee account cannot be used. Choose a normal customer record.' using errcode = 'P0001';
    end if;
  end if;
  update app.profiles set own_customer_id = p_customer where id = auth.uid();
end $$;

-- An agent record the boss uses himself cannot also get a separate login (same rules as 0019, one more check).
create or replace function app.create_agent_profile(p_user uuid, p_agent uuid) returns void
language plpgsql security definer set search_path = app, public as $$
declare a app.agents;
begin
  if not (app.is_staff() and app.can('agents', 5::smallint)) then
    raise exception 'You are not allowed to do this.' using errcode = 'P0001';
  end if;
  select * into a from app.agents where id = p_agent and deleted_at is null for update;
  if not found then raise exception 'Agent not found.' using errcode = 'P0001'; end if;
  if a.profile_id is not null then raise exception 'This agent already has a login.' using errcode = 'P0001'; end if;
  if exists (select 1 from app.profiles where own_agent_id = p_agent) then
    raise exception 'An Owner uses this agent record with the boss login. Remove that link first.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from auth.users where id = p_user) then raise exception 'Login not found.' using errcode = 'P0001'; end if;
  if exists (select 1 from app.profiles where id = p_user) then raise exception 'This login is already used.' using errcode = 'P0001'; end if;
  insert into app.profiles (id, full_name, email, phone, role_key, agent_id, must_change_password)
    values (p_user, a.name, a.email, a.phone, a.role_key, a.id, true);
  update app.agents set profile_id = p_user where id = a.id;
end $$;

-- ---------------------------------------------------------------------
-- B. Agent check-in / check-out with location
-- ---------------------------------------------------------------------
create table app.agent_checkins (
  id uuid primary key default gen_random_uuid(),
  agent_id uuid not null references app.agents (id),
  profile_id uuid not null references app.profiles (id),   -- the login that tapped the button
  work_date date not null,                                  -- Manila date of the check-in
  in_at timestamptz not null default now(),
  in_lat numeric(9,6) not null,
  in_lng numeric(9,6) not null,
  in_accuracy_m integer,                                    -- how exact the phone said it was (metres); null = not given
  out_at timestamptz,
  out_lat numeric(9,6),
  out_lng numeric(9,6),
  out_accuracy_m integer,
  constraint agent_checkins_in_place check (in_lat between -90 and 90 and in_lng between -180 and 180),
  constraint agent_checkins_out_place check (out_lat is null or (out_lat between -90 and 90 and out_lng between -180 and 180)),
  constraint agent_checkins_out_whole check ((out_at is null) = (out_lat is null) and (out_at is null) = (out_lng is null)),
  constraint agent_checkins_out_after check (out_at is null or out_at >= in_at)
);
select app.make_business_table('agent_checkins');

-- One open check-in per agent per day (also makes a double tap safe).
create unique index agent_checkins_open_uq on app.agent_checkins (agent_id, work_date) where out_at is null and deleted_at is null;
create index agent_checkins_day_idx on app.agent_checkins (work_date, agent_id);

-- Read: the agent's own lines; the boss and HR see all. Nobody writes a line directly:
-- lines are made and closed only by app.agent_check() below, and are never edited.
create policy agent_checkins_read on app.agent_checkins for select to authenticated
  using (agent_id = app.my_agent_id() or app.hr_can(1::smallint));

-- Check in ('in') or check out ('out') with the phone's location.
create or replace function app.agent_check(p_kind text, p_lat numeric, p_lng numeric, p_accuracy numeric default null) returns uuid
language plpgsql security definer set search_path = app, public as $$
declare
  v_agent uuid := app.my_agent_id();
  v_status text;
  v_acc integer;
  v_id uuid;
begin
  if v_agent is null then
    raise exception 'Only an agent can check in.' using errcode = 'P0001';
  end if;
  select status into v_status from app.agents where id = v_agent;
  if v_status <> 'active' then
    raise exception 'Your agent account is not active.' using errcode = 'P0001';
  end if;
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then
    raise exception 'The location is missing. Switch on location on your phone and try again.' using errcode = 'P0001';
  end if;
  if p_accuracy is not null and p_accuracy >= 0 then
    v_acc := least(round(p_accuracy), 1000000)::integer;
  end if;
  if p_kind = 'in' then
    if exists (select 1 from app.agent_checkins where agent_id = v_agent and work_date = app.today()
               and out_at is null and deleted_at is null) then
      raise exception 'You are already checked in.' using errcode = 'P0001';
    end if;
    insert into app.agent_checkins (agent_id, profile_id, work_date, in_lat, in_lng, in_accuracy_m)
      values (v_agent, auth.uid(), app.today(), round(p_lat, 6), round(p_lng, 6), v_acc)
      returning id into v_id;
  elsif p_kind = 'out' then
    update app.agent_checkins set out_at = now(), out_lat = round(p_lat, 6), out_lng = round(p_lng, 6), out_accuracy_m = v_acc
      where agent_id = v_agent and work_date = app.today() and out_at is null and deleted_at is null
      returning id into v_id;
    if v_id is null then
      raise exception 'You are not checked in today.' using errcode = 'P0001';
    end if;
  else
    raise exception 'Wrong kind.' using errcode = 'P0001';
  end if;
  return v_id;
end $$;

-- The list for the boss and HR (HR cannot open the Agents part, so the agent's name comes from here).
create or replace function app.agent_checkin_list(p_from date, p_to date, p_agent uuid default null)
returns table (id uuid, agent_id uuid, agent_name text, work_date date,
               in_at timestamptz, in_lat numeric, in_lng numeric, in_accuracy_m integer,
               out_at timestamptz, out_lat numeric, out_lng numeric, out_accuracy_m integer)
language plpgsql stable security definer set search_path = app, public as $$
begin
  if not app.hr_can(1::smallint) then
    raise exception 'You are not allowed to do this.' using errcode = 'P0001';
  end if;
  return query
    select c.id, c.agent_id, a.name, c.work_date, c.in_at, c.in_lat, c.in_lng, c.in_accuracy_m,
           c.out_at, c.out_lat, c.out_lng, c.out_accuracy_m
    from app.agent_checkins c join app.agents a on a.id = c.agent_id
    where c.deleted_at is null and c.work_date between p_from and p_to
      and (p_agent is null or c.agent_id = p_agent)
    order by c.in_at desc
    limit 1000;
end $$;

-- Agent names for the list's filter (boss and HR).
create or replace function app.agent_checkin_agents() returns table (id uuid, name text)
language plpgsql stable security definer set search_path = app, public as $$
begin
  if not app.hr_can(1::smallint) then
    raise exception 'You are not allowed to do this.' using errcode = 'P0001';
  end if;
  return query select a.id, a.name from app.agents a where a.deleted_at is null order by a.name;
end $$;

-- History lines of check-ins hold locations: Owner only, like the HR lines.
drop policy audit_read on app.audit_log;
create policy audit_read on app.audit_log for select to authenticated using (
  app.is_staff() and case when table_name like 'hr\_%' or table_name = 'agent_checkins' then app.is_owner()
    else (app.can('trash', 1::smallint) or app.can('settings', 5::smallint)) end);

revoke execute on function app.set_own_agent(uuid), app.set_own_customer(uuid), app.agent_check(text, numeric, numeric, numeric),
  app.agent_checkin_list(date, date, uuid), app.agent_checkin_agents() from public, anon;
grant execute on function app.acting_area(), app.acting_role(), app.acting_perm(text), app.acting_scope(text), app.acting_field(text),
  app.set_own_agent(uuid), app.set_own_customer(uuid), app.agent_check(text, numeric, numeric, numeric),
  app.agent_checkin_list(date, date, uuid), app.agent_checkin_agents() to authenticated, sf_app;
