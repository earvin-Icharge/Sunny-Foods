#!/usr/bin/env bash
# Try a look-up query on the local test database BEFORE sending it to the real one (guard for LESSONS.md L-027, repeat 4).
# The local copy has the same tables, columns and functions (./supabase/tests/load.sh), so a wrong table or column
# name stops here and costs nothing. It runs read-only: a query that tries to change something is refused.
# Usage: bash scripts/try-sql.sh "select ... ;"      or      bash scripts/try-sql.sh path/to/query.sql
# A CHANGE for the real database is tried the same way with --change (L-027, repeat 5): it runs for real on the
# local copy, so every table and column name in it is checked, and it is undone at the end (rollback).
#        bash scripts/try-sql.sh --change path/to/change.sql
# Ends with "TRY-SQL OK" (exit 0) or "TRY-SQL FAILED" (exit 1). Send the query to the real database only after OK.
# Supabase's own tables (its migration list, its logs) are not in the local copy: read those with the Supabase
# tools, and keep them out of a query tried here.
set -u
MODE="read only"; if [ "${1:-}" = "--change" ]; then MODE="read write"; shift; fi
Q="${1:?Give the query, or a .sql file}"
HOST="${SF_TEST_PGHOST:-/var/lib/postgresql/sf}"; PORT="${SF_TEST_PGPORT:-54329}"; DB="${SF_TEST_DB:-sf_test}"
if [ -f "$Q" ]; then Q="$(cat "$Q")"; fi
# Guard (lesson L-032 note, repeated 2026-12-18): after the cloud machine restarts the local database is stopped.
# Start it here (same command as the session notes), then check again; a stale lock file from the restart is removed.
if ! psql -h "$HOST" -p "$PORT" -U postgres -d "$DB" -Atc "select 1" >/dev/null 2>&1 && [ -d "$HOST/data" ]; then
  echo "try-sql: the local database was stopped; starting it."
  rm -f "$HOST/data/postmaster.pid"
  su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D $HOST/data -o '-k $HOST -p $PORT' -l $HOST/log.txt -w start" >/dev/null 2>&1 || true
fi
if ! psql -h "$HOST" -p "$PORT" -U postgres -d "$DB" -Atc "select 1" >/dev/null 2>&1; then
  echo "TRY-SQL FAILED: the local test database ($DB) does not answer. Start it and run ./supabase/tests/load.sh first."
  exit 1
fi
if printf 'begin transaction %s;\n%s\n;rollback;\n' "$MODE" "$Q" | psql -h "$HOST" -p "$PORT" -U postgres -d "$DB" -v ON_ERROR_STOP=1 -At -f - ; then
  if [ "$MODE" = "read write" ]; then echo "(the change was undone on the local copy)"; fi
  echo "TRY-SQL OK"
else
  echo "TRY-SQL FAILED: fix the query here first; do not send it to the real database."
  exit 1
fi
