-- =====================================================================
-- 0033 (Earvin, 2026-12-16): "Remove Admin role" and "Remove Sales but retain Office role, just change the title".
--
-- 1. The built-in Admin role is removed the app's own way (marked deleted, like Trash), with its access rows.
--    Stops if anyone still has it. Master Control can still be given to one person (personal access).
-- 2. "Office / sales staff" is now "Office staff" (only if the boss has not renamed it himself).
-- 3. The safety rules that named the Admin role now hold for everyone who is not the Owner, so a person given
--    Master Control personally also cannot change Owner accounts or their own role (before: only an Admin was
--    stopped; the users page already promised "the database refuses it for everyone else"). Messages no longer
--    name the Admin role.
-- =====================================================================

do $$
begin
  if exists (select 1 from app.profiles where role_key = 'admin') then
    raise exception 'Some accounts still have the Admin role. Give them another role first.';
  end if;
end $$;

update app.role_permissions set deleted_at = now() where role_key = 'admin' and deleted_at is null;
update app.field_visibility set deleted_at = now() where role_key = 'admin' and deleted_at is null;
-- Admin is no longer one of the app's own roles, so it loses the built-in mark first (built-in roles cannot be deleted).
update app.roles set is_builtin = false where key = 'admin' and deleted_at is null;
update app.roles set active = false, deleted_at = now() where key = 'admin' and deleted_at is null;

update app.roles set name = 'Office staff' where key = 'office' and name = 'Office / sales staff';

create or replace function app.guard_profiles() returns trigger
language plpgsql security definer set search_path = app, public as $$
declare
  v_my_role text := app.my_role();
  v_owners int;
begin
  -- Only the Owner can change Owner accounts or make an Owner; nobody else can change their own role.
  if auth.uid() is not null and v_my_role is distinct from 'owner' then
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

create or replace function app.guard_permissions() returns trigger
language plpgsql security definer set search_path = app, public as $$
declare v jsonb := to_jsonb(new);
begin
  if auth.uid() is null or app.is_owner() then return new; end if;
  if not app.can('settings', 5::smallint) then
    raise exception 'Only the Owner (or someone given Master Control) can change access.' using errcode = 'P0001';
  end if;
  if tg_table_name in ('role_permissions','field_visibility') and (v ->> 'role_key') = 'owner' then
    raise exception 'Only the Owner can change Owner access.' using errcode = 'P0001';
  end if;
  if tg_table_name = 'user_permission_overrides' and ((v ->> 'user_id')::uuid = auth.uid()
     or exists (select 1 from app.profiles where id = (v ->> 'user_id')::uuid and role_key = 'owner')) then
    raise exception 'You cannot change your own access or an Owner''s access.' using errcode = 'P0001';
  end if;
  return new;
end $$;
