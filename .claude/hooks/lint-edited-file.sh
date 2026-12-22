#!/bin/bash
# After each edit: lint only that file. Exit 2 hands the errors back to Claude.
file=$(node -pe 'JSON.parse(require("fs").readFileSync(0)).tool_input?.file_path ?? ""')
case "$file" in
  "$CLAUDE_PROJECT_DIR"/apps/web/*.ts | "$CLAUDE_PROJECT_DIR"/apps/web/*.tsx) app=web ;;
  "$CLAUDE_PROJECT_DIR"/apps/api/src/*.ts) app=api ;;
  *) exit 0 ;;
esac
cd "$CLAUDE_PROJECT_DIR/apps/$app" || exit 0
[ -f "$file" ] && [ -x node_modules/.bin/eslint ] || exit 0
out=$(node_modules/.bin/eslint "$file" 2>&1) || { echo "$out" >&2; exit 2; }
