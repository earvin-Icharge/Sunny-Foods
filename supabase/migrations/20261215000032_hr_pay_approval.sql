-- =====================================================================
-- 0032 HR SALARY APPROVAL (asked by Earvin, 2026-12-15)
-- "Once HR finish computing salary should notification to boss for confirmation before release of salary."
-- Earvin's answers:
--   * HR sends the period (the app does not compute take-home pay); some employees are paid per day.
--   * Monthly staff: one list a month. Per-day staff: one list a week (separate approvals).
--   * Per-day staff: HR types the days worked; the app shows rate x days.
--   * The boss approves, or sends it back to HR with a note.
--   * After approval the list is locked (only the boss can reopen it); HR then marks it released with the date.
-- A list is a copy of the salary and government amounts HR keeps in the HR records, taken when the
-- list is made and again when HR presses Refresh or Send. Every change goes through the functions below.
-- =====================================================================

create table app.hr_pay_runs (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('monthly','weekly')),
  period_start date not null,
  period_end date not null,
  status text not null default 'draft' check (status in ('draft','sent','returned','approved','released')),
  boss_note text not null default '',
  sent_at timestamptz,
  sent_by uuid,
  decided_at timestamptz,
  decided_by uuid,
  released_on date,
  released_at timestamptz,
  released_by uuid,
  check (kind <> 'monthly' or (extract(day from period_start) = 1
         and period_end = (period_start + interval '1 month' - interval '1 day')::date)),
  check (kind <> 'weekly' or period_end = period_start + 6),
  check (status <> 'released' or released_on is not null)
);
select app.make_business_table('hr_pay_runs');
create unique index hr_pay_runs_period_uq on app.hr_pay_runs (kind, period_start) where deleted_at is null;
create index hr_pay_runs_start_idx on app.hr_pay_runs (period_start desc);

create table app.hr_pay_lines (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references app.hr_pay_runs (id),
  employee_id uuid not null references app.hr_employees (id),
  pay_basis text not null check (pay_basis in ('monthly','daily')),
  rate numeric(12,2) not null check (rate >= 0),
  days numeric(4,1) check (days is null or (days >= 0 and days <= 7 and days * 2 = trunc(days * 2))),
  amount numeric(12,2) not null default 0 check (amount >= 0),
  allowances numeric(12,2) not null default 0 check (allowances >= 0),
  gov_ee numeric(12,2) not null default 0 check (gov_ee >= 0),
  gov_er numeric(12,2) not null default 0 check (gov_er >= 0),
  tax numeric(12,2) not null default 0 check (tax >= 0),
  has_gov boolean not null default false,
  check (pay_basis = 'daily' or days is null)
);
select app.make_business_table('hr_pay_lines');
create unique index hr_pay_lines_uq on app.hr_pay_lines (run_id, employee_id) where deleted_at is null;

-- amount = the monthly salary, or rate x days for per-day staff (days not typed yet = 0)
create or replace function app.hr_pay_lines_amount() returns trigger
language plpgsql set search_path = app, public as $$
begin
  new.amount := case when new.pay_basis = 'daily' then round(new.rate * coalesce(new.days, 0), 2) else new.rate end;
  return new;
end $$;
create trigger hr_pay_lines_amount before insert or update on app.hr_pay_lines
  for each row execute function app.hr_pay_lines_amount();

-- Read only through the rules below; every change goes through the functions (no insert/update rules).
create policy hr_pay_runs_read on app.hr_pay_runs for select to authenticated using (app.hr_can(1::smallint));
create policy hr_pay_lines_read on app.hr_pay_lines for select to authenticated using (app.hr_can_private(employee_id, 1::smallint));

-- ---------------------------------------------------------------------
-- Who is on a list, with the amounts from the HR records (internal): employed in the period, with a
-- salary line of the list's kind (monthly / per day) started by the period's last day.
-- ---------------------------------------------------------------------
create or replace function app.hr_pay_source(p_run uuid) returns table (employee_id uuid, pay_basis text, rate numeric,
  allowances numeric, gov_ee numeric, gov_er numeric, tax numeric, has_gov boolean)
