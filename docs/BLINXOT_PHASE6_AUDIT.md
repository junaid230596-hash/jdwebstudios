# Blinxot audit (JD Group Phase 6, step 1)

Source: `blinxot-subscription-plans.zip` (the second upload is byte-for-byte identical to the first: same checksum, 296 files).
Nothing in Blinxot was changed. Everything below was run on a copy against a throwaway local PostgreSQL 16. No production or staging data was seen or touched.

## 1. What it is
Express 5 + TypeScript API (`server/`, 30+ modules), React 19 + Vite PWA (`client/`), 15 SQL migrations (70 tables), vitest suites against real PostgreSQL, deploy scripts (backup, restore, nginx, systemd, Vercel/Render/Supabase guides). Stack matches your preferred stack.

## 2. What I ran (executed, not assumed)
| Check | Result |
|---|---|
| Server install, type check, production build | clean |
| Server tests on real PostgreSQL | 42 files, **460 of 460 passed** (124 s) |
| Client build | clean (76 modules) |
| Client tests against the real API and database | 17 files, **164 of 164 passed** (in two batches) |
| `npm audit --omit=dev` (server and client) | 0 vulnerabilities |
| Compiled API started in production mode on a restored copy | `/api/health` ok |
| `backup.sh` then `restore.sh` into an empty database (db + uploaded files) | restored; all **70 tables** have identical row counts (3 users, 3 businesses in the test data, so this proves the procedure, not performance at scale) |
Not run: real browsers/devices, real email, Vercel/Render/Supabase, Lighthouse, load, any production data.

## 3. Feature status (against the master prompt's Blinxot list)
| Area | Status | Evidence |
|---|---|---|
| Business, individual and supplier registration and login | Working | auth tests, cookie sessions, lockout, refresh rotation |
| Business profiles, employees, attendance, salary | Working | per-module tests |
| Billing and GST invoices, credit notes | Working | billing, GST, invoice tests |
| Blinxot Leads (CRM) and website lead capture (API key, allowed websites, embed script) | Working | leads-capture tests |
| Subscription plans: Free, Starter, Growth (key `pro`), Business, Enterprise | Working | plans tests |
| **One subscription per owner, shared by all their businesses** (migration 015) | Working in tests; **needs a reviewed run on real data before production** | owner-subscription and hardening tests; reconciliation guard |
| Subscription activation | Manual by an admin after verifying payment (by your decision); payment references unique ignoring case and spacing | tests |
| Admin console (users, businesses, subscriptions, payments, audit, moderation) | Working | admin tests, 255-route attack sweep |
| Public website, SEO, PWA | Working in tests; manual device checks outstanding | QA report |
| Online payments / payment gateway | Not built (by your decision) | |
| Two-factor sign-in, virus scanning, e-invoicing, GST returns | Missing (documented limitations) | LAUNCH_AUDIT |
| **Machine-readable feed for JD HQ** | **Missing** (see 5) | no such endpoint |

## 4. Findings
1. **Documentation is out of date, not the code.** `LAUNCH_AUDIT.md` says 272 server and 131 client tests; the real numbers now are 460 and 164. Update the figures when you next edit the docs.
2. **Subscription consolidation (migration 015) is the one step that can affect paying customers.** The documented rule is "highest plan wins", with a guard that refuses to consolidate conflicting owners until the rule is recorded, a read-only report to list affected owners, and a rollback script. Before it touches production: run the report on a copy of production, review every conflicting owner, back up, then apply to staging first.
3. **Blinxot Leads and the new JD Lead Manager overlap in purpose** (both take enquiries from client websites by API key, allowed websites and embed code). They share no code, data, users or keys, as the master prompt requires. **Decision for you:** which one is offered to which customers. My suggestion: Blinxot Leads for Blinxot customers; JD Lead Manager for JD Web Studios' agency clients; do not connect one client's website to both.
4. Backups were rehearsed here only on tiny data. Rehearse a restore of a real staging dump on a spare machine before launch (the launch audit lists this as still manual).
5. Render's free plan sleeps the API, which affects crawler pages and any scheduled job. Avoid designs that need Blinxot to run a timer (this shapes the HQ link below).

