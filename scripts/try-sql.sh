#!/usr/bin/env bash
# Try a look-up query on the local test database BEFORE sending it to the real one (guard for LESSONS.md L-027, repeat 4).
# The local copy has the same tables, columns and functions (./supabase/tests/load.sh), so a wrong table or column
# name stops here and costs nothing. It runs read-only: a query that tries to change something is refused.
# Usage: bash scripts/try-sql.sh "select ... ;"      or      bash scripts/try-sql.sh path/to/query.sql
# Ends with "TRY-SQL OK" (exit 0) or "TRY-SQL FAILED" (exit 1). Send the query to the real database only after OK.
set -u
Q="${1:?Give the query, or a .sql file}"
HOST="${SF_TEST_PGHOST:-/var/lib/postgresql/sf}"; PORT="${SF_TEST_PGPORT:-54329}"; DB="${SF_TEST_DB:-sf_test}"
if [ -f "$Q" ]; then Q="$(cat "$Q")"; fi
if ! psql -h "$HOST" -p "$PORT" -U postgres -d "$DB" -Atc "select 1" >/dev/null 2>&1; then
  echo "TRY-SQL FAILED: the local test database ($DB) does not answer. Start it and run ./supabase/tests/load.sh first."
  exit 1
fi
if printf 'begin transaction read only;\n%s\n;rollback;\n' "$Q" | psql -h "$HOST" -p "$PORT" -U postgres -d "$DB" -v ON_ERROR_STOP=1 -At -f - ; then
  echo "TRY-SQL OK"
else
  echo "TRY-SQL FAILED: fix the query here first; do not send it to the real database."
  exit 1
fi
