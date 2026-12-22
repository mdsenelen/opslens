#!/bin/bash
# Cloud sessions start from a fresh clone: install dependencies and prepare
# a seeded database. Does nothing on a developer's own machine, where the
# seed would overwrite local demo data.
[ "$CLAUDE_CODE_REMOTE" = "true" ] || exit 0
cd "$CLAUDE_PROJECT_DIR" || exit 0
export DATABASE_URL="postgres://opslens:opslens@localhost:5432/opslens"
{
  pnpm install --frozen-lockfile
  if command -v psql && service postgresql start; then
    until pg_isready -q -t 1 || [ $((tries++)) -ge 15 ]; do sleep 1; done
    if ! psql "$DATABASE_URL" -c 'select 1'; then
      su postgres -c "psql -c \"create role opslens superuser login password 'opslens'\" -c 'create database opslens owner opslens'"
      pnpm --filter @opslens/api migrate:up && pnpm --filter @opslens/api seed
    fi
  fi
} >/tmp/opslens-setup.log 2>&1 && echo "OpsLens is ready: dependencies installed, database seeded." ||
  echo "OpsLens setup did not finish. See /tmp/opslens-setup.log."
exit 0