language sql stable security definer set search_path = app, public as $$
  select e.id, s.pay_basis, s.basic_salary, s.allowances,
    coalesce(c.sss_ee + c.philhealth_ee + c.pagibig_ee, 0), coalesce(c.sss_er + c.philhealth_er + c.pagibig_er, 0),
    coalesce(c.tax, 0), c.id is not null
  from app.hr_pay_runs r
  join app.hr_employees e on e.deleted_at is null
  join lateral (select x.pay_basis, x.basic_salary, x.allowances from app.hr_salaries x
    where x.employee_id = e.id and x.deleted_at is null and x.effective_from <= r.period_end
    order by x.effective_from desc limit 1) s on true
  left join app.hr_contributions c on r.kind = 'monthly' and c.employee_id = e.id and c.month = r.period_start and c.deleted_at is null
  where r.id = p_run
    and s.pay_basis = case r.kind when 'monthly' then 'monthly' else 'daily' end
    and (e.date_hired is null or e.date_hired <= r.period_end)
    and (e.date_ended is null or e.date_ended >= r.period_start)
    and (e.status <> 'resigned' or e.date_ended is not null)
$$;

-- Fill a list from the HR records (internal). Per-day lines keep the days and allowances HR typed.
create or replace function app.hr_pay_fill(p_run uuid) returns void
language plpgsql security definer set search_path = app, public as $$
begin
  update app.hr_pay_lines l set pay_basis = s.pay_basis, rate = s.rate,
    allowances = case when s.pay_basis = 'monthly' then s.allowances else l.allowances end,
    days = case when s.pay_basis = 'daily' then l.days end,
    gov_ee = s.gov_ee, gov_er = s.gov_er, tax = s.tax, has_gov = s.has_gov
  from app.hr_pay_source(p_run) s where l.run_id = p_run and l.deleted_at is null and l.employee_id = s.employee_id;

  insert into app.hr_pay_lines (run_id, employee_id, pay_basis, rate, allowances, gov_ee, gov_er, tax, has_gov)
  select p_run, s.employee_id, s.pay_basis, s.rate, case when s.pay_basis = 'monthly' then s.allowances else 0 end,
    s.gov_ee, s.gov_er, s.tax, s.has_gov
  from app.hr_pay_source(p_run) s
  where not exists (select 1 from app.hr_pay_lines l where l.run_id = p_run and l.employee_id = s.employee_id and l.deleted_at is null);

  -- no longer on the list (salary kind changed, left before the period): kept, marked as removed
  update app.hr_pay_lines l set deleted_at = now(), deleted_by = auth.uid()
  where l.run_id = p_run and l.deleted_at is null
    and not exists (select 1 from app.hr_pay_source(p_run) s where s.employee_id = l.employee_id);
end $$;

-- Lists are changed only while HR is preparing them (draft, or sent back by the boss).
create or replace function app.hr_pay_open_run(p_run uuid) returns app.hr_pay_runs
language plpgsql security definer set search_path = app, public as $$
declare r app.hr_pay_runs;
begin
  select * into r from app.hr_pay_runs where id = p_run and deleted_at is null for update;
  if r.id is null then raise exception 'Salary list not found.' using errcode = 'P0001'; end if;
  if r.status not in ('draft','returned') then
    raise exception 'This salary list is locked (sent to the boss or approved).' using errcode = 'P0001';
  end if;
  return r;
end $$;

