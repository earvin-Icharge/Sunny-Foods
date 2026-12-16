-- =====================================================================
-- 0034 (2026-12-16): fault from 0033, found by the review Earvin asked for ("Check the recent changes if there
-- are any bugs").
--
-- 0033 made "only the Owner can change Owner accounts" hold for everyone who is not the Owner, and asked
-- app.my_role() who the caller is. Inside the agent app and the order app the boss counts as an agent or a
-- customer (0029), so my_role() answers 'agent' / 'customer' there, and the rule refused the boss changing HIS OWN
-- account in those two apps: the language choice was not saved (no message), and "set a new password" stayed
-- on its page. In the staff app everything worked.
--
-- Fix: the two Owner rules ask for the caller's REAL role (his profile). Everything else is unchanged: inside the
-- agent or order app the boss can still only change his own name, phone and language (the "Not allowed." rule
-- below still uses the role he has in that app).
-- =====================================================================

create or replace function app.guard_profiles() returns trigger
language plpgsql security definer set search_path = app, public as $$
declare
  v_my_role text := app.my_role();
  v_real_role text := (select role_key from app.profiles where id = auth.uid() and active and deleted_at is null);
  v_owners int;
begin
  -- Only the Owner can change Owner accounts or make an Owner; nobody else can change their own role.
  if auth.uid() is not null and v_real_role is distinct from 'owner' then
    if (tg_op = 'UPDATE' and old.role_key = 'owner') or new.role_key = 'owner' then
      raise exception 'Only the Owner can change Owner accounts.' using errcode = 'P0001';
    end if;
    if tg_op = 'UPDATE' and new.id = auth.uid() and new.role_key is distinct from old.role_key then
      raise exception 'You cannot change your own role.' using errcode = 'P0001';
    end if;
  end if;
  -- Everyone but the Owner and people who manage users may only edit their own language/name/phone.
  if tg_op = 'UPDATE' and auth.uid() is not null and v_my_role is distinct from 'owner'
     and not (app.can('settings', 3::smallint)) then
    if new.id <> auth.uid() or new.role_key is distinct from old.role_key or new.active is distinct from old.active
       or new.customer_id is distinct from old.customer_id or new.agent_id is distinct from old.agent_id
       or new.is_employee is distinct from old.is_employee then
      raise exception 'Not allowed.' using errcode = 'P0001';
    end if;
  end if;
  -- There must always be at least 1 active Owner.
  if tg_op = 'UPDATE' and old.role_key = 'owner' and old.active and old.deleted_at is null
     and (new.role_key <> 'owner' or not new.active or new.deleted_at is not null) then
    select count(*) into v_owners from app.profiles
      where role_key = 'owner' and active and deleted_at is null and id <> old.id;
    if v_owners = 0 then
      raise exception 'This is the last active Owner. Add another Owner first.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
