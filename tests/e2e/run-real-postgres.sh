#!/usr/bin/env bash
# Runs the whole API test suite on REAL PostgreSQL instead of the in-memory test database.
# Usage: TEST_DATABASE_URL=postgres://user:pass@host:5432/postgres tests/e2e/run-real-postgres.sh
# The user needs permission to create and drop databases (databases named t_* and jdws_tpl_* are created and removed).
# On a disposable Ubuntu machine without a server: apt-get install postgresql, then the script below starts it.
set -uo pipefail
cd "$(dirname "$0")/../.."
if command -v pg_ctlcluster >/dev/null && [ -z "${TEST_DATABASE_URL:-}" ]; then
  pg_ctlcluster 16 main start 2>/dev/null || true; sleep 3
  su postgres -c "psql -qc \"CREATE ROLE jdws LOGIN SUPERUSER PASSWORD 'jdws_test_pw'\"" 2>/dev/null || true
  export TEST_DATABASE_URL=postgres://jdws:jdws_test_pw@localhost:5432/postgres
fi
: "${TEST_DATABASE_URL:?set TEST_DATABASE_URL}"
cleanup() { psql "$TEST_DATABASE_URL" -Atc "select datname from pg_database where datname ~ '^(t_[0-9]+_[a-z0-9]+_[0-9]+|jdws_tpl_[0-9]+_[a-z0-9]+|t_[0-9]+_[0-9]+|jdws_tpl_[0-9]+)$'" | while read -r d; do psql "$TEST_DATABASE_URL" -qc "DROP DATABASE IF EXISTS $d WITH (FORCE)" >/dev/null 2>&1; done; }
cleanup; psql "$TEST_DATABASE_URL" -Atc "select 'PostgreSQL ' || current_setting('server_version')"
(cd apps/api && npx vitest run --reporter=default 2>&1 | tee /tmp/real-pg-tests.log | grep -E "Test Files|Tests |FAIL|×"); status=${PIPESTATUS[0]}
cleanup; exit "$status"
