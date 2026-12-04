#!/usr/bin/env bash
# Runs the whole business journey (public enquiry to client portal, reports, products) in a real browser,
# against a throw-away database, with the website, JD Central, the portal and the API on four separate addresses.
# Needs: a local PostgreSQL you can create databases in, Node 20+, Python 3 with Playwright (pip install playwright; playwright install chromium).
# Usage: PG_ADMIN_URL=postgres://postgres@localhost:5432/postgres tests/e2e/run-e2e.sh
set -uo pipefail
cd "$(dirname "$0")/../.."
admin="${PG_ADMIN_URL:-postgres://postgres@localhost:5433/postgres}"
db="jdws_e2e_$(date +%s)"; base="${admin%/*}"; pids=()
cleanup() {
  for p in "${pids[@]}"; do kill "$p" 2>/dev/null; done
  pkill -f '[s]rc/server.ts' 2>/dev/null; pkill -f '[s]erve-static' 2>/dev/null   # the API and file servers started through npx/tsx keep running unless stopped by name
  psql "$admin" -qc "drop database if exists $db with (force)" >/dev/null 2>&1
  node infrastructure/deployment/generate-static-config.mjs >/dev/null   # put the production headers back
  echo "Cleaned up. (Rebuild the front ends with VITE_API_URL before deploying.)"
}
pkill -f '[s]rc/server.ts' 2>/dev/null; pkill -f '[s]erve-static' 2>/dev/null; sleep 1
trap cleanup EXIT
psql "$admin" -qc "create database $db" || exit 1
export DATABASE_URL="$base/$db" DATABASE_SSL=false NODE_ENV=development
export CORS_ORIGINS=http://localhost:4182,http://localhost:4183 PUBLIC_ORIGINS=http://localhost:4181 ADMIN_URL=http://localhost:4182 PORTAL_URL=http://localhost:4183 RATE_LIMIT_PER_MINUTE=100000 API_PORT=4000
npm run db:migrate >/dev/null 2>&1 || { echo "migrations failed"; exit 1; }
printf 'founder@example.com\nFounder Test\nFounderPass12345\nFounderPass12345\n' | npm run provision:founder >/dev/null 2>&1 || { echo "founder setup failed"; exit 1; }
API_ORIGIN=http://localhost:4000 node infrastructure/deployment/generate-static-config.mjs >/dev/null
for d in company-website central-admin client-portal; do (cd "apps/$d" && VITE_API_URL=http://localhost:4000 npx vite build >/dev/null 2>&1) || { echo "build of $d failed"; exit 1; }; done
(cd apps/api && npx tsx src/server.ts >/tmp/e2e-api.log 2>&1) & pids+=($!)
node infrastructure/deployment/serve-static.mjs apps/company-website/dist 4181 >/dev/null 2>&1 & pids+=($!)
node infrastructure/deployment/serve-static.mjs apps/central-admin/dist 4182 >/dev/null 2>&1 & pids+=($!)
node infrastructure/deployment/serve-static.mjs apps/client-portal/dist 4183 >/dev/null 2>&1 & pids+=($!)
for i in $(seq 1 30); do curl -s -m 2 localhost:4000/api/health/db >/dev/null && break; sleep 1; done
python3 tests/e2e/journey.py
code=$?
if [ "$code" = 0 ]; then
  echo "--- data integrity after the journey"; DATABASE_URL="$base/$db" infrastructure/backup/integrity-check.sh | tail -2
fi
exit $code
