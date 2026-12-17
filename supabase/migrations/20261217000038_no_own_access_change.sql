-- 0.9.9  A person given Master Control cannot change their own access.
--
-- Before: a person who is not the Owner but has Master Control (settings level 5) was already stopped from
--   changing their own personal access, their own access type (role) and anything of the Owner.
--   They could still change the levels and the hidden-field switches of the access type they hold themselves
--   (for example an Office person with Master Control could raise every Office level), and so raise their own access.
-- Now: for everyone who is not the Owner, the rows of the access type they hold are closed:
--   its levels (role_permissions), its field switches (field_visibility), and switching it on or off (roles).
--   Renaming it stays allowed (a name gives no access). The Owner is not limited.
--   The row as it was BEFORE the change is checked too, so a row cannot be moved away from (or onto) one's own
--   access type, one's own account or the Owner. "Undo" in the change history goes through the same rule.
--
-- One function for 5 tables with different columns: columns are read through to_jsonb (lesson L-028).

create or replace function app.guard_permissions()
returns trigger
language plpgsql
security definer
set search_path to 'app', 'public'
as $function$
declare
  v jsonb := to_jsonb(new);
  o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) end;
  v_mine text;
begin
  if auth.uid() is null or app.is_owner() then return new; end if;
  if not app.can('settings', 5::smallint) then
    raise exception 'Only the Owner (or someone given Master Control) can change access.' using errcode = 'P0001';
  end if;
  if tg_table_name in ('role_permissions','field_visibility') and 'owner' in (v ->> 'role_key', coalesce(o ->> 'role_key', '')) then
    raise exception 'Only the Owner can change Owner access.' using errcode = 'P0001';
  end if;
  if tg_table_name = 'user_permission_overrides' and (auth.uid()::text in (v ->> 'user_id', coalesce(o ->> 'user_id', ''))
     or exists (select 1 from app.profiles where id::text in (v ->> 'user_id', coalesce(o ->> 'user_id', '')) and role_key = 'owner')) then
    raise exception 'You cannot change your own access or an Owner''s access.' using errcode = 'P0001';
  end if;
  -- the access type this person really holds (not the one of an app they are looking at)
  select role_key into v_mine from app.profiles where id = auth.uid();
  if tg_table_name in ('role_permissions','field_visibility') and v_mine in (v ->> 'role_key', coalesce(o ->> 'role_key', '')) then
    raise exception 'You cannot change your own access. Only the Owner can.' using errcode = 'P0001';
  end if;
  if tg_table_name = 'roles' and v_mine in (v ->> 'key', coalesce(o ->> 'key', ''))
     and (tg_op = 'INSERT' or (v - 'name' - 'updated_at') is distinct from (o - 'name' - 'updated_at')) then
    raise exception 'You cannot change your own access. Only the Owner can.' using errcode = 'P0001';
  end if;
  return new;
end $function$;
