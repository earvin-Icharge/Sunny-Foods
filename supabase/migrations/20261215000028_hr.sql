-- =====================================================================
-- 0028 HR PART (asked by Earvin, 2026-12-15)
-- Employees, attendance, leaves, disciplinary records (with the signed
-- copy), salary and government amounts. Record keeping only: the app
-- does not compute payroll.
--
-- Who may open it: the boss (Owner) and people with the new "hr" access
-- module (the new role "HR"). Nobody else: not Admin, office, warehouse
-- or driver. Only the Owner can give or take away HR access.
-- HR enters everything; employees see nothing in the app.
-- Levels on module "hr": 1 view, 2 add, 3 edit, 4+ remove.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Access: module "hr" + role "HR"
-- ---------------------------------------------------------------------
alter table app.role_permissions drop constraint role_permissions_module_check;
alter table app.role_permissions add constraint role_permissions_module_check check (module in (
  'dashboard','orders','customers','products','inventory','packing',
  'deliveries','payments','vouchers','agents','reports','trash','settings','hr'));

insert into app.roles (key, name, area, is_builtin, is_agent_role, sort)
values ('hr', 'HR', 'internal', true, false, 6)
on conflict (key) do nothing;

insert into app.role_permissions (role_key, module, level, scope) values ('hr', 'hr', 5, 'all')
on conflict (role_key, module) do update set level = excluded.level, scope = excluded.scope, deleted_at = null;

create or replace function app.hr_can(p_min smallint default 1) returns boolean
language sql stable set search_path = app, public as $$
  select app.is_staff() and app.can('hr', p_min)
$$;

-- Fix of an old fault found while testing this migration: guard_permissions (0002) is shared by 5 tables
-- and named columns that only some of them have ("record new has no field user_id"), so an Admin with
-- Master Control could not save ANY access change. Same rules as before, read per table.
create or replace function app.guard_permissions() returns trigger
language plpgsql security definer set search_path = app, public as $$
declare v jsonb := to_jsonb(new);
begin
  if auth.uid() is null or app.is_owner() then return new; end if;
  if not app.can('settings', 5::smallint) then
    raise exception 'Only the Owner (or an Admin with Master Control access) can change access.' using errcode = 'P0001';
  end if;
  if tg_table_name in ('role_permissions','field_visibility') and (v ->> 'role_key') in ('owner','admin') then
    raise exception 'Only the Owner can change Owner/Admin access.' using errcode = 'P0001';
  end if;
  if tg_table_name = 'user_permission_overrides' and ((v ->> 'user_id')::uuid = auth.uid()
     or exists (select 1 from app.profiles where id = (v ->> 'user_id')::uuid and role_key in ('owner','admin'))) then
    raise exception 'You cannot change your own access or an Owner/Admin''s access.' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- Only the Owner can give or take away HR access (a role's HR level, or one person's).
create or replace function app.guard_hr_access() returns trigger
language plpgsql security definer set search_path = app, public as $$
begin
  if auth.uid() is null or app.is_owner() then return new; end if;
  if new.module is not distinct from 'hr' then
    raise exception 'Only the Owner can change HR access.' using errcode = 'P0001';
  end if;
  if tg_op = 'UPDATE' then
    if old.module is not distinct from 'hr' then
      raise exception 'Only the Owner can change HR access.' using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger role_permissions_guard_hr before insert or update on app.role_permissions
  for each row execute function app.guard_hr_access();
create trigger upo_guard_hr before insert or update on app.user_permission_overrides
  for each row execute function app.guard_hr_access();

-- Only the Owner can put a person into, or take a person out of, a role that has HR access.
create or replace function app.guard_hr_role() returns trigger
language plpgsql security definer set search_path = app, public as $$
declare v_roles text[];
begin
  if auth.uid() is null or app.is_owner() then return new; end if;
  if tg_op = 'INSERT' then
    v_roles := array[new.role_key];
  elsif new.role_key is distinct from old.role_key then
    v_roles := array[new.role_key, old.role_key];
  else
    return new;
  end if;
  if exists (select 1 from app.role_permissions rp
             where rp.role_key = any (v_roles) and rp.module = 'hr' and rp.level > 0 and rp.deleted_at is null) then
    raise exception 'Only the Owner can give or remove the HR role.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger profiles_guard_hr before insert or update of role_key on app.profiles
  for each row execute function app.guard_hr_role();

