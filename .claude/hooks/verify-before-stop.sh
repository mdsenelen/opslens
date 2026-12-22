#!/bin/bash
# Before Claude says it is done: typecheck and run the fast tests, but only
# if code changed since the last time they passed. Needs no database.
cd "$CLAUDE_PROJECT_DIR" || exit 0
[ -d node_modules ] || exit 0

# Claude is already continuing because of this hook: do not loop forever.
node -e 'process.exit(JSON.parse(require("fs").readFileSync(0)).stop_hook_active ? 0 : 1)' && exit 0

[ -n "$(git status --porcelain -- apps packages)" ] || exit 0
stamp="$(git rev-parse --git-dir)/opslens-verified"
state=$( { git rev-parse HEAD; git diff HEAD -- apps packages; git ls-files -o --exclude-standard -- apps packages | tr '\n' '\0' | xargs -0 -r cat; } | git hash-object --stdin)
[ "$(cat "$stamp" 2>/dev/null)" = "$state" ] && exit 0

if out=$( { pnpm -r typecheck && pnpm -r test; } 2>&1); then
  echo "$state" > "$stamp"
else
  echo "Typecheck or tests fail, so this is not done yet:" >&2
  echo "$out" | grep -v '"level":30' | tail -60 >&2
  exit 2
fi
