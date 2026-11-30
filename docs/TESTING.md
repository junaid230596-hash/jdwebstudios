# Testing
Run `npm test` (API: 113 tests, each on a fresh in-memory PostgreSQL via PGlite) and `npm run build` (type checks all apps).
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
