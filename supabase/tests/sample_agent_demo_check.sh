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
# the stock job runs on the real system: the sample low-stock levels make "Low stock" alerts that must go too
q -c "select app.job_stock_alerts()" >/dev/null || fail "stock job did not run"
[ "$(q -c "select count(*) > 0 from app.notifications where kind = 'low_stock'")" = "t" ] || fail "the sample made no low-stock alert (the check cannot see this case)"
out=$(q -f "$DIR/../sample/sample_agent_demo.sql" 2>&1) && fail "a second load was not refused"
echo "$out" | grep -q "already loaded" || fail "second load message: $out"

# like the real system on 15 Dec: another agent added a real customer (waiting for approval, no orders)
q <<'SQL' || fail "could not add the real agent and customer"
insert into app.agents (id, name, referral_code, default_rate) values ('b0000000-0000-0000-0000-0000000000b2', 'Real Agent', 'REAL01', 5);
insert into app.customers (id, name, status, agent_id) values ('c0000000-0000-0000-0000-0000000000c2', 'Real Customer', 'pending', 'b0000000-0000-0000-0000-0000000000b2');
insert into app.customer_addresses (customer_id, label, address, is_default) values ('c0000000-0000-0000-0000-0000000000c2', 'Main', 'Real address', true);
insert into app.agent_customers (agent_id, customer_id, source) values ('b0000000-0000-0000-0000-0000000000b2', 'c0000000-0000-0000-0000-0000000000c2', 'referral');
select app.notify_staff('customers', 3::smallint, 'new_customer', 'New customer added by agent Real Agent: Real Customer', null,
  '/customers/c0000000-0000-0000-0000-0000000000c2', jsonb_build_object('customer_id', 'c0000000-0000-0000-0000-0000000000c2', 'tk', 'new_customer'));
SQL

# the removal refuses while a real customer has an order (here: one sample order moved to the real customer)
q -c "update app.orders set customer_id = 'c0000000-0000-0000-0000-0000000000c2' where status = 'new'" || fail "could not move the order"
out=$(q -f "$DIR/../sample/remove_sample_agent_demo.sql" 2>&1) && fail "removal did not stop for a real customer's order"
echo "$out" | grep -q "orders for customers that are not sample ones" || fail "removal message: $out"
[ "$(q -c "select count(*) from app.orders")" = "6" ] || fail "a refused removal changed something"
q -c "update app.orders set customer_id = (select (x #>> '{}')::uuid from jsonb_array_elements(app.setting('sample_data') -> 'customers') x
        join app.customers c on c.id = (x #>> '{}')::uuid where c.status = 'approved' limit 1) where status = 'new'" || fail "could not move the order back"

out=$(q -f "$DIR/../sample/remove_sample_agent_demo.sql" 2>&1) || fail "removal stopped: $out"
left=$(q -c "select (select count(*) from app.customers) || '|' || (select count(*) from app.orders) || '|' || (select count(*) from app.batches)
  || '|' || (select count(*) from app.stock_movements) || '|' || (select count(*) from app.commissions) || '|' || (select count(*) from app.payments)
  || '|' || (select count(*) from app.agent_customers) || '|' || (select count(*) from app.products where default_price > 0)
  || '|' || (select count(*) from app.agents) || '|' || (app.setting('sample_data') is null) || '|' || (select count(*) from app.notifications)")
[ "$left" = "1|0|0|0|0|0|1|1|2|true|1" ] || fail "left after removal: $left (customers|orders|batches|stock lines|commissions|payments|links|priced products|agents|strip off|notifications)"
[ "$(q -c "select name || '|' || status || '|' || (select count(*) from app.customer_addresses a where a.customer_id = c.id) from app.customers c")" = "Real Customer|pending|1" ] \
  || fail "the real customer was not kept whole"
[ "$(q -c "select nextval('app.order_no_seq')")" = "1" ] || fail "order numbers do not start again at 1"
dropdb -h $H -p $PORT -U postgres $DB
echo "AGENT SAMPLE CHECK OK"
