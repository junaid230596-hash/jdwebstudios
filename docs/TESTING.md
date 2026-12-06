# Testing
Run `npm test` (API: 233 tests pass and 5 real-PostgreSQL-only tests are skipped, each on a fresh in-memory PostgreSQL via PGlite; set `TEST_DATABASE_URL` or run `tests/e2e/run-real-postgres.sh` to run all of them on real PostgreSQL) and `npm run build` (type checks all apps).
Covered so far: public lead form and spam protection, sign-in, lockout, rate limits, CSRF origin check, sessions, password change/reset, role permissions on every admin area, client-account blocking, CRM CRUD and conversion, projects/tasks, invoice maths, sequential numbering, locked invoices, partial and simultaneous payments, voids, expenses, report accuracy, audit logs, departments and who can see them, department revenue attribution, recurring income, product directory and its public safe fields, product reporting keys (shown once, hashed, rotation, revocation, no customer data, rate limit), and the client portal: invitations, who can use portal and admin routes, client data isolation (two companies, guessed and tampered ids, ignored client ids in query and body, hidden drafts, voided items and internal notes), support conversations with hidden internal notes, account blocking and reset links, shared documents.
Also checked, by running every admin page and every client portal page at 320 to 768 px and every public page at 320 to 1280 px (no sideways scrolling, tap targets 44px or more). Also checked by hand against a real PostgreSQL 16: all migrations, founder provisioning, and browser walkthroughs of the admin app at phone width (no sideways scroll, tap targets at least 44px).
Not yet covered: email delivery, file uploads, printed invoice output on paper/PDF, live-domain and deployment checks (M8), backup restore (M8).

## Deployment checks (M8)
- `npm test` includes production start-up checks, route-aware CORS, readiness, Secure cookies and logging tests.
- `node infrastructure/deployment/predeploy-check.mjs` after `VITE_API_URL=https://api.jdwebstudios.com npm run build`.
- `infrastructure/backup/verify-restore.sh` proves a backup restores and matches the live tables.
- `infrastructure/deployment/verify-live.sh` runs 33 outside-in checks against a deployment. Run against local servers: 33 passed. Not yet run against a real domain.

## Final verification (M9)
- `tests/e2e/run-e2e.sh`: the 16-step business journey in a real browser against a throw-away database, with four separate origins, Content-Security-Policy active, layout checks (sideways scrolling, tap targets) and a data-integrity check at the end. Passed.
- `tests/access-matrix.test.ts` (part of `npm test`): guard check over every route (116 found).
- `infrastructure/backup/integrity-check.sh`: 17 data checks; proven to catch injected faults.
Not automated in CI: the browser journey (needs a local database and a browser), and everything that needs your live accounts.

## Final verification (Phases 8 and 9, 2026-11-29)
| Run | Result |
|---|---|
| API tests, in-memory database | 19 files: 181 passed, 5 skipped (the skipped ones need a real server) |
| API tests, real PostgreSQL 16 | 19 files: **186 of 186 passed** (includes simultaneous-worker and simultaneous-submission tests) |
| 16-step business journey in a real browser against real PostgreSQL (`tests/e2e/run-e2e.sh`) | 16 of 16 steps and the integrity check passed |
| Lead Manager screens, reports, exports, conversion, at phone (375px) and desktop (1280px) (`tests/e2e/run-lm-browser.sh`, with `HARNESS_DATABASE_URL`) | 105 of 105 passed |
| Public website, 37 pages, both sizes: accessibility scan, sideways scroll, errors, strict security policy, contact form | 0 violations, none, none, none, working |
| Production-mode start of the compiled API on real PostgreSQL | refuses unsafe settings; migrates; provisions founder; boots; Secure cookies; webhooks refuse without `LM_ENCRYPTION_KEY`; lead intake works |
| Backup, restore, damaged-file and non-empty refusals; integrity check | passed |
| Blinxot: server / client tests, build, production dependencies | 470 of 470 / 164 of 164, clean, 0 vulnerabilities |
| Blinxot to HQ report against the real HQ API | 10 of 10 |
Commands: `npm test`; `TEST_DATABASE_URL=postgres://... tests/e2e/run-real-postgres.sh`; `tests/e2e/run-e2e.sh`; `tests/e2e/run-lm-browser.sh`. The `.sh` files need Git Bash or WSL on Windows. For real PostgreSQL, run the suite in two or three groups if your tool has a time limit.
Not covered: real devices and Safari, screen readers, real-network speed (Lighthouse), real email, anything on your real domain or hosts, load.

### Update after the Activity log (2026-11-29)
API tests: 20 files; in memory 186 passed + 5 skipped; real PostgreSQL 191 (the 186 before plus 5 new activity-log tests, which pass on both databases; the files touching the changed endpoint were re-run on both). Browser checks for Lead Manager, exports, conversion and the activity log: 118 of 118 on real PostgreSQL.

### Update after business unit reporting (2026-11-29)
API tests: 21 files; in memory 191 passed + 5 skipped; real PostgreSQL 196 (the 186 from the final run, plus 5 activity log and 5 business unit tests). The finance, departments, business unit, route access and activity log files were re-run on both databases after the change. The 16-step journey: 16 of 16 and integrity check passed. Browser checks (Lead Manager, exports, conversion, activity log, business units): 135 of 135 on real PostgreSQL.

## Verification of the newer HQ modules (migrations 013 to 017), 2026-12-04
All of this was executed:
- In-memory suite: 233 passed, 5 skipped (the real-only ones), 0 failed.
- Real PostgreSQL 16.15: every test file passed with 0 failures, including the 7 new suites (42 tests) and the real-only concurrency tests.
- `npm run db:migrate` on an empty database: 17 migrations, 69 tables; a second run says "Database is up to date".
- Upgrade from a database at migration 012 holding a client, project and expense: 013 to 017 applied, the data was unchanged, and the permissions were exactly as intended (founder: all ten new ones; other roles: only documents.read, attendance.self, and marketing.read for sales and department managers).
- `integrity-check.sh` now also checks document versions, hired candidates, enabled AI providers and attendance times; all passed. `backup.sh` and `verify-restore.sh` matched every table including stored file bytes.
- Browser (Chromium, phone width 390px) with `tests/e2e/run-hq-modules.sh`: 9 steps passed (Settings, Documents, Marketing, Recruitment, Attendance, Tasks, AI providers, mobile menu), with no layout overflow, no small tap targets and no unexpected console errors. It confirms a saved AI key never appears on the page and is not stored in plain text, and that hiring creates no login.
- Original 16-step browser journey (`tests/e2e/run-e2e.sh`): passed, no policy violations or unexpected errors, integrity checks passed.
Not verified: a real phone, other browsers (Safari, Firefox), real email or AI providers, and the deployed hosting.
