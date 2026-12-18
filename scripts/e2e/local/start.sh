#!/bin/bash
# Runs the WHOLE app on this machine for browser tests, with nothing from the live system:
#   local test database (fresh copy "sf_e2e", every migration + one TEST login per role)
#   + stand-in login and file storage (fake-supabase.cjs) + the app itself on http://localhost:3100
# Usage:  bash scripts/e2e/local/start.sh <work folder outside git>      (SKIP_BUILD=1 keeps the last build)
# Then:   SF_E2E_DIR=<work folder> SF_E2E_BASE=http://localhost:3100 node scripts/e2e/<test>.cjs
# Stop:   bash scripts/e2e/local/stop.sh <work folder>
set -u
WORK=${1:?Give a work folder outside git}; ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
case "$(cd "$WORK" 2>/dev/null && pwd || echo "$WORK")" in "$ROOT"*) echo "The work folder must be outside the repo."; exit 1;; esac
H=/var/lib/postgresql/sf; PORT=54329; DBNAME=sf_e2e
mkdir -p "$WORK/files" "$WORK/shots"; cd "$ROOT" || exit 1
[ -f "$WORK/pids" ] && bash "$ROOT/scripts/e2e/local/stop.sh" "$WORK"
# an earlier build that is still running would make this one fail half-way: stop here, before anything is set up
# (lesson L-030, note of 2026-12-17: stopping start.sh does not stop the build it started)
if pgrep -f "next build" > /dev/null || pgrep -x "next-build" > /dev/null; then
  echo "A build of the app is still running on this computer. Wait until it has ended (or stop it), then run start.sh again."; exit 1
fi
# a kept build must be one made by this script: a normal build points at another login server, so no test login works (lesson L-030)
if [ "${SKIP_BUILD:-}" = "1" ] && ! grep -rqs "127.0.0.1:54400" .next/static; then
  echo "The build in .next was not made for the local test copy. Run again without SKIP_BUILD=1."; exit 1
fi

# 1. local database
pg_isready -q -h $H -p $PORT || { rm -f $H/data/postmaster.pid; su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D $H/data -o '-k $H -p $PORT' -l $H/log.txt -w start" >/dev/null; }
DB=$DBNAME supabase/tests/load.sh || exit 1
psql -h $H -p $PORT -U postgres -d $DBNAME -q -v ON_ERROR_STOP=1 -f scripts/e2e/local/seed.sql || { echo "test logins did not load"; exit 1; }

# 2. one password for this run (never printed, never in git) + the accounts file the test helper reads
PW="Lt-$(openssl rand -hex 9)"
# (the query goes in through stdin: psql does not fill in :'pw' for a -c command, lesson L-030)
echo "select json_agg(json_build_object('role', split_part(split_part(p.email, '+', 2), '@', 1), 'email', p.email, 'pw', :'pw')) from app.profiles p where p.email like 'test+%'" \
  | psql -h $H -p $PORT -U postgres -d $DBNAME -At -v ON_ERROR_STOP=1 -v pw="$PW" > "$WORK/test_accounts.json"
grep -q '"role"' "$WORK/test_accounts.json" || { echo "the test accounts file was not made"; exit 1; }
[ -f "$WORK/bypass" ] || echo "local" > "$WORK/bypass"

# 3. settings: everything points at this machine (these win over .env.local)
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54400 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=local-test-key SUPABASE_SECRET_KEY=local-test-secret
export DATABASE_URL=postgres://postgres@127.0.0.1:$PORT/$DBNAME CRON_SECRET=local-test SMS_HOOK_SECRET= SEMAPHORE_API_KEY= NEXT_TELEMETRY_DISABLED=1
# one key per save (rule #67/#85): on the test copy the server REFUSES a save that arrives without its key, so a
# screen that forgets the key fails its test (the real app saves it as before; never set this on Vercel)
export SF_REQUIRE_SAVE_KEY=1

# 4. stand-in login + storage
FAKE_PASSWORD="$PW" FAKE_FILES="$WORK/files" setsid nohup node scripts/e2e/local/fake-supabase.cjs > "$WORK/fake.log" 2>&1 &
echo $! > "$WORK/pids"
for i in $(seq 1 10); do curl -s -m 2 http://127.0.0.1:54400/health | grep -q '"fake":true' && break; sleep 1; done
curl -s -m 2 http://127.0.0.1:54400/health | grep -q '"fake":true' || { echo "the stand-in login server did not start:"; head -5 "$WORK/fake.log"; exit 1; }

# 5. the app
if [ "${SKIP_BUILD:-}" != "1" ]; then npx next build > "$WORK/build.log" 2>&1 || { echo "BUILD FAILED, see $WORK/build.log"; tail -20 "$WORK/build.log"; exit 1; }; fi
setsid nohup npx next start -p 3100 > "$WORK/app.log" 2>&1 &
echo $! >> "$WORK/pids"

# 6. wait until it answers (bounded, lesson L-023) and prove it is the local database
for i in $(seq 1 30); do
  ans=$(curl -s -m 5 http://localhost:3100/api/health || true)
  case "$ans" in *'"ok":true'*) break;; esac
  sleep 2
done
case "$ans" in *'"ok":true'*) ;; *) echo "NOT up after 30 tries. Last answer: $ans"; tail -5 "$WORK/app.log"; exit 1;; esac
n=$(psql -h $H -p $PORT -U postgres -d $DBNAME -At -c "select count(*) from app.profiles where email like 'test+%'")
echo "LOCAL APP UP on http://localhost:3100 (database $DBNAME on this machine, $n test logins). Health: $ans"