-- ---------------------------------------------------------------------
-- 2. Employees (with or without a login to the app)
-- ---------------------------------------------------------------------
create table app.hr_employees (
  id uuid primary key default gen_random_uuid(),
  full_name text not null check (length(trim(full_name)) > 0),
  position text not null default '',
  status text not null default 'probationary'
    check (status in ('probationary','regular','contractual','project_based','resigned')),
  date_hired date,
  date_ended date,
  sss_no text not null default '',
  philhealth_no text not null default '',
  pagibig_no text not null default '',
  tin text not null default '',
  profile_id uuid references app.profiles (id),   -- the person's own staff login, if they have one
  check (date_ended is null or date_hired is null or date_ended >= date_hired)
);
select app.make_business_table('hr_employees');
create unique index hr_employees_profile_uq on app.hr_employees (profile_id) where profile_id is not null and deleted_at is null;
create index hr_employees_name_idx on app.hr_employees (full_name);

-- Is this employee record the caller's own? (Their salary and disciplinary records are for the boss only.)
create or replace function app.hr_own(p_employee uuid) returns boolean
language sql stable security definer set search_path = app, public as $$
  select exists (select 1 from app.hr_employees e where e.id = p_employee and e.profile_id = auth.uid())
$$;

-- Salary, government amounts, loans, 13th month and disciplinary records.
create or replace function app.hr_can_private(p_employee uuid, p_min smallint default 1) returns boolean
language sql stable set search_path = app, public as $$
  select app.hr_can(p_min) and (app.is_owner() or not app.hr_own(p_employee))
$$;

-- A person with HR access cannot change or unlink the employee record that is their own.
create or replace function app.hr_employees_guard() returns trigger
language plpgsql security definer set search_path = app, public as $$
begin
  if auth.uid() is null or app.is_owner() then return new; end if;
  if tg_op = 'UPDATE' and old.profile_id = auth.uid() then
    raise exception 'This is your own employee record. Only the boss can change it.' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger hr_employees_guard before update on app.hr_employees
  for each row execute function app.hr_employees_guard();

-- ---------------------------------------------------------------------
-- 3. Attendance: one line per employee per day, typed in by HR
-- ---------------------------------------------------------------------
create table app.hr_attendance (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references app.hr_employees (id),
  day date not null,
  time_in time,
  time_out time,
  note text not null default '',
  check (time_in is not null or time_out is not null or length(trim(note)) > 0)
);
select app.make_business_table('hr_attendance');
create unique index hr_attendance_day_uq on app.hr_attendance (employee_id, day) where deleted_at is null;
create index hr_attendance_day_idx on app.hr_attendance (day);

-- ---------------------------------------------------------------------
-- 4. Leaves (types as in the iCharge app)
-- Service incentive leave: 5 days a year once the employee is regular, no carry-over.
-- ---------------------------------------------------------------------
create table app.hr_leaves (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references app.hr_employees (id),
  leave_type text not null check (leave_type in ('service_incentive','maternity','paternity','solo_parent')),
  start_date date not null,
  end_date date not null,
  half_day boolean not null default false,
  days numeric(5,1) not null check (days > 0),
  reason text not null default '',
  check (end_date >= start_date)
);
select app.make_business_table('hr_leaves');
create index hr_leaves_employee_idx on app.hr_leaves (employee_id, start_date);

create or replace function app.hr_sil_days() returns numeric
language sql immutable as $$ select 5::numeric $$;

-- Days of service incentive leave for one employee in one year (the year of the first day of the leave).
create or replace function app.hr_leave_balance(p_employee uuid, p_year int, out entitled numeric, out used numeric, out remaining numeric)
language sql stable set search_path = app, public as $$
  select e.entitled, u.used, e.entitled - u.used
  from (select case when exists (select 1 from app.hr_employees where id = p_employee and status = 'regular' and deleted_at is null)
                    then app.hr_sil_days() else 0 end as entitled) e,
       (select coalesce(sum(days), 0) as used from app.hr_leaves
        where employee_id = p_employee and leave_type = 'service_incentive' and deleted_at is null
          and extract(year from start_date)::int = p_year) u
$$;

