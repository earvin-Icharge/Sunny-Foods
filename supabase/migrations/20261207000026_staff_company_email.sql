-- =====================================================================
-- 0026 STAFF APP = COMPANY EMAIL ONLY (Earvin, 2026-12-07)
-- Only internal employees use the staff app (app.), so every staff
-- account must use a @sunnyfoods.com.ph email. Agents (internal or
-- external) and order accounts (customers, employee buyers) may use any
-- email. The database refuses the rest, whichever screen is used:
-- self sign-up, boss approval, Settings -> Users, or a role change.
-- =====================================================================

-- The one place that names the company email domain
create or replace function app.staff_email_domain() returns text
language sql immutable as $$ select 'sunnyfoods.com.ph' $$;

-- True only for name@sunnyfoods.com.ph (any letter case, outer spaces ignored)
create or replace function app.is_staff_email(p_email text) returns boolean
language sql immutable set search_path = app, public as $$
  select coalesce(lower(trim(p_email)) ~ ('^[^@[:space:]]+@' || replace(app.staff_email_domain(), '.', '\.') || '$'), false)
$$;

-- Staff profiles (roles of the internal app): new ones, email changes and role changes
create or replace function app.profiles_staff_email() returns trigger
language plpgsql security definer set search_path = app, public as $$
begin
  if (select area from app.roles where key = new.role_key) = 'internal' and not app.is_staff_email(new.email) then
    raise exception 'Staff accounts need a @% email.', app.staff_email_domain() using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists profiles_staff_email on app.profiles;
create trigger profiles_staff_email before insert or update of email, role_key on app.profiles
  for each row execute function app.profiles_staff_email();

-- Staff sign-up requests: refused at the door, so no request waits for the boss
create or replace function app.signup_requests_staff_email() returns trigger
language plpgsql set search_path = app, public as $$
begin
  if new.area = 'internal' and not app.is_staff_email(new.email) then
    raise exception 'Staff accounts need a @% email.', app.staff_email_domain() using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists signup_requests_staff_email on app.signup_requests;
create trigger signup_requests_staff_email before insert or update of email, area on app.signup_requests
  for each row execute function app.signup_requests_staff_email();

grant execute on function app.staff_email_domain(), app.is_staff_email(text) to authenticated, sf_app;
