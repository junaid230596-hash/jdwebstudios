# Real PostgreSQL verification (2026-11-27)

Server: PostgreSQL 16.15 (Ubuntu package, local, disposable). Everything below was actually executed.

| Check | Result |
|---|---|
| Migrations 001-010 on an empty database (`npm run db:migrate`) | All 10 applied, 56 tables (11 `lm_*`) |
| Run the migration command again | "Database is up to date", nothing re-applied |
| Upgrade a database holding data at migration 008 to 010 | 009 and 010 applied; existing clients, projects and users unchanged; 3 new `leadmanager.*` permissions added; founder has all 3 |
| Whole API test suite on real PostgreSQL (`tests/e2e/run-real-postgres.sh`) | Re-run after reports/exports (migration 011): all 19 files, 186 of 186 passed (includes 5 real-only concurrency tests). Run in three batches because the full suite now takes longer than the tool time limit here |
| Same suite on the in-memory test database | 181 passed, 5 skipped (the real-only tests) |
| Lead Manager and agency screens in Chromium (phone 375px and desktop 1280px) against real PostgreSQL | 105 of 105 passed (includes reports and approved exports) |
| `backup.sh` on a database with data | Dump written, readable, checksum created |
| `verify-restore.sh` | Restored into a temporary database; every table's row count matched |
| `restore.sh` into an empty database | Restored; Lead Manager data and permissions present; integrity check passes |
| `restore.sh` into a non-empty database | Refused (needs CONFIRM_OVERWRITE=yes) |
| `restore.sh` with a damaged backup file | Refused (checksum mismatch) |
| `integrity-check.sh` (live and restored) | All checks passed (after the rule fix below) |

## Problems the real run found, now fixed
1. **Duplicate leads under simultaneous submissions.** Ten submissions from the same person at the same instant created 9 duplicate leads on real PostgreSQL (the in-memory database could not show this). Fix: the check-and-insert now runs in a transaction that takes a lock per person/external id. Verified: ten at once create one lead.
2. **My first fix deadlocked** (it wrote a log entry on a second database connection while a transaction was open, which can exhaust the connection pool). Fix: the transaction only decides; logging and replies happen after it ends. Verified with more simultaneous requests than pool connections.
3. **Integrity check false alarm.** The old rule said every converted lead must have a client created from it, which is no longer true now that a lead can be linked to an existing client. The rule now accepts a recorded link. Also added 3 Lead Manager integrity rules.
4. Test-only: real PostgreSQL returns big numbers as text; three assertions now compare numbers properly. The app itself already handled this.

Also verified on real PostgreSQL: four workers running at once sent each of 40 webhooks and each of 40 emails exactly once (row claiming with SKIP LOCKED), and three schedulers at once queued one reminder.

## Not verified
Neon or any managed/pooled PostgreSQL (SSL, connection pooler), PostgreSQL versions other than 16, large data volumes and speed, backups taken while the system is busy, restoring onto a different PostgreSQL version, Railway/Vercel/Cloudflare deployment.

## How to repeat
- `TEST_DATABASE_URL=postgres://user:pass@host:5432/postgres tests/e2e/run-real-postgres.sh` (user must be allowed to create/drop databases)
- `HARNESS_DATABASE_URL=postgres://... tests/e2e/run-lm-browser.sh`
- Never point these at a production database: they create and drop databases named `t_*`, `jdws_tpl_*` and `jdws_e2e`.

## Addendum 2026-12-04: migrations 013 to 017
PostgreSQL 16.15 again. All test files passed on real PostgreSQL (0 failures). Migrations 001 to 017 apply on an empty database (69 tables) and again report "up to date". A database at migration 012 with data upgrades to 017 with the data unchanged. `integrity-check.sh` (with four new rules), `backup.sh` and `verify-restore.sh` pass. Details in `TESTING.md`.
