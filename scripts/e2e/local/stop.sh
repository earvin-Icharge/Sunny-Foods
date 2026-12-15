#!/bin/bash
# Stops what start.sh started (only those two programs, by their process group).
WORK=${1:?Give the work folder used for start.sh}
[ -f "$WORK/pids" ] || { echo "nothing to stop"; exit 0; }
while read -r pid; do kill -- "-$pid" 2>/dev/null || kill "$pid" 2>/dev/null; done < "$WORK/pids"
rm -f "$WORK/pids"; echo "local app stopped"
