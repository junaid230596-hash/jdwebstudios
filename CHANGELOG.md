# Changelog
## 0.1.0 - Milestone 1
- Monorepo, API skeleton with health route, helmet, CORS, rate limiting, 3 passing tests
- Vite/React/Tailwind website shell, shared-types package, migration runner and 001 migration
## 0.2.0 - Milestone 2
- 16 public pages, mobile-first design, SEO component, sitemap.xml, robots.txt, SPA redirects
- POST /api/leads: server validation, honeypot, rate limit, consent, migration 002_leads.sql
- 10 API tests; browser checks for overflow and tap targets on phone/tablet/desktop
## 0.3.0 - Milestone 3
- Migration 003: users, roles, permissions, sessions, password resets, audit log
- Sign-in with scrypt passwords, server-side sessions, lockout, rate limits, CSRF origin check
- Role-based admin routes, founder provisioning command, user management, audit logs
- 30 automated tests; migrations, founder provisioning, sign-in and lead storage verified on PostgreSQL 16
## 0.4.0 - Milestone 4
- Migration 004: pipeline stages, clients, notes, lead activities, lead upgrades
- CRM API: leads (search, filters, follow-ups, notes, archive, convert), clients, dashboard, CSV export
- JD Central admin app (mobile-first): sign-in, overview, leads, lead detail, pipeline, clients
- 44 API tests; browser walkthrough on phone width against PostgreSQL 16
## 0.5.0 - Milestone 5
- Migration 005: projects, milestones, tasks, proposals, invoices (integer paise), payments with receipts, expenses
- Server-side invoice maths, gap-free numbering on issue, locked issued invoices, safe partial payments, voids
- Reports: money (invoiced, collected, expenses, receivables, profit estimate), sales conversion, outstanding invoices
- Admin screens for all of the above; printable invoice view
- About 65 API tests; full browser walkthrough on PostgreSQL 16
## 0.6.0 - Milestone 6
- Migration 006: departments and members, recurring services, products, product reporting keys and metrics
- Departments link to leads, projects, invoices and expenses; department pages and a revenue-by-department report
- Recurring services with contracted monthly income
- Product admin, public directory page on the website, and a restricted key-based reporting endpoint for products such as Blinxot
- Layout fixes found by testing: wrapping header rows and stat cards on very small phones, public header switches to the menu below 1024 px
## 0.7.0 - Milestone 7
- Migration 007: client portal accounts, invitations, shared document links, support tickets
- Client portal app: sign-in via invitation, projects with milestones, invoices (printable), proposals, maintenance plans, documents, support requests and conversations, profile
- JD Central: portal access per client (invite, reset link, block), shared documents, Support inbox, per-project "show in portal"
- 97 API tests, including client data isolation
- Fixes found by testing: project creation regression, role-mismatch sign-in messages, JSON message when the general rate limit is hit, invoice pages now have a heading, wide invoice tables scroll inside their card on very small phones
## 0.8.0 - Milestone 8 (deployment preparation)
- API: refuses unsafe production settings, graceful shutdown, readiness check (/api/health/db), route-aware CORS (public website vs sign-in apps), request logging without secrets, shared database pool, compiled migration and founder commands, PORT support
- Front ends: configurable API address, security headers and routing generated for Cloudflare Pages / Netlify and Vercel, tested with a Content-Security-Policy in a real browser
- Backups: backup, restore and verify-restore scripts (tested: full restore matched every table)
- Pre-deploy safety check, live verification script (33 checks), CI workflow, Dockerfile, compose and tunnel templates (container files untested: no Docker here), backup workflow template
- Dependencies upgraded to fix known flaws (Express, React Router, Vite, tsx, Vitest); remaining advisories assessed in SECURITY.md
- DEPLOYMENT.md and COST_ESTIMATE.md written from current vendor pages (21 Oct 2026)
## 0.9.0 - Milestone 9 (final verification)
- Access-control matrix test over all 116 routes; repeatable 16-step browser journey (`tests/e2e/run-e2e.sh`); 17-check data-integrity script
- Team page (add, block, reset link) and activity log viewer; staff password reset page; one-time reset links for staff; `npm run reset-password` for the founder; `RATE_LIMIT_PER_MINUTE`
- ACCEPTANCE.md and OPERATIONS.md; README rewritten
## 0.9.1 - first-run fixes (found by running the zip from a clean copy)
- The shared package is now used straight from its source, so `npm run dev:web` no longer fails with "Failed to resolve entry for package @jdws/shared-types"
- The API now reads the `.env file` (Windows line endings and Notepad's byte-order mark included); previously the README step "copy .env.example to .env" had no effect
- README quick start rewritten with Windows commands

## Release 2 (2026-11)
- Lead Manager: client workspaces, keys, intake API, browser form, webhooks, reports, approved exports, notifications and reminders (migrations 009 to 011); staff screens in JD Central and client screens in the portal.
- Lead to client conversion: duplicate check, link to an existing client, optional first project.
- Group approvals can only be decided by the founder.
- Public website: accessibility (0 violations), tap targets, deeper brand orange, shared cached styles, self-hosted fonts, lighter images, stricter security policy, richer structured data, Industries page, corrected Blinxot text, sitemap dates, hidden placeholder social links.
- Dependencies: body-parser 1.20.9, zod 4.6.7, react-router-dom 7.18.7 (0 production vulnerabilities).
- Tests: journey updated for the new conversion panel and the Products page address; real PostgreSQL mode, concurrency tests, browser tests for Lead Manager and exports; backup integrity rules extended.
- Fixed on the way: duplicate leads under simultaneous submissions; impossible report dates returning a server error; light-on-light banners and buttons on five dark concept pages; integrity rule that flagged linked leads.

- Staging support: `STAGING=1` for the header generator (website tells search engines not to index it); website analytics now loads only on `jdwebstudios.com` and `www.jdwebstudios.com`; new `docs/STAGING.md`.

- Activity log screen in JD Central (filters by dates, action, person and search; paging) with a filterable read-only API; the Team page links to it.

- Business unit reporting: departments can be linked to a business unit (migration 012); the dashboard and Reports pages can be filtered by business unit; new "By business unit" money table that adds up to the overall figures.
