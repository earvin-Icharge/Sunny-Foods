-- =====================================================================
-- 0036 (2026-12-17): Earvin: "Resigned agents will no longer see any page as the account is stop."
--
-- Before: after his last working day a resigned agent kept the agent app read-only (statements and payouts) for
-- 60 days (setting agent_portal_readonly_days), and only then the daily job closed it (portal_locked_at).
-- Now: the agent app is closed as soon as the last working day is over. He can still log in, but every page
-- shows "Agent portal closed" and nothing else, and the database gives him nothing.
--
-- Up to and including the last working day nothing changes (as before: he sees his pages, he cannot order
-- or add customers because his status is no longer Active).
-- An agent set to Inactive (not resigned) is not touched: read-only, as before.
--
-- "Stopped" is asked in ONE place, app.agent_stopped(), and the two helpers everything else goes through use it:
--   app.agent_me()      gives the agent row with portal_locked_at filled in, so every function and screen that
--                       already refuses a locked agent refuses him at once, without waiting for the nightly job;
--   app.my_agent_id()   gives nothing, so the "own rows" read rules (orders, commissions, payouts, customers,
--                       check-ins) give nothing.
-- The nightly job still writes the lock into the agent's record (the staff app shows the date), now the night
-- after the last working day instead of 60 days later.
-- The setting agent_portal_readonly_days is no longer read by anything; its box is removed from Settings.
-- =====================================================================

create or replace function app.agent_stopped(a app.agents)
returns boolean
language sql stable set search_path = app, public as $$
  select a.portal_locked_at is not null
      or (a.status = 'resigned' and (a.last_working_day is null or a.last_working_day < app.today()))
$$;

comment on function app.agent_stopped(app.agents) is
  'True when the agent app is closed for this agent: locked, or resigned and the last working day is over.';

-- Same rows as before (0029). A stopped agent comes back as locked.
create or replace function app.agent_me()
returns app.agents
language plpgsql stable security definer set search_path = app, public as $$
declare a app.agents;
begin
  select ag.* into a from app.profiles p
  join app.agents ag on ag.id = case when app.acting_area() = 'agent' then p.own_agent_id
                                     when app.acting_area() is null then p.agent_id end
  where p.id = auth.uid() and p.active and ag.deleted_at is null;
  if a.id is not null and a.portal_locked_at is null and app.agent_stopped(a) then
    a.portal_locked_at := now();
  end if;
  return a;
end $$;

-- Same as before (0029), with "not stopped" instead of "not locked".
create or replace function app.my_agent_id()
returns uuid
language sql stable security definer set search_path = app, public as $$
  select a.id from app.profiles p
  join app.agents a on a.id = case when app.acting_area() = 'agent' then p.own_agent_id
                                   when app.acting_area() is null then p.agent_id end
  where p.id = auth.uid() and p.active and a.deleted_at is null and not app.agent_stopped(a)
$$;

-- The nightly job writes the lock into the record the night after the last working day.
create or replace function app.job_lock_agents()
returns int
language plpgsql security definer set search_path = app, public as $$
declare n int;
begin
  update app.agents set portal_locked_at = now(), referral_active = false
  where status = 'resigned' and portal_locked_at is null
    and (last_working_day is null or last_working_day < app.today());
  get diagnostics n = row_count;
  return n;
end $$;
