#!/usr/bin/env bash
# Wait until a deploy is live, by its commit (guard for LESSONS.md L-023 and L-024).
# Usage: bash scripts/wait-live.sh https://<test address> <commit id> [bypass header value file]
# Asks <address>/api/health, which answers {"ok":true,"commit":"abc1234",...}.
# Stops AT ONCE if the answer has no "commit" (then this page cannot tell which build is live: do not wait, look in Vercel).
# Otherwise tries TRIES times, WAIT seconds apart, and ends with "LIVE ..." (exit 0) or "NOT live ..." (exit 1).
set -u
BASE="${1:?Give the site address}"; WANT="${2:?Give the commit id}"; BYPASS_FILE="${3:-}"
TRIES="${TRIES:-40}"; WAIT="${WAIT:-15}"
WANT="$(printf '%s' "$WANT" | cut -c1-7)"
# L-045: the local test start-up writes the placeholder "local" into a missing key file; never send it to Vercel
if [ -n "$BYPASS_FILE" ] && [ "$(tr -d '[:space:]' < "$BYPASS_FILE" 2>/dev/null)" = "local" ]; then
  echo "CANNOT WAIT: $BYPASS_FILE holds the local placeholder, not the Vercel bypass key (Vercel shows its Security Checkpoint). Check the deploy in Vercel instead."
  exit 3
fi
ask() {
  if [ -n "$BYPASS_FILE" ]; then curl -sS --max-time 20 -H "x-vercel-protection-bypass: $(cat "$BYPASS_FILE")" "$BASE/api/health" 2>/dev/null | head -c 300
  else curl -sS --max-time 20 "$BASE/api/health" 2>/dev/null | head -c 300; fi
}
first="$(ask)"
if ! printf '%s' "$first" | grep -q '"commit":"'; then
  echo "CANNOT WAIT: the health answer shows no commit, so it can never show $WANT. Answer: ${first:-no answer}"
  exit 2
fi
last="$first"
for i in $(seq 1 "$TRIES"); do
  if printf '%s' "$last" | grep -q "\"commit\":\"$WANT\""; then echo "LIVE (try $i): $last"; exit 0; fi
  [ "$i" -lt "$TRIES" ] && sleep "$WAIT" && last="$(ask)"
done
echo "NOT live after $TRIES tries: $last"
exit 1