-- ---------------------------------------------------------------------
-- HR: make a list for one period
-- ---------------------------------------------------------------------
create or replace function app.hr_pay_run_create(p_kind text, p_start date) returns uuid
language plpgsql security definer set search_path = app, public as $$
declare v_id uuid; v_end date;
begin
  if not app.hr_can(2::smallint) then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  if p_kind not in ('monthly','weekly') or p_start is null then raise exception 'Choose the period.' using errcode = 'P0001'; end if;
  if p_kind = 'monthly' then
    p_start := date_trunc('month', p_start)::date;
    v_end := (p_start + interval '1 month' - interval '1 day')::date;
  else
    v_end := p_start + 6;
  end if;
  if exists (select 1 from app.hr_pay_runs where kind = p_kind and period_start = p_start and deleted_at is null) then
    raise exception 'There is already a salary list for this period.' using errcode = 'P0001';
  end if;
  if p_kind = 'weekly' and exists (select 1 from app.hr_pay_runs where kind = 'weekly' and deleted_at is null
       and period_start <= v_end and period_end >= p_start) then
    raise exception 'This week overlaps another weekly salary list.' using errcode = 'P0001';
  end if;
  insert into app.hr_pay_runs (kind, period_start, period_end) values (p_kind, p_start, v_end) returning id into v_id;
  perform app.hr_pay_fill(v_id);
  return v_id;
end $$;

-- HR: take the latest amounts from the HR records again
create or replace function app.hr_pay_run_refresh(p_run uuid) returns void
language plpgsql security definer set search_path = app, public as $$
begin
  if not app.hr_can(2::smallint) then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  perform app.hr_pay_open_run(p_run);
  perform app.hr_pay_fill(p_run);
end $$;

-- HR: days worked (and allowances) of one per-day employee
create or replace function app.hr_pay_line_set(p_line uuid, p_days numeric, p_allowances numeric) returns void
language plpgsql security definer set search_path = app, public as $$
declare l app.hr_pay_lines;
begin
  select * into l from app.hr_pay_lines where id = p_line and deleted_at is null;
  if l.id is null or not app.hr_can_private(l.employee_id, 2::smallint) then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  perform app.hr_pay_open_run(l.run_id);
  if l.pay_basis <> 'daily' then
    raise exception 'Monthly salaries come from the HR record. Change the salary there, then press Refresh.' using errcode = 'P0001';
  end if;
  if p_days is null or p_days < 0 or p_days > 7 or p_days * 2 <> trunc(p_days * 2) then
    raise exception 'Days worked: enter 0 to 7 (half days as .5).' using errcode = 'P0001';
  end if;
  if p_allowances is null or p_allowances < 0 then raise exception 'Allowances: enter an amount (0 or more).' using errcode = 'P0001'; end if;
  update app.hr_pay_lines set days = p_days, allowances = round(p_allowances, 2) where id = p_line;
end $$;

-- HR: send the list to the boss for approval
create or replace function app.hr_pay_run_send(p_run uuid) returns void
language plpgsql security definer set search_path = app, public as $$
declare r app.hr_pay_runs; v_n int; v_total numeric; v_missing int;
begin
  if not app.hr_can(2::smallint) then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  r := app.hr_pay_open_run(p_run);
  perform app.hr_pay_fill(p_run);
  select count(*), coalesce(sum(amount + allowances), 0), count(*) filter (where pay_basis = 'daily' and days is null)
    into v_n, v_total, v_missing from app.hr_pay_lines where run_id = p_run and deleted_at is null;
  if v_n = 0 then raise exception 'Nobody is on this list. Enter the salaries in the HR records first.' using errcode = 'P0001'; end if;
  if v_missing > 0 then
    raise exception 'Type the days worked for every per-day employee first (% left).', v_missing using errcode = 'P0001';
  end if;
  update app.hr_pay_runs set status = 'sent', sent_at = now(), sent_by = auth.uid() where id = p_run;
  perform app.notify(p.id, 'pay_sent', 'Salary for approval: ' || r.period_start || ' – ' || r.period_end,
      v_n || ' employees, total ₱' || to_char(v_total, 'FM999,999,999,990.00') || '. Please approve or send back.',
      '/staff/hr/payroll/' || p_run,
      jsonb_build_object('tk', 'pay_sent', 'v', jsonb_build_object('from', r.period_start, 'to', r.period_end),
        'b', jsonb_build_array(jsonb_build_object('k', 'pay_sent_body',
          'v', jsonb_build_object('n', v_n, 'total', '₱' || to_char(v_total, 'FM999,999,999,990.00'))))))
    from app.profiles p
    where p.role_key = 'owner' and p.active and p.deleted_at is null and p.id is distinct from auth.uid();
