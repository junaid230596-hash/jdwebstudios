# Final QA report (Phase 8), 2026-11-29

Everything below was executed on the final code. Nothing was deployed and no production data was touched.

## 1. Results
| Area | Check | Result |
|---|---|---|
| JD API | tests on real PostgreSQL 16 (19 files) | **186 of 186 passed** |
| JD API | tests on the in-memory database | 181 passed, 5 skipped (need a real server) |
| JD apps | production build of API, JD Central, client portal, website | clean |
| Whole system | 16-step business journey in a real browser (enquiry, lead, conversion, proposal, project, invoice, payments, portal, support, reports, export, Products page, permissions, sign-out) + integrity check | 16 of 16, all integrity checks passed |
| Lead Manager | screens, keys, intake, embed form, client isolation, webhooks (screens), reports, approved exports, conversion at 375px and 1280px | 105 of 105 |
| Permissions and isolation | route matrix (155 routes: anonymous, no-permission staff, client accounts, founder), one client cannot see another's leads (API, database, browser), sales read-only in Lead Manager, only the founder approves | passed |
| Production mode | compiled API refuses unsafe settings, migrates, provisions founder, boots, Secure cookies, security headers, no `X-Powered-By`, webhooks refuse without `LM_ENCRYPTION_KEY`, intake works, no errors in the log | passed |
| Database | migrations 001 to 011 on empty database; second run applies nothing; upgrade of a database with data from 008 to 011 keeps all rows | passed |
| Backup and recovery | backup, restore into empty database, restore refused if not empty, damaged file refused, integrity check (extended with 4 Lead Manager rules) | passed |
| Public website | 37 pages x 2 sizes: accessibility scan (WCAG 2.1 A/AA + best practice), sideways scroll, script errors, strict security policy, links, structured data, contact form end to end | 0 violations, none, none, none, all valid, working |
| Security | `npm audit --omit=dev`; source scan for keys and passwords | 0 vulnerabilities; nothing found |
| Blinxot | server and client tests, build, audit, backup/restore, report to HQ | 470 of 470; 164 of 164; clean; 0 vulnerabilities; passed; 10 of 10 |

## 2. Problems found and fixed during Phases 2 to 8
1. Duplicate leads when the same person submits twice at the same instant (real PostgreSQL only): intake now takes a lock per person.
2. My first fix for it could freeze under load; reworked so logging happens after the transaction.
3. Impossible report dates (for example month 13) returned a server error; now a clear message.
4. Phone-number matching in lead conversion silently did nothing (a pattern lost inside a text string); caught by tests, fixed.
5. Backup integrity rule flagged leads linked to an existing client; rule updated, three Lead Manager rules added.
6. Five dark concept websites had light text on light backgrounds (already so in the original); fixed.
7. Website: colour contrast failed on every page; tap targets too small; dead resume and social links; page weight from repeated styles; fixed or hidden (see `PHASE7_WEBSITE_AUDIT.md`).
8. Production dependencies had 4 known advisories (body-parser, zod, react-router); updated, all tests re-run.
9. The original journey test pointed at a page address the test server cannot serve and checked the wrong text for Blinxot; corrected so it checks what it was meant to.
10. Group approvals could be decided by anyone with the approvals permission, including the requester; now founder only.
11. Test tooling: stale servers kept running between runs and database names could collide; scripts now clean up and use unique names.

## 3. Limits of this QA
Run on one machine with a local PostgreSQL 16 and headless Chromium. Not run: real phones and Safari, screen readers, real-network speed, real email (none connected), Neon, Railway, Cloudflare or any real domain, load or long-running behaviour, a restore of a real production-sized backup.
