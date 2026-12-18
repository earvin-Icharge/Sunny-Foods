-- =====================================================================
-- GO-LIVE CLEAN-UP, STEP 1 of 2: remove sample and test DATA (asked by Earvin, 2026-12-15).
-- Removes for good: every order, payment, delivery, commission, stock batch and movement,
-- customer, agent, voucher, special price, cart, notification and sign-up request, the
-- "SAMPLE DATA" strip, and the test logins of the Order and Agent apps (they belong to the
-- test customers and test agents). Sets the sample prices and low-stock levels back to 0.
-- Keeps: products (names, photos, VAT choice, packaging), categories, price tiers, settings,
-- roles and access rules, real people's accounts, and the staff test logins (step 2 removes them).
--
-- Safe to run twice. It is one transaction: if any check fails, nothing is changed.
-- It refuses to run when a real person (a login whose email does not start with "test+")
-- has made any order, customer, stock entry, voucher, payment, agent or other business row.
-- Take a backup first (02-BUILD-STATUS.md, "Go-live clean-up").
-- =====================================================================
do $$
declare
  -- business tables that are emptied, children first (links between tables checked 2026-12-15)
  cleared text[] := array[
    'order_packing_items','packaging_changes',   -- custom packaging (0045)
    'order_packing_checks','order_discounts','voucher_redemptions','payment_proofs',
    'commission_adjustments','commissions','commission_payouts','commission_transfers',
    'agent_settlements','agent_targets','commission_rules',
    'payments','deliveries','order_items','orders',
    'cart_items','employee_limits','customer_prices','customer_addresses','customer_users',
    'agent_customers','data_requests','delete_requests',
    'voucher_targets','vouchers',
    'stock_count_lines','stock_counts','stock_movements','raw_batch_costs','pack_runs','batches',   -- pack meat (0046)
    'tier_prices','notifications','signup_requests','signup_attempts','voucher_attempts'];
  -- emptied together in one statement (they point at each other)
  linked text[] := array['customers','agents'];
  v_real uuid[]; v_side uuid[]; t text; n bigint; v_total bigint := 0;
begin
  select coalesce(array_agg(id), '{}') into v_real from app.profiles where coalesce(email, '') not like 'test+%';
  -- test logins of the Order and Agent apps (they hang on the test customers / agents)
  select coalesce(array_agg(p.id), '{}') into v_side from app.profiles p join app.roles r on r.key = p.role_key
    where p.email like 'test+%' and r.area <> 'internal';

  -- Check 1: a real, active Owner exists (otherwise nobody could log in afterwards)
  if not exists (select 1 from app.profiles where id = any(v_real) and role_key = 'owner' and active and deleted_at is null) then
    raise exception 'Stopped: there is no real active Owner account yet. Nothing was changed.';
  end if;
  -- Check 2: no real person is a customer or an agent (their rows would be removed)
  select count(*) into n from app.profiles p join app.roles r on r.key = p.role_key
    where p.id = any(v_real) and (r.area <> 'internal' or p.customer_id is not null or p.agent_id is not null);
  if n > 0 then
    raise exception 'Stopped: % real account(s) belong to a customer or an agent. Nothing was changed.', n;
  end if;
  -- Check 3: no business row was made by a real person
  foreach t in array cleared || linked loop
    if exists (select 1 from information_schema.columns where table_schema = 'app' and table_name = t and column_name = 'created_by') then
      execute format('select count(*) from app.%I where created_by = any($1)', t) into n using v_real;
      if n > 0 then
        raise exception 'Stopped: % row(s) in "%" were made by a real person. Nothing was changed.', n, t;
      end if;
    end if;
  end loop;

  perform set_config('app.allow_purge', 'on', true);   -- real delete on business tables, this transaction only

  foreach t in array cleared loop
    execute format('delete from app.%I', t);
    get diagnostics n = row_count; v_total := v_total + n;
    if n > 0 then raise notice 'removed % from %', n, t; end if;
  end loop;

  -- rows of the Order/Agent test logins in tables that also hold real people's rows
  delete from app.push_subscriptions where user_id = any(v_side);
  delete from app.privacy_consents where profile_id = any(v_side);
  delete from app.user_permission_overrides where user_id = any(v_side);

  -- customers, agents and their test logins point at each other: removed in one statement
  with c as (delete from app.customers returning 1),
       a as (delete from app.agents returning 1),
       p as (delete from app.profiles where id = any(v_side) returning 1)
  select (select count(*) from c) + (select count(*) from a) + (select count(*) from p) into n;
  v_total := v_total + n;
  raise notice 'removed % customers, agents and their test logins', n;
  delete from auth.users where id = any(v_side);

  -- sample prices and low-stock levels back to 0 (only where the sample value is still there)
  update app.products p set default_price = 0, low_stock_level = 0
    from (values ('ST-RIBEYE', 495, 20), ('ST-STRIP', 455, 20), ('ST-CHUCK', 345, 20), ('ST-TOPBL', 365, 20),
                 ('CP-BBQ', 285, 30), ('CP-BPSTK', 310, 30), ('CP-PATTY', 220, 50), ('CP-WAGYU', 395, 20),
                 ('SA-BBQ', 65, 40), ('SA-BPEP', 75, 40), ('SA-MUSH', 75, 40), ('YK-TBC', 260, 20)) s(sku, price, low)
    where p.sku = s.sku and p.default_price = s.price and p.low_stock_level = s.low;
  get diagnostics n = row_count;
  raise notice 'sample price set back to 0 on % product(s)', n;

  -- the "SAMPLE DATA" strip, and order numbers start again at 00001
  delete from app.app_settings where key = 'sample_data';
  perform setval('app.order_no_seq', 1, false);

  -- history lines about rows that no longer exist
  delete from app.audit_log where table_name = any(cleared || linked)
     or (table_name = 'profiles' and record_id::text = any(v_side::text[]))
     or (table_name = 'app_settings' and record_id::text = 'sample_data')
     or user_id = any(v_side);

  raise notice 'Sample data removed (% business rows).', v_total;
end $$;
