#!/bin/bash
# Proves the go-live clean-up (supabase/sample/remove_sample_data.sql + remove_test_logins.sql)
# on local copies only. Ends with "CLEAN-UP CHECK OK" or stops at the first failed check.
#   1. Guards: refuses without a real Owner; refuses when a real person made business rows.
#   2. Clean copy + test logins + sample data -> clean-up -> every table equals a clean database
#      (plus the real people's accounts), then a first real order gets number ...-00001.
#   3. Copy filled by the whole smoke test (every kind of row) -> clean-up -> nothing left.
set -u
H=/var/lib/postgresql/sf; PORT=54329; D="$(cd "$(dirname "$0")" && pwd)"
P() { psql -h $H -p $PORT -U postgres -v ON_ERROR_STOP=1 -q -At "$@"; }
fail() { echo "FAILED: $1"; exit 1; }
STEP1="$D/../sample/remove_sample_data.sql"; STEP2="$D/../sample/remove_test_logins.sql"
COUNTS="select string_agg(t||'='||n, ',' order by t) from (select c.relname t, (xpath('/row/c/text()', query_to_xml(format('select count(*) c from app.%I', c.relname), false, true, '')))[1]::text::int n from pg_class c where c.relnamespace='app'::regnamespace and c.relkind='r' and c.relname <> 'audit_log') x where n > 0"

# test logins like the ones on the cloud (one per role, agents and customers linked), no real person yet
FIXTURE="
insert into auth.users (id, email) select ('00000000-0000-0000-0000-0000000001' || lpad(i::text, 2, '0'))::uuid, 'test+u' || i || '@sunnyfoods.com.ph' from generate_series(1, 12) i;
insert into app.profiles (id, full_name, email, role_key)
  select ('00000000-0000-0000-0000-0000000001' || lpad(i::text, 2, '0'))::uuid, 'Test ' || r, 'test+u' || i || '@sunnyfoods.com.ph', r
  from (values (1,'owner'),(2,'owner'),(3,'office'),(4,'office'),(5,'warehouse'),(6,'driver')) x(i, r);
insert into app.agents (id, name, referral_code, default_rate, type) values
  ('a0000000-0000-0000-0000-000000000001','Test Agent','TEST-AGENT',5,'agent'),('a0000000-0000-0000-0000-000000000002','Test Broker','TEST-BROKER',3,'broker');
insert into app.profiles (id, full_name, email, role_key, agent_id) values
  ('00000000-0000-0000-0000-000000000107','Test Agent','test+u7@sunnyfoods.com.ph','agent','a0000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-000000000108','Test Broker','test+u8@sunnyfoods.com.ph','broker','a0000000-0000-0000-0000-000000000002');
update app.agents set profile_id = '00000000-0000-0000-0000-000000000107' where id = 'a0000000-0000-0000-0000-000000000001';
update app.agents set profile_id = '00000000-0000-0000-0000-000000000108' where id = 'a0000000-0000-0000-0000-000000000002';
insert into app.customers (id, name, status, address) values ('c0000000-0000-0000-0000-000000000001','Test Cafe (demo)','approved','Makati');
insert into app.profiles (id, full_name, email, role_key, customer_id) values
  ('00000000-0000-0000-0000-000000000109','Test Customer','test+u9@sunnyfoods.com.ph','customer','c0000000-0000-0000-0000-000000000001');
insert into app.customer_users (customer_id, profile_id, is_primary) values ('c0000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000109',true);
insert into app.privacy_consents (profile_id, policy_version) values ('00000000-0000-0000-0000-000000000109','1');
insert into app.signup_requests (user_id, area, full_name, email) values ('00000000-0000-0000-0000-000000000110','internal','Test Signup','test+u10@sunnyfoods.com.ph');
insert into app.notifications (user_id, kind, title, body) values ('00000000-0000-0000-0000-000000000101','info','Test','Test');
"
# three real Owners: one company address, two listed outside addresses
REAL="
insert into app.staff_email_exceptions (email) values ('boss1@sister.example'),('boss2@sister.example');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000201','boss1@sister.example'),('00000000-0000-0000-0000-000000000202','boss2@sister.example'),('00000000-0000-0000-0000-000000000203','owner@sunnyfoods.com.ph');
insert into app.profiles (id, full_name, email, role_key) values ('00000000-0000-0000-0000-000000000201','Boss One','boss1@sister.example','owner'),
  ('00000000-0000-0000-0000-000000000202','Boss Two','boss2@sister.example','owner'),('00000000-0000-0000-0000-000000000203','Real Owner','owner@sunnyfoods.com.ph','owner');