## 5. HQ reporting: what exists and what to add
Exists: Blinxot admin "overview" (counts of users and businesses by status, orders, products, owners per plan) for signed-in platform admins only.
Already built on the JD side: a restricted inbound endpoint `POST /api/integrations/metrics` (key `jdw_...`, aggregate numbers only: total accounts, active accounts, paid accounts, monthly recurring revenue). It labels numbers as reported by the product, not verified company revenue.
**Proposed (needs your approval, additive, no database change, no change to existing Blinxot behaviour):** a small script `npm run hq:report` in the Blinxot server that computes those four numbers and sends them to JD HQ, run on demand or by a free scheduler (for example a GitHub Actions or Render cron job), so Blinxot needs no timer of its own.
- Registered accounts: users who are not platform admins.
- Active accounts: users with status active (I will check whether a last-sign-in date exists before choosing a 30-day rule).
- Paid accounts: owners on a paid plan whose period has not ended.
- Monthly recurring revenue: sum of the list prices of those paid plans (a reported figure; Enterprise is custom and excluded unless you set an amount).
- Only these counts leave Blinxot: no names, emails, businesses or payments. Revenue actually received stays in Blinxot's own verified payment records.
Rules I will follow: full backup of the code before any change, build and run all 460 + 164 tests after, no deployment, no production database.

## 6. Questions for you
1. Approve the `hq:report` script described in section 5?
2. Which lead tool for which customers (finding 3)?
3. Can you provide a **copy** of production (or staging) data, or the output of `database/ops/owner-subscription-reconciliation-report.sql`, so I can review the real owner conflicts before migration 015 is applied?

---
## Update: HQ report implemented (approved)
Your uploaded `owner-subscription-reconciliation-report.sql` is identical to the script already in the project (it is the report query, not its output), so the real owner conflicts are still unreviewed. See "Still needed" below.

**Backup first:** `blinxot-original-before-hq-report.tgz` is the untouched code (SHA-256 `b82a6742e482da22d68c7d52abd332f481fcaa20c28f45ce8c72f6e860301a7c`).

**Changed in Blinxot (additive; no database change, no existing file's behaviour changed):** 6 files, shown in full in `blinxot-hq-report.patch` (it applies cleanly to a pristine copy and reproduces the result exactly):
- new `server/src/lib/hq-report.ts` (the four numbers, address and key checks, sending)
- new `server/src/hq-report.ts` (the command `npm run hq:report`, with `--dry-run`)
- new `tests/hq-report.test.ts` (10 tests), new `docs/HQ-REPORTING.md`
- `server/package.json` (two scripts), `server/.env.example` (three commented lines)

**Verified (executed):**
| Check | Result |
|---|---|
| Blinxot server suite on real PostgreSQL after the change | 43 files, **470 of 470 passed** (460 before + 10 new) |
| Type check and production build | clean; `dist/hq-report.js` produced |
| Numbers computed correctly: admins excluded, 30-day window, free/lapsed/cancelled/past-due/suspended not paid, open-ended period counts, Enterprise counts but adds no revenue, empty platform gives zeros | tested |
| Only five fields sent, key only in the Authorization header, https required, key never printed | tested |
| Command works with only `DATABASE_URL` set (no API secrets) | run |
| **Live check: the real Blinxot command sent to the real JD HQ API** | **10 of 10 passed**: report accepted, HQ stored exactly the numbers Blinxot computed, same-day resend updates instead of duplicating, wrong key refused with a clear message, replaced key stops working, HQ labels the numbers as product-reported (`tests/e2e/hq-contract.mts` in the JD project) |
Blinxot client suite not re-run: no client file changed (it passed 164 of 164 before).

**To switch it on:** follow `docs/HQ-REPORTING.md`: create the reporting key in JD HQ (Products, Blinxot), put `DATABASE_URL`, `HQ_REPORT_URL`, `HQ_REPORT_KEY` where the command runs, try `npm run hq:report -- --dry-run`, then schedule it once a day. Nothing runs by itself and nothing was deployed.

**Still needed from you**
1. Run `database/ops/owner-subscription-reconciliation-report.sql` against a **copy** of production (read-only) and send me the result, or tell me there are no owners with more than one business. Until then migration 015 must not be applied to production.
2. The decision on which lead tool goes to which customers (finding 3).