create or replace function app.hr_leaves_check() returns trigger
language plpgsql security definer set search_path = app, public as $$
declare
  v_span int := new.end_date - new.start_date + 1;
  v_status text;
  v_used numeric;
begin
  if new.deleted_at is not null then return new; end if;
  if new.half_day then
    if new.start_date <> new.end_date or new.days <> 0.5 then
      raise exception 'A half day is one date and counts as 0.5 day.' using errcode = 'P0001';
    end if;
  elsif new.days <> trunc(new.days) then
    raise exception 'Days must be a whole number (use Half day for 0.5).' using errcode = 'P0001';
  end if;
  if new.days > v_span then
    raise exception 'Days (%) is more than the dates cover (%).', new.days, v_span using errcode = 'P0001';
  end if;
  if new.leave_type = 'service_incentive' then
    select status into v_status from app.hr_employees where id = new.employee_id;
    if v_status is distinct from 'regular' then
      raise exception 'Service incentive leave starts once the employee is Regular.' using errcode = 'P0001';
    end if;
    select coalesce(sum(days), 0) into v_used from app.hr_leaves
      where employee_id = new.employee_id and leave_type = 'service_incentive' and deleted_at is null
        and id <> new.id and extract(year from start_date) = extract(year from new.start_date);
    if v_used + new.days > app.hr_sil_days() then
      raise exception 'Not enough service incentive leave: % of % days left this year.',
        (app.hr_sil_days() - v_used), app.hr_sil_days() using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;
create trigger hr_leaves_check before insert or update on app.hr_leaves
  for each row execute function app.hr_leaves_check();

-- ---------------------------------------------------------------------
-- 5. Disciplinary records + the signed copy (file in private storage)
-- ---------------------------------------------------------------------
create table app.hr_discipline (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references app.hr_employees (id),
  record_type text not null check (record_type in ('incident_report','nte','verbal_warning','written_warning','decision')),
  case_date date not null,
  details text not null check (length(trim(details)) > 0),
  decision text not null default '',
  signed_copy_path text,
  signed_copy_name text,
  signed_copy_at timestamptz,
  signed_copy_by uuid,
  -- the file can only sit in this record's own private folder (the server makes the path, never the browser)
  check (signed_copy_path is null or signed_copy_path like 'hr/discipline/' || id::text || '/%')
);
select app.make_business_table('hr_discipline');
create index hr_discipline_employee_idx on app.hr_discipline (employee_id, case_date desc);

-- ---------------------------------------------------------------------
-- 6. Salary (amount + the date it starts; older lines stay as history)
-- ---------------------------------------------------------------------
create table app.hr_salaries (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references app.hr_employees (id),
  effective_from date not null,
  pay_basis text not null default 'monthly' check (pay_basis in ('monthly','daily')),
  basic_salary numeric(12,2) not null check (basic_salary >= 0),
  allowances numeric(12,2) not null default 0 check (allowances >= 0),
  note text not null default ''
);
select app.make_business_table('hr_salaries');
create unique index hr_salaries_from_uq on app.hr_salaries (employee_id, effective_from) where deleted_at is null;

-- ---------------------------------------------------------------------
-- 7. Government amounts: monthly contributions + tax, loans, 13th month pay
-- ---------------------------------------------------------------------
create table app.hr_contributions (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references app.hr_employees (id),
  month date not null check (extract(day from month) = 1),
  sss_ee numeric(12,2) not null default 0 check (sss_ee >= 0),
  sss_er numeric(12,2) not null default 0 check (sss_er >= 0),
  philhealth_ee numeric(12,2) not null default 0 check (philhealth_ee >= 0),
  philhealth_er numeric(12,2) not null default 0 check (philhealth_er >= 0),
  pagibig_ee numeric(12,2) not null default 0 check (pagibig_ee >= 0),
  pagibig_er numeric(12,2) not null default 0 check (pagibig_er >= 0),
  tax numeric(12,2) not null default 0 check (tax >= 0)
);
select app.make_business_table('hr_contributions');
create unique index hr_contributions_month_uq on app.hr_contributions (employee_id, month) where deleted_at is null;
create index hr_contributions_month_idx on app.hr_contributions (month);