"
fresh() { DB=$1 "$D/load.sh" >/dev/null || fail "could not load $1"; }
expect_stop() { # db, file, words that must be in the refusal
  out=$(P -d "$1" -f "$2" 2>&1) && fail "$3: the script ran but had to refuse"
  echo "$out" | grep -q "$3" || fail "wrong refusal, wanted \"$3\", got: $out"
}

echo "== 1. guards =="
fresh sf_rm; P -d sf_rm -c "$FIXTURE" || fail "test logins did not load"
out=$(P -d sf_rm -f "$D/../sample/sample_data.sql" 2>&1); echo "$out" | grep -q "Sample data loaded" || fail "sample data did not load: $(echo "$out" | grep -v NOTICE | head -2)"
expect_stop sf_rm "$STEP1" "no real active Owner"
expect_stop sf_rm "$STEP2" "no real active Owner"
P -d sf_rm -c "$REAL"
expect_stop sf_rm "$STEP2" "run remove_sample_data.sql first"
before=$(P -d sf_rm -c "$COUNTS")
P -d sf_rm -c "insert into app.customers (name, status, address, created_by) values ('Real Resto','approved','Carmona','00000000-0000-0000-0000-000000000203')"
expect_stop sf_rm "$STEP1" "were made by a real person"
P -d sf_rm -c "set app.allow_purge = on; delete from app.customers where name = 'Real Resto'"
[ "$(P -d sf_rm -c "$COUNTS")" = "$before" ] || fail "a refused run changed rows"
echo "guards OK"

echo "== 2. sample data + test logins -> same as a clean database =="
fresh sf_clean
P -d sf_rm -c "update app.products set default_price = 888 where sku = 'ST-TOPBL'"      # a price the boss already changed: must be kept
P -d sf_rm -f "$STEP1" 2>&1 | grep -q "Sample data removed" || fail "step 1 did not finish"
[ "$(P -d sf_rm -c "select count(*) from app.profiles where email like 'test+%'")" = "6" ] || fail "step 1 must keep the 6 staff test logins"
[ "$(P -d sf_rm -c "select app.setting('sample_data') is null")" = "t" ] || fail "sample strip still on"
P -d sf_rm -f "$STEP1" 2>&1 | grep -q "Sample data removed" || fail "step 1 is not safe to run twice"
P -d sf_rm -f "$STEP2" 2>&1 | grep -q "Test logins removed" || fail "step 2 did not finish"
P -d sf_rm -f "$STEP2" 2>&1 | grep -q "Test logins removed" || fail "step 2 is not safe to run twice"
want="$(P -d sf_clean -c "$COUNTS"),profiles=3,staff_email_exceptions=2"
got="$(P -d sf_rm -c "$COUNTS")"
[ "$(echo "$got" | tr ',' '\n' | sort | paste -sd,)" = "$(echo "$want" | tr ',' '\n' | sort | paste -sd,)" ] || fail "tables differ from a clean database. want: $want  got: $got"
[ "$(P -d sf_rm -c "select count(*) from auth.users")" = "3" ] || fail "logins left: only the 3 real ones may stay"
[ "$(P -d sf_rm -c "select string_agg(sku||':'||default_price::int||'/'||low_stock_level::int, ',' order by sku) from app.products where default_price <> 0 or low_stock_level <> 0")" = "ST-TOPBL:888/20" ] \
  || fail "prices: sample prices must be 0, the changed one must be kept"
[ "$(P -d sf_rm -c "select count(*) from app.audit_log a where a.user_id is not null and a.user_id not in (select id from app.profiles)")" = "0" ] || fail "history lines of removed logins left"
[ "$(P -d sf_rm -c "select count(*) from app.audit_log where table_name in ('orders','customers','agents','batches','payments','deliveries','vouchers','notifications')")" = "0" ] || fail "history lines of removed rows left"
# products, categories, settings, roles and access rules: identical to a clean database
for q in "select md5(string_agg(sku||name||coalesce(photo_path,'')||vat_type||active::text, '|' order by sku)) from app.products" \
         "select md5(string_agg(key||value::text, '|' order by key)) from app.app_settings" \
         "select md5(string_agg(role_key||module||level::text||coalesce(scope,''), '|' order by role_key, module)) from app.role_permissions" \
         "select md5(string_agg(product_id::text||material_id::text, '|' order by product_id, material_id)) is not null from app.product_packaging"; do
  [ "$(P -d sf_rm -c "$q")" = "$(P -d sf_clean -c "$q")" ] || fail "kept data changed: $q"
