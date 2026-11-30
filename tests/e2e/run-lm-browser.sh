#!/usr/bin/env bash
# Browser check of the Lead Manager screens (phone and desktop sizes). Uses an in-memory database, so it needs no PostgreSQL.
# Set HARNESS_DATABASE_URL=postgres://user:pass@host:5432/postgres to run against a real PostgreSQL server instead.
# Needs Node 20+, Python 3 with Playwright and Chromium. Usage: tests/e2e/run-lm-browser.sh
set -uo pipefail
cd "$(dirname "$0")/../.."; pids=()
cleanup() { for p in "${pids[@]}"; do kill "$p" 2>/dev/null; done; pkill -f '[l]m-harness' 2>/dev/null; pkill -f '[s]erve-static' 2>/dev/null; node infrastructure/deployment/generate-static-config.mjs >/dev/null; echo "Cleaned up. (Rebuild the front ends with VITE_API_URL before deploying.)"; }
pkill -f '[l]m-harness' 2>/dev/null; pkill -f '[s]erve-static' 2>/dev/null; sleep 1
trap cleanup EXIT
API_ORIGIN=http://localhost:4000 node infrastructure/deployment/generate-static-config.mjs >/dev/null
for d in central-admin client-portal; do (cd "apps/$d" && VITE_API_URL=http://localhost:4000 npx vite build >/dev/null 2>&1) || { echo "build of $d failed"; exit 1; }; done
(cd apps/api && npx tsx ../../tests/e2e/lm-harness.mts >/tmp/lm-harness.log 2>&1) & pids+=($!)
node infrastructure/deployment/serve-static.mjs apps/central-admin/dist 4182 >/dev/null 2>&1 & pids+=($!)
node infrastructure/deployment/serve-static.mjs apps/client-portal/dist 4183 >/dev/null 2>&1 & pids+=($!)
for i in $(seq 1 40); do curl -s -m 2 localhost:4000/api/health >/dev/null && break; sleep 1; done
python3 tests/e2e/lm_browser.py
