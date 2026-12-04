> **Superseded for current status by `FINAL_QA_REPORT.md` and `PRODUCTION_READINESS.md` (2026-11-29).** The text below is the earlier acceptance record and is kept for history.

# Acceptance record

Your master prompt says a milestone is complete only when its acceptance criteria are met and that I must report what was actually tested. This is that report. "Verified" means I ran it here against real PostgreSQL 16 and real browsers. Nothing has been run on your real domain or accounts.

**Overall: the software is complete for the scope below and verified locally. It is NOT live.** Going live needs your accounts and a few decisions (see NEXT_STEPS.md).

| Milestone | Criteria from your prompt | Status | Evidence |
|---|---|---|---|
| 1 Architecture and setup | repo, front end and back end, env templates, conventions, architecture doc, migrations, tests | Met | monorepo (npm workspaces), `.env.example`, ARCHITECTURE.md, migration runner, test suite |
| 2 Public website | 16 pages, design system, services, portfolio, pricing, working lead forms, SEO basics, responsive | Met | all pages built; lead form validated on the server with spam protection; sitemap, robots, canonical, structured data; no sideways scrolling and 44px tap targets from 320 to 1280 px |
| 3 Authentication and database | tables, login, founder set up securely, role-based access, persistence and access tests | Met | scrypt passwords, sessions, lockout, CSRF origin check; no default admin; founder created by a server command |
| 4 JD Central CRM | leads, follow-ups, clients, pipeline, dashboard, CRUD verified | Met, except editing stage names in the screen | CRUD tested; the 7 stages are fixed in the screen (the table supports editing; a screen was not built) |
| 5 Projects and finance | projects, tasks, proposals, invoices, payments, expenses, accurate reports | Met, except receipt uploads and server-made PDFs | whole-rupee-in-paise maths, locked invoices, safe part payments, reports checked against known figures; printing to PDF from the browser works |
| 6 Departments and products | departments, product directory, independent links, secure reporting for approved product data | Met | department access and revenue by department; Blinxot listed as In development and unlisted; key-protected aggregate-only reporting |
| 7 Client portal | client accounts, project visibility, invoices and support, data isolation verified | Met, except email delivery | invitation links instead of emails; isolation proven by tests and in the browser with two companies |
| 8 Production deployment | deployment config, database and storage, DNS and Cloudflare, HTTPS, backups and monitoring, production-build and security checks | **Prepared, not complete** | config, scripts, guides, production-mode run and a full backup restore all verified locally; the steps that need your accounts are not done; storage not chosen; monitoring tool not chosen |
| 9 Final verification | essential journeys, forms and APIs, access control review, bug fixes, final documentation | Met locally | below |

## Milestone 9 evidence
- **End-to-end journey** (`tests/e2e/run-e2e.sh`, 16 steps, about 2.5 minutes, from an empty database): a visitor's enquiry becomes a lead, then a client; a proposal, project, task, invoice with discount and GST, two part payments, a recurring plan and an expense are recorded; a client accepts an invitation, sees only their own data, raises a support request and recovers a password; reports, dashboard, CSV export, product directory and reporting key work; a sales team member is refused finance and team pages; signing out locks the app. Every figure matched (11,210 invoiced, 7,000 collected, 4,210 owed, 6,200 profit estimate). No Content-Security-Policy violations, no unexpected browser errors, no layout problems.
- **Access control review**: an automated test reads all 116 API routes and checks that anonymous callers are refused on every route not deliberately public; staff with no permissions are refused on every admin route except 5 that show only names; client accounts are refused on all 88 admin routes; staff (including the founder) are refused on the portal; the founder reaches every admin route. Any future route added without a guard fails this test.
- **Data integrity check** (`infrastructure/backup/integrity-check.sh`, 17 checks): passed after the journey; deliberately corrupted copies were caught (7 failures reported for 4 injected faults).
- **Gaps found and fixed during this milestone**: no way for the founder to recover a locked-out colleague (now a one-time reset link in the Team page); no way to recover the founder's own password without direct database access (now `npm run reset-password`); no screen to manage the team or read the activity log (now the Team page); the general rate limit was fixed at 120 a minute (now `RATE_LIMIT_PER_MINUTE`).

## Known limits and deferred work (honest list)
1. **Not deployed.** Domain, Cloudflare, Neon, Railway or home server: your accounts. See DEPLOYMENT.md.
2. **No email.** Invitations and reset links are copied by staff. No email verification. An email provider is undecided.
3. **No file uploads** (expense receipts, client documents) and **no server-made PDFs.** Documents are shared as https links; invoices print to PDF from the browser. Needs a storage decision.
4. **No online payments.** The portal tells clients to contact you. Razorpay is the natural choice given your other projects; not started.
5. **No two-factor sign-in.** Recommended at least for the founder account.
6. **Pipeline stages cannot be renamed or reordered in the screen** (data model supports it).
7. **Clients can view proposals but not accept them** in the portal.
8. **Recurring services record what you agreed; they do not create invoices automatically.**
9. **The public site is a single-page app.** Search engines see content after JavaScript runs, and unknown addresses return a normal 200 page (with a "noindex" instruction) rather than a true 404. Pre-rendering is the fix when SEO matters.
10. **Optional subdomains** (`web.`, `ai.`, `marketing.`, `products.`) are not separate sites; their content is on the main site.
11. **Contact details** (public email, WhatsApp number, business address, tax registration) are not on the site or invoices until you supply them. The Privacy Policy and Terms are drafts needing professional review.
12. **Dependencies**: some development-tool advisories and one React Router item remain (assessed in SECURITY.md); plan the Vite, Vitest and React Router major upgrades.
13. **Differences from your prompt:** Neon PostgreSQL instead of Supabase (your existing stack; Supabase is optional in the prompt); plain SQL with a small query layer instead of an ORM; `packages/ui`, `validation` and `configuration` folders were not created (each app has its own small component file, which duplicates some code); the tests are Vitest for the API and Playwright scripts (not in CI) for the browser.


## Post-acceptance JD Group extension (November 2026)
An initial Group Management extension has been added after the nine original milestones: migration `008_group_management.sql`, permission-checked group overview/workforce API routes, a JD Group page in Central Admin, and the operating model document. The public website has also been updated to position JD Web Studios as a digital agency and product studio and feature Blinxot. These changes are **not yet build-verified or database-tested** in this environment because dependencies could not be installed (the package registry was unavailable). Do not deploy or apply migration 008 to production until dependencies are installed, the build and test suite pass, the migration is applied to a disposable database successfully, and a verified production backup exists.
