#!/usr/bin/env python3
# Guard (lessons X-006 / L-016, repeat 2026-12-18): adds new text keys to a message file (messages/<language>/*.json)
# WITHOUT rewriting the file. It inserts the new lines before the file's last "}", refuses a key that is already
# there, and checks that every old and every new value reads back the same. Never load and json.dump a whole
# message file: that rewrites every line (seen in git diff --stat).
# Usage: python3 scripts/add-message-keys.py messages/en/inventory.json new-keys.json
#   new-keys.json holds only the new keys, e.g. {"tabPack": "Pack meat"}. Afterwards read git diff --stat:
#   only added lines (and the one line that gets a comma) may change.
import json, sys
path, newjson = sys.argv[1], sys.argv[2]
s = open(path, encoding="utf-8").read()
old = json.loads(s)
new = json.load(open(newjson, encoding="utf-8"))
for k in new:
    if k in old: sys.exit(f"{path}: key {k} already there")
i = s.rstrip().rfind("}")
body = s[:i].rstrip()
items = list(new.items())
lines = []
for n in range(0, len(items), 3):
    lines.append("  " + ", ".join(f"{json.dumps(k, ensure_ascii=False)}: {json.dumps(v, ensure_ascii=False)}" for k, v in items[n:n+3]))
out = body + ",\n" + ",\n".join(lines) + "\n}\n"
merged = json.loads(out)
assert all(merged[k] == v for k, v in old.items()) and all(merged[k] == v for k, v in new.items())
open(path, "w", encoding="utf-8").write(out)