end $$;

-- Boss: approve, or send back with a note
create or replace function app.hr_pay_run_decide(p_run uuid, p_approve boolean, p_note text default '') returns void
language plpgsql security definer set search_path = app, public as $$
declare r app.hr_pay_runs; v_note text := trim(coalesce(p_note, ''));
begin
  if not app.is_staff() or not app.is_owner() then raise exception 'Only the boss can approve salaries.' using errcode = 'P0001'; end if;
  select * into r from app.hr_pay_runs where id = p_run and deleted_at is null for update;
  if r.id is null then raise exception 'Salary list not found.' using errcode = 'P0001'; end if;
  if r.status <> 'sent' then raise exception 'This salary list is not waiting for approval.' using errcode = 'P0001'; end if;
  if p_approve then
    update app.hr_pay_runs set status = 'approved', decided_at = now(), decided_by = auth.uid(), boss_note = v_note where id = p_run;
    perform app.notify(p.id, 'pay_approved', 'Salary approved: ' || r.period_start || ' – ' || r.period_end,
        'You can now release it, then mark it released.', '/staff/hr/payroll/' || p_run,
        jsonb_build_object('tk', 'pay_approved', 'v', jsonb_build_object('from', r.period_start, 'to', r.period_end),
          'b', jsonb_build_array(jsonb_build_object('k', 'pay_approved_body'))))
      from app.profiles p join app.roles ro on ro.key = p.role_key
      where p.active and p.deleted_at is null and ro.area = 'internal' and p.role_key <> 'owner'
        and app.perm_for(p.id, 'hr') >= 2;
  else
    if v_note = '' then raise exception 'Write what HR should fix.' using errcode = 'P0001'; end if;
    update app.hr_pay_runs set status = 'returned', decided_at = now(), decided_by = auth.uid(), boss_note = v_note where id = p_run;
    perform app.notify(p.id, 'pay_returned', 'Salary sent back: ' || r.period_start || ' – ' || r.period_end,
        'Boss''s note: ' || v_note, '/staff/hr/payroll/' || p_run,
        jsonb_build_object('tk', 'pay_returned', 'v', jsonb_build_object('from', r.period_start, 'to', r.period_end),
          'b', jsonb_build_array(jsonb_build_object('k', 'pay_note_body', 'v', jsonb_build_object('note', v_note)))))
      from app.profiles p join app.roles ro on ro.key = p.role_key
      where p.active and p.deleted_at is null and ro.area = 'internal' and p.role_key <> 'owner'
        and app.perm_for(p.id, 'hr') >= 2;
  end if;
end $$;

-- Boss: reopen an approved list (it goes back to HR with a note)
create or replace function app.hr_pay_run_reopen(p_run uuid, p_note text) returns void
language plpgsql security definer set search_path = app, public as $$
declare r app.hr_pay_runs; v_note text := trim(coalesce(p_note, ''));
begin
  if not app.is_staff() or not app.is_owner() then raise exception 'Only the boss can reopen a salary list.' using errcode = 'P0001'; end if;
  select * into r from app.hr_pay_runs where id = p_run and deleted_at is null for update;
  if r.id is null then raise exception 'Salary list not found.' using errcode = 'P0001'; end if;
  if r.status <> 'approved' then raise exception 'Only an approved list that is not yet released can be reopened.' using errcode = 'P0001'; end if;
  if v_note = '' then raise exception 'Write what HR should fix.' using errcode = 'P0001'; end if;
  update app.hr_pay_runs set status = 'returned', decided_at = now(), decided_by = auth.uid(), boss_note = v_note where id = p_run;
  perform app.notify(p.id, 'pay_reopened', 'Salary reopened by the boss: ' || r.period_start || ' – ' || r.period_end,
      'Boss''s note: ' || v_note, '/staff/hr/payroll/' || p_run,
      jsonb_build_object('tk', 'pay_reopened', 'v', jsonb_build_object('from', r.period_start, 'to', r.period_end),
        'b', jsonb_build_array(jsonb_build_object('k', 'pay_note_body', 'v', jsonb_build_object('note', v_note)))))
    from app.profiles p join app.roles ro on ro.key = p.role_key
    where p.active and p.deleted_at is null and ro.area = 'internal' and p.role_key <> 'owner'
      and app.perm_for(p.id, 'hr') >= 2;
