-- =====================================================================
-- 0027 STAFF APP: NAMED OUTSIDE ADDRESSES (Earvin, 2026-12-15)
-- Rule 0026 stays: staff accounts need a @sunnyfoods.com.ph email.
-- New: a short list of single outside addresses that are also allowed
-- (for example a boss whose mailbox is at a sister company). One row =
-- one exact address; a whole outside domain can never be allowed.
-- The addresses are data, added on Earvin's request; none is in this file.
-- =====================================================================

create table app.staff_email_exceptions (
  email      text primary key
             check (email = lower(trim(email)) and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  note       text not null default '',
  created_at timestamptz not null default now()
);
comment on table app.staff_email_exceptions is
  'Single outside email addresses allowed to hold a staff account (rule 0026). Rows are added by the system on the boss''s request.';

-- Bosses (Settings, full access) may read the list; nobody writes it from the app.
alter table app.staff_email_exceptions enable row level security;
create policy staff_email_exceptions_read on app.staff_email_exceptions
  for select to authenticated using (app.can('settings', 3::smallint));
grant select on app.staff_email_exceptions to authenticated;

-- True for name@sunnyfoods.com.ph, or for an address on the list (any letter case, outer spaces ignored).
-- Security definer: the triggers and screens that ask may not read the list themselves.
create or replace function app.is_staff_email(p_email text) returns boolean
language sql stable security definer set search_path = app, public as $$
  select coalesce(
    lower(trim(p_email)) ~ ('^[^@[:space:]]+@' || replace(app.staff_email_domain(), '.', '\.') || '$')
    or exists (select 1 from app.staff_email_exceptions x where x.email = lower(trim(p_email))),
    false)
$$;
grant execute on function app.is_staff_email(text) to authenticated, sf_app;
