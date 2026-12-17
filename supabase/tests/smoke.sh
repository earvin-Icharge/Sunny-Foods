#!/bin/bash
# Runs the database tests (smoke.sql) twice, each time on a freshly loaded local copy:
#   1. the usual way: the database plans each query with the real values (what a connection does on its first runs)
#   2. with the kept plan (plan_cache_mode = force_generic_plan): what a connection does after about five runs
# Guard, 2026-12-17 (0.11.0): the order price function divided by zero only with the kept plan, so every test
# passed while the real app could fail later on the same connection. A fault that shows only one way stops here.
# Usage: bash supabase/tests/smoke.sh        (ends with "SMOKE OK (both ways)" or "SMOKE FAILED")
D="$(cd "$(dirname "$0")" && pwd)"; H=/var/lib/postgresql/sf; PORT=54329; DB=${DB:-sf_test}
OUT=${OUT:-/tmp}; LAST="roles cleanup OK"     # the last line smoke.sql prints
fail() { echo "SMOKE FAILED: $1"; exit 1; }
one() {   # $1 = name of the way, $2 = options for the database
  DB=$DB "$D/load.sh" > "$OUT/smoke_load_$1.out" 2>&1 || { tail -5 "$OUT/smoke_load_$1.out"; fail "the migrations did not load ($1)"; }
  PGOPTIONS="$2" psql -h $H -p $PORT -U postgres -d $DB -v ON_ERROR_STOP=1 -q -f "$D/smoke.sql" > "$OUT/smoke_$1.out" 2>&1
  code=$?
  if [ $code -ne 0 ] || ! grep -q "$LAST" "$OUT/smoke_$1.out"; then grep -n -m1 -A6 "ERROR" "$OUT/smoke_$1.out"; fail "smoke.sql stopped ($1; whole answer in $OUT/smoke_$1.out)"; fi
  echo "smoke.sql passed: $1"
}
one "usual" ""
one "kept-plan" "-c plan_cache_mode=force_generic_plan"
echo "SMOKE OK (both ways)"
