#!/bin/bash
# Runs the browser tests on the local test copy in number order (lesson L-040, repeated x3): later tests use what
# earlier ones made (t38 needs t30's customer), so a test is never run alone on a fresh copy.
# t21–t24 are for the shared test address; t41 only takes pictures (run it on its own fresh copy).
# Usage: bash scripts/e2e/run-all.sh <work folder>      (start a fresh copy first: scripts/e2e/local/start.sh)
W=${1:?give the work folder used by scripts/e2e/local/start.sh}
cd "$(dirname "$0")/../.." || exit 1
LOG="$W/run-all.log"; : > "$LOG"
failed=()
for f in $(ls scripts/e2e/t*.cjs | sort -V); do
  n=$(basename "$f" | sed -E 's/^t([0-9]+).*/\1/')
  if [ "$n" -lt 25 ] || [ "$n" -eq 41 ]; then continue; fi
  echo "=== $(basename "$f")" | tee -a "$LOG"
  SF_E2E_DIR="$W" SF_E2E_BASE=http://localhost:3100 timeout 900 node "$f" >> "$LOG" 2>&1
  code=$?
  tail -1 "$LOG"
  [ $code -eq 0 ] || failed+=("$(basename "$f")")
done
if [ ${#failed[@]} -gt 0 ]; then echo "RUN-ALL: FAILED: ${failed[*]} (details in $LOG)"; exit 1; fi
echo "RUN-ALL: every test passed (details in $LOG)"