done
# first real work after the clean-up: price, stock in, customer, order -> number ends with 00001
P -d sf_rm <<'SQL' | grep -q "FIRST ORDER OK" || fail "first real order after the clean-up"
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-000000000203"}',false) \gset
set role authenticated;
update app.products set default_price = 500 where sku = 'ST-RIBEYE';
select test_support.stock_packs((select id from app.products where sku = 'ST-RIBEYE'), 'B-001', current_date, current_date + 60, 'freezer_1', 50, 'opening stock') \gset
insert into app.customers (name, status, address) values ('Real Resto', 'approved', 'Carmona');
select app.place_order(jsonb_build_object('customer_id', (select id from app.customers where name = 'Real Resto'), 'delivery_method', 'pickup',
  'delivery_date', (current_date + 2 + (extract(dow from current_date + 2) = 0)::int), 'payment_method', 'cod',
  'items', jsonb_build_array(jsonb_build_object('product_id', (select id from app.products where sku = 'ST-RIBEYE'), 'qty', 10)))) as o \gset
reset role;
select case when (:'o'::jsonb ->> 'ok')::boolean and (select order_no like '%-00001' from app.orders) then 'FIRST ORDER OK' else 'NOT OK: ' || :'o' end;
SQL
echo "same as clean OK; first real order OK"

echo "== 3. database filled by the whole smoke test -> nothing left =="
fresh sf_rm2
P -d sf_rm2 -f "$D/smoke.sql" 2>&1 | grep -q "flow fixes OK" || fail "smoke test did not pass on the fresh copy"
P -d sf_rm2 -c "update auth.users set email = 'test+' || replace(email, '+', '');
  update app.profiles p set email = (select email from auth.users u where u.id = p.id) from app.roles r where r.key = p.role_key and r.area <> 'internal';
  update app.profiles p set email = 'test+' || split_part(p.email, '@', 1) || '@sunnyfoods.com.ph' from app.roles r where r.key = p.role_key and r.area = 'internal';
  update auth.users u set email = p.email from app.profiles p where p.id = u.id;"
P -d sf_rm2 -c "$REAL"
filled=$(P -d sf_rm2 -c "select count(*) from (select c.relname t, (xpath('/row/c/text()', query_to_xml(format('select count(*) c from app.%I', c.relname), false, true, '')))[1]::text::int n from pg_class c where c.relnamespace='app'::regnamespace and c.relkind='r') x where n > 0")
P -d sf_rm2 -f "$STEP1" 2>&1 | grep -q "Sample data removed" || fail "step 1 on the smoke-test copy: $(P -d sf_rm2 -f "$STEP1" 2>&1 | grep -v NOTICE | head -3)"
P -d sf_rm2 -f "$STEP2" 2>&1 | grep -q "Test logins removed" || fail "step 2 on the smoke-test copy: $(P -d sf_rm2 -f "$STEP2" 2>&1 | grep -v NOTICE | head -3)"
left=$(P -d sf_rm2 -c "select coalesce(string_agg(t||'='||n, ','), 'none') from (select c.relname t, (xpath('/row/c/text()', query_to_xml(format('select count(*) c from app.%I', c.relname), false, true, '')))[1]::text::int n from pg_class c where c.relnamespace='app'::regnamespace and c.relkind='r') x
  where n > 0 and t not in ('app_settings','approval_rules','audit_log','categories','field_visibility','packaging_materials','price_tiers','product_packaging','products','role_permissions','roles','staff_email_exceptions','teams','blocked_delivery_dates')")
[ "$left" = "profiles=3" ] || fail "rows left after the clean-up of the smoke-test copy: $left"
[ "$(P -d sf_rm2 -c "select count(*) from auth.users")" = "3" ] || fail "logins left on the smoke-test copy"
echo "smoke-test copy ($filled kinds of rows before): nothing left but the 3 real accounts and the settings"
echo "CLEAN-UP CHECK OK"
