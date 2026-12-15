#!/bin/bash
# Runs the agent-app sample data (load + remove) on a fresh LOCAL copy before it may touch the real system.
# Ends with "AGENT SAMPLE CHECK OK". Usage: bash supabase/tests/sample_agent_demo_check.sh
set -u
H=/var/lib/postgresql/sf; PORT=54329; DB=sf_sample_demo
DIR="$(cd "$(dirname "$0")" && pwd)"
q() { psql -h $H -p $PORT -U postgres -d $DB -v ON_ERROR_STOP=1 -qAt "$@"; }
fail() { echo "AGENT SAMPLE CHECK FAILED: $1"; exit 1; }
DB=$DB "$DIR/load.sh" >/dev/null || fail "migrations did not load"

# like the real system: one Owner with his own agent record, nothing else
q <<'SQL' || fail "set-up did not load"
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000b1', 'boss@sunnyfoods.com.ph');
insert into app.profiles (id, full_name, email, role_key) values ('00000000-0000-0000-0000-0000000000b1', 'Boss', 'boss@sunnyfoods.com.ph', 'owner');
insert into app.agents (id, name, referral_code, default_rate) values ('b0000000-0000-0000-0000-0000000000b1', 'Boss as agent', 'BOSS01', 5);
update app.profiles set own_agent_id = 'b0000000-0000-0000-0000-0000000000b1' where id = '00000000-0000-0000-0000-0000000000b1';
update app.products set default_price = 999 where sku = 'ST-STRIP';   -- a price someone entered: must stay
SQL
[ "$(q -c "select count(*) from app.customers")" = "0" ] || fail "set-up is not empty"

out=$(q -f "$DIR/../sample/sample_agent_demo.sql" 2>&1) || fail "load stopped: $out"
echo "$out" | grep -q "Agent sample data loaded: 5 customers, 6 orders, 13 stock batches, 11 sample prices" || fail "load message: $out"

# what the boss sees in the agent app (acting as his agent record)
r=$(q <<'SQL'
set role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-0000-0000-0000000000b1"}',false) is null;
select set_config('sf.acting_area','agent',false) is null;
select jsonb_array_length(app.agent_customers_list())
  || '|' || (select count(*) from jsonb_array_elements(app.agent_customers_list()) x where x->>'status' = 'pending')
  || '|' || (select count(*) from app.orders)
  || '|' || (select count(*) from jsonb_array_elements(app.portal_catalog((select (x->>'id')::uuid from jsonb_array_elements(app.agent_customers_list()) x where x->>'status' = 'approved' limit 1))) p
             where (p->>'stock_qty')::numeric > 0 and (p->>'regular_price')::numeric > 0)
  || '|' || ((app.agent_home()->>'month_sales')::numeric > 0)
  || '|' || ((app.agent_home()->>'commission_earned')::numeric > 0);
SQL
)
r=$(echo "$r" | tail -1)
[ "$r" = "5|1|6|12|true|true" ] || fail "agent app view: $r (customers|pending|orders|products with stock and price|sales|commission)"
[ "$(q -c "select default_price from app.products where sku='ST-STRIP'")" = "999.00" ] || fail "an entered price was changed"
[ "$(q -c "select string_agg(status, ',' order by order_no) from app.orders")" = "new,confirmed,packing,out_for_delivery,completed,completed" ] \
  || fail "order stages: $(q -c "select string_agg(status, ',' order by order_no) from app.orders")"
out=$(q -f "$DIR/../sample/sample_agent_demo.sql" 2>&1) && fail "a second load was not refused"
echo "$out" | grep -q "already loaded" || fail "second load message: $out"

# the removal refuses while a real customer exists
q -c "insert into app.customers (name, status) values ('Real Customer', 'approved')" || fail "could not add the real customer"
out=$(q -f "$DIR/../sample/remove_sample_agent_demo.sql" 2>&1) && fail "removal did not stop for a real customer"
echo "$out" | grep -q "customers that are not sample ones" || fail "removal message: $out"
[ "$(q -c "select count(*) from app.orders")" = "6" ] || fail "a refused removal changed something"
q -c "set app.allow_purge = 'on'; delete from app.customers where name = 'Real Customer'" || fail "could not take the real customer out"

out=$(q -f "$DIR/../sample/remove_sample_agent_demo.sql" 2>&1) || fail "removal stopped: $out"
left=$(q -c "select (select count(*) from app.customers) || '|' || (select count(*) from app.orders) || '|' || (select count(*) from app.batches)
  || '|' || (select count(*) from app.stock_movements) || '|' || (select count(*) from app.commissions) || '|' || (select count(*) from app.payments)
  || '|' || (select count(*) from app.agent_customers) || '|' || (select count(*) from app.products where default_price > 0)
  || '|' || (select count(*) from app.agents) || '|' || (app.setting('sample_data') is null) || '|' || (select count(*) from app.notifications)")
[ "$left" = "0|0|0|0|0|0|0|1|1|true|0" ] || fail "left after removal: $left (customers|orders|batches|stock lines|commissions|payments|links|priced products|agents|strip off|notifications)"
[ "$(q -c "select nextval('app.order_no_seq')")" = "1" ] || fail "order numbers do not start again at 1"
dropdb -h $H -p $PORT -U postgres $DB
echo "AGENT SAMPLE CHECK OK"