create table app.hr_loans (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references app.hr_employees (id),
  kind text not null check (kind in ('sss','pagibig')),
  label text not null default '',
  amount numeric(12,2) not null check (amount > 0),
  monthly_payment numeric(12,2) not null default 0 check (monthly_payment >= 0),
  balance numeric(12,2) not null check (balance >= 0),
  start_date date,
  check (balance <= amount)
);
select app.make_business_table('hr_loans');
create index hr_loans_employee_idx on app.hr_loans (employee_id);

create table app.hr_thirteenth (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references app.hr_employees (id),
  year int not null check (year between 2000 and 2100),
  amount numeric(12,2) not null check (amount >= 0),
  paid_on date
);
select app.make_business_table('hr_thirteenth');
create unique index hr_thirteenth_year_uq on app.hr_thirteenth (employee_id, year) where deleted_at is null;

-- ---------------------------------------------------------------------
-- 8. Removing a record (it is kept, marked as removed) needs level 4+
-- ---------------------------------------------------------------------
create or replace function app.hr_guard_remove() returns trigger
language plpgsql security definer set search_path = app, public as $$
begin
  if auth.uid() is null then return new; end if;
  if (new.deleted_at is null) <> (old.deleted_at is null) and not app.hr_can(4::smallint) then
    raise exception 'You are not allowed to remove HR records.' using errcode = 'P0001';
  end if;
  return new;
end $$;

-- ---------------------------------------------------------------------
-- 9. Access rules (RLS). make_business_table switched RLS on for every table above.
-- ---------------------------------------------------------------------
create policy hr_employees_read on app.hr_employees for select to authenticated using (app.hr_can(1::smallint));
create policy hr_employees_insert on app.hr_employees for insert to authenticated with check (app.hr_can(2::smallint));
create policy hr_employees_update on app.hr_employees for update to authenticated
  using (app.hr_can(3::smallint)) with check (app.hr_can(3::smallint));

create policy hr_attendance_read on app.hr_attendance for select to authenticated using (app.hr_can(1::smallint));
create policy hr_attendance_insert on app.hr_attendance for insert to authenticated with check (app.hr_can(2::smallint));
create policy hr_attendance_update on app.hr_attendance for update to authenticated
  using (app.hr_can(3::smallint)) with check (app.hr_can(3::smallint));

create policy hr_leaves_read on app.hr_leaves for select to authenticated using (app.hr_can(1::smallint));
create policy hr_leaves_insert on app.hr_leaves for insert to authenticated with check (app.hr_can(2::smallint));
create policy hr_leaves_update on app.hr_leaves for update to authenticated
  using (app.hr_can(3::smallint)) with check (app.hr_can(3::smallint));

do $$
declare t text;
begin
  -- private tables: not for the HR person's own record
  foreach t in array array['hr_discipline','hr_salaries','hr_contributions','hr_loans','hr_thirteenth'] loop
    execute format('create policy %I on app.%I for select to authenticated using (app.hr_can_private(employee_id, 1::smallint))', t || '_read', t);
    execute format('create policy %I on app.%I for insert to authenticated with check (app.hr_can_private(employee_id, 2::smallint))', t || '_insert', t);
    execute format('create policy %I on app.%I for update to authenticated using (app.hr_can_private(employee_id, 3::smallint)) with check (app.hr_can_private(employee_id, 3::smallint))', t || '_update', t);
  end loop;
  foreach t in array array['hr_employees','hr_attendance','hr_leaves','hr_discipline','hr_salaries','hr_contributions','hr_loans','hr_thirteenth'] loop
    execute format('create trigger %I before update on app.%I for each row execute function app.hr_guard_remove()', t || '_guard_remove', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 10. History (audit log): lines about HR records are for the Owner only.
-- Before this, anyone who may open Trash (for example Admin) could read every history line.
-- ---------------------------------------------------------------------
drop policy audit_read on app.audit_log;
create policy audit_read on app.audit_log for select to authenticated using (
  app.is_staff() and case when table_name like 'hr\_%' then app.is_owner()
    else (app.can('trash', 1::smallint) or app.can('settings', 5::smallint)) end);

grant execute on function app.hr_can(smallint), app.hr_own(uuid), app.hr_can_private(uuid, smallint),
  app.hr_leave_balance(uuid, int), app.hr_sil_days() to authenticated, sf_app;
