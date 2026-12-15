-- =====================================================================
-- GO-LIVE CLEAN-UP, STEP 2 of 2: remove the test LOGINS (asked by Earvin, 2026-12-15).
-- Run after remove_sample_data.sql and after the screens were checked with a test login.
-- Removes for good: every login whose email starts with "test+" (profile, login, their
-- notifications, consents, personal access overrides and history lines).
-- Keeps: every real person's account.
--
-- Safe to run twice. One transaction: if any check fails, nothing is changed.
-- After this the browser tests (scripts/e2e) have no logins; make new test logins on a
-- separate copy of the database, never on the live one.
-- =====================================================================
do $$
declare
  v_test uuid[]; n bigint;
begin
  select coalesce(array_agg(id), '{}') into v_test from auth.users where email like 'test+%';

  -- Check 1: a real, active Owner exists (otherwise nobody could log in afterwards)
  if not exists (select 1 from app.profiles where coalesce(email, '') not like 'test+%'
                  and role_key = 'owner' and active and deleted_at is null) then
    raise exception 'Stopped: there is no real active Owner account yet. Nothing was changed.';
  end if;
  -- Check 2: step 1 was run (test logins must not own orders, customers or agents any more)
  if exists (select 1 from app.orders) or exists (select 1 from app.customers) or exists (select 1 from app.agents)
     or app.setting('sample_data') is not null then
    raise exception 'Stopped: run remove_sample_data.sql first. Nothing was changed.';
  end if;

  perform set_config('app.allow_purge', 'on', true);   -- real delete on business tables, this transaction only

  delete from app.notifications where user_id = any(v_test);
  delete from app.push_subscriptions where user_id = any(v_test);
  delete from app.privacy_consents where profile_id = any(v_test);
  delete from app.user_permission_overrides where user_id = any(v_test);
  delete from app.cart_items where profile_id = any(v_test);
  delete from app.signup_requests where user_id = any(v_test) or decided_by = any(v_test);
  delete from app.profiles where id = any(v_test) or email like 'test+%';
  get diagnostics n = row_count;
  delete from auth.users where id = any(v_test);

  -- history lines made by, or about, the removed test logins
  delete from app.audit_log where user_id = any(v_test)
     or (table_name = 'profiles' and record_id::text = any(v_test::text[]));

  raise notice 'Test logins removed (% profiles).', n;
end $$;