end $$;

-- HR: the approved salary was paid out
create or replace function app.hr_pay_run_release(p_run uuid, p_date date) returns void
language plpgsql security definer set search_path = app, public as $$
declare r app.hr_pay_runs;
begin
  if not app.hr_can(2::smallint) then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  select * into r from app.hr_pay_runs where id = p_run and deleted_at is null for update;
  if r.id is null then raise exception 'Salary list not found.' using errcode = 'P0001'; end if;
  if r.status <> 'approved' then raise exception 'The boss must approve this salary list first.' using errcode = 'P0001'; end if;
  if p_date is null then raise exception 'Enter the date the salary was released.' using errcode = 'P0001'; end if;
  if p_date > (now() at time zone 'Asia/Manila')::date then
    raise exception 'The release date cannot be in the future.' using errcode = 'P0001';
  end if;
  update app.hr_pay_runs set status = 'released', released_on = p_date, released_at = now(), released_by = auth.uid() where id = p_run;
  perform app.notify(p.id, 'pay_released', 'Salary released: ' || r.period_start || ' – ' || r.period_end,
      'Released on ' || p_date || '.', '/staff/hr/payroll/' || p_run,
      jsonb_build_object('tk', 'pay_released', 'v', jsonb_build_object('from', r.period_start, 'to', r.period_end),
        'b', jsonb_build_array(jsonb_build_object('k', 'pay_released_body', 'v', jsonb_build_object('date', p_date)))))
    from app.profiles p
    where p.role_key = 'owner' and p.active and p.deleted_at is null and p.id is distinct from auth.uid();
end $$;

-- HR: remove a list made by mistake (only while it is being prepared; kept, marked as removed)
create or replace function app.hr_pay_run_remove(p_run uuid) returns void
language plpgsql security definer set search_path = app, public as $$
begin
  if not app.hr_can(4::smallint) then raise exception 'You are not allowed to remove HR records.' using errcode = 'P0001'; end if;
  perform app.hr_pay_open_run(p_run);
  update app.hr_pay_lines set deleted_at = now(), deleted_by = auth.uid() where run_id = p_run and deleted_at is null;
  update app.hr_pay_runs set deleted_at = now(), deleted_by = auth.uid() where id = p_run;
end $$;

revoke execute on function app.hr_pay_source(uuid), app.hr_pay_fill(uuid), app.hr_pay_open_run(uuid) from public, authenticated;
revoke execute on function app.hr_pay_run_create(text, date), app.hr_pay_run_refresh(uuid), app.hr_pay_line_set(uuid, numeric, numeric),
  app.hr_pay_run_send(uuid), app.hr_pay_run_decide(uuid, boolean, text), app.hr_pay_run_reopen(uuid, text),
  app.hr_pay_run_release(uuid, date), app.hr_pay_run_remove(uuid) from public;
grant execute on function app.hr_pay_run_create(text, date), app.hr_pay_run_refresh(uuid), app.hr_pay_line_set(uuid, numeric, numeric),
  app.hr_pay_run_send(uuid), app.hr_pay_run_decide(uuid, boolean, text), app.hr_pay_run_reopen(uuid, text),
  app.hr_pay_run_release(uuid, date), app.hr_pay_run_remove(uuid) to authenticated, sf_app;
