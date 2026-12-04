# Phase 1 Audit — JD Group Operating System (v2 base)

Date: 2026-11-26. Method: both ZIPs extracted and diffed; v2 installed, built and tested here.

## Source of truth
`jd-group-operating-system-v2.zip` is a strict superset of `jd-web-studios-merged.zip` (nothing exists only in merged). v2 adds migration 008, `admin/group.ts`, Group and Governance pages, `GROUP_OPERATING_SYSTEM.md`, and updated website pages.

## Stack
npm workspaces monorepo: Express 4 + TypeScript API (zod, helmet, rate-limit, pg), PostgreSQL migrations 001-008, React apps (central-admin, client-portal), static multi-page company website (Vite), Vitest API tests, Python e2e script, GitHub Actions CI/backup, Docker.

## Verified results (executed, not assumed)
| Check | Result |
|---|---|
| npm ci | OK (267 packages) |
| API build (tsc) | OK |
| company-website build | OK |
| client-portal build | OK |
| central-admin build | FAILED originally (Governance.tsx badge tone 'yellow'); fixed to 'grey', build now OK |
| API tests before changes | 11 files, 117 tests passed |
| New tests added (tests/group.test.ts) | 8 passed |
| Lead Manager browser checks (phone + desktop, Chromium) | 105 of 105 passed |
| Real PostgreSQL 16: migrations, upgrade, 177 tests, browser, backup/restore | PASSED (see REAL_POSTGRES_VERIFICATION.md) |
| Original Python e2e journey, Safari/real devices, Neon, load | NOT run |

## Feature status
- Working (per tests): auth/sessions/lockout, RBAC, CRM, clients, projects/tasks, proposals/invoices/payments/expenses, departments, products, client portal and isolation, audit log, backups scripts.
- Partially working: Group HQ (overview, workforce, AI assignments, goals, approvals: API now tested; UI not browser-tested).
- Missing: Lead Manager workspaces, per-client API keys, webhooks, embed snippet, custom fields, duplicate detection, automation; email; file uploads; Razorpay; 2FA; Blinxot data integration; subscription/billing logic; tasks UI for company-wide workflow described in master prompt.
- Needs verification: Blinxot (no source supplied), deployment, e2e.

## Findings
1. Fixed: central-admin build error.
2. Risk: any user with `approvals.manage` can decide their own approval request (no separation of duties). Founder-final-authority rule suggests restricting decisions to the founder.
3. Risk: migration 008 is untested against real Postgres (only PGlite). Test on disposable DB before production.
4. Gap: `leads` is a single flat table with no tenant/workspace column; Lead Manager needs additive migrations (workspaces, api credentials, custom fields, activity).
5. Website is an SPA-style static set returning 200 for unknown URLs.
6. Documentation conflict: ACCEPTANCE.md says Group extension unverified; this audit supersedes that for build and API tests.

## Needed from owner
Blinxot source and database schema before Phase 6; decision on email provider, storage, Razorpay.

## Update after Phase 2/4 work
- Central-admin build fixed; all 4 apps build.
- Added: migration 009, Lead Manager staff API and public intake, founder-only approval decisions.
- API tests: 19 files, 181 passing + 5 real-Postgres-only skipped (186 on real PostgreSQL) (includes client portal Lead Manager API, webhooks, email queue and reminders) (PGlite). e2e, real Postgres and browser checks still not run.
- Lead to client conversion upgraded (duplicate detection, link existing client, optional first project); see LEAD_MANAGER_DESIGN.md.
- Real PostgreSQL 16 verification done: migrations, upgrade path, full suite (177/177), browser (75/75), backup/restore. Found and fixed a duplicate-lead race. See REAL_POSTGRES_VERIFICATION.md. Managed databases (Neon), other PostgreSQL versions and load are still unverified.
- Lead Manager reports and approved CSV exports added (migration 011); see LEAD_MANAGER_DESIGN.md. Browser checks 105/105 on real PostgreSQL.
- Final QA and readiness: see FINAL_QA_REPORT.md, PRODUCTION_READINESS.md and KNOWN_ISSUES.md (2026-11-29).
