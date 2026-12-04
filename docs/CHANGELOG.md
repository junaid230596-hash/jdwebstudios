# Changelog

## HQ modules: AI provider settings and company-wide Tasks (migration 017)
- **AI providers** (`/ai-providers`, founder only): OpenAI, Anthropic and one custom provider, each with an on/off switch, default model and a recorded monthly limit. API keys are encrypted (AES-256-GCM) and can only be set or removed; the API never returns a key, only the last four characters. A provider cannot be switched on without a key, and removing the key switches it off. The rule that AI assistants need human approval for sensitive actions is shown and cannot be turned off. Nothing calls any provider yet, so keys are untested and limits are not enforced; System Settings reports this honestly.
- **Tasks** (`/tasks`): every task in every active project with company totals (open, overdue, due in 7 days, unassigned, done), filters (status, priority, person, overdue, search), a workload list per person, and quick status and assignee changes for people who can edit projects. Tasks are still created inside projects.
- Tests: new `aiproviders` (6) and `tasksview` (4) suites.

## HQ modules: Recruitment and Attendance (migration 016)
- **Recruitment** (`/recruitment`, founder only): openings (department, position, headcount), candidates with a required "agreed that we keep their details" tick, duplicate-email protection, stages with history, and a **Hire** step that is only possible from the Offer stage. Hiring creates a *planned* workforce profile and an onboarding checklist; it never creates a login, role or access. Candidate details can be erased (not for hired people); the activity log records ids only, never names or emails.
- **Attendance** (`/attendance`): staff with an active, linked workforce profile check in and out for themselves (once per day, Indian time, optional "working remotely") and see only their own days. The founder sees a monthly summary of everyone and can record or correct any day, including for people without a login. No payroll, leave balances or location tracking.
- Tests: new `recruitment` (7) and `attendance` (6) suites; a bug caught by them (saving a day without clock times) was fixed before release.

## HQ modules: System Settings, Documents, Marketing (migrations 013 to 015)
- **System Settings** (`/settings`, founder only to change): company name and contact details, default currency, payment terms and invoice note, plus a read-only "what is connected" panel (email and AI show as not connected). Only a fixed list of non-secret keys can be saved; secrets stay in server environment variables. Saving writes the changed key names (not values) to the activity log. Staff can read the settings; the settings are stored and shown, but existing invoices do not yet use them automatically.
- **Documents** (`/documents`): categories, "all staff" or "restricted" access, optional client link, search, upload, version history and download. Files live in PostgreSQL; 9 file types, 5 MB per file, 250 MB total; content is checked against the file type, downloads are attachments with `nosniff`, and every download is logged. Documents are archived, never deleted.
- **Marketing** (`/marketing`): campaigns (channel, dates, budget, business unit, optional tracking source), lead counts taken from real leads whose source equals the tracking source, spend taken from real expenses the founder links to a campaign, lead sources by period, a planning-only content calendar and hand-entered search positions. Nothing connects to an ad platform, social network or search engine.
- Mobile menu ("More") now also lists Governance, Marketing, Documents and Settings.
- Tests: new `settings`, `documents` and `marketing` suites; the route-permission matrix now lists the one deliberately staff-readable settings route.

## Company website merged
- `apps/company-website` now holds the original static JD Web Studios site (design, copy, demo pages, blog, SEO files) instead of the placeholder React site. It builds as a plain multi-page Vite site (`npm run build -w @jdws/company-website`).
- The contact form now sends to the project's own lead API (`POST /api/leads`, source `website-contact`) instead of EmailJS, so enquiries land in JD Central. A consent checkbox was added because the API requires it. Business, budget and timeline are added to the enquiry message.
- New `products.html` shows the live product directory from `/api/public/products`; "Products" added to the navigation and sitemap.
- Inline scripts and inline click handlers were moved into files so the strict Content-Security-Policy keeps working. Google Analytics (after cookie consent) is allowed in the website's policy only.
- Deploy config updated for a multi-page site (own 404 page, no single-page rewrite, separate caching for hashed and static assets). E2E journey updated to the new contact form.

## JD Group operating model (initial implementation)
- Added additive migration `008_group_management.sql` for the JD Web Studios parent workspace, Agency and Blinxot business units, scoped departments, 43 planned positions, workforce profiles, AI assignment records, reporting relationships, strategic goals, approval requests and department reports.
- Added a permission-checked group overview API and workforce profile registry API. AI profiles are created as `planned`; the registry does not launch autonomous agents or grant system access.
- Added the JD Group page to JD Central with division, department, position and workforce overview plus a planned AI-profile registration form.
- Added `docs/GROUP_OPERATING_SYSTEM.md` covering organization, authority, department responsibilities, AI role definitions, action restrictions and reporting cadence.
- Updated the public website to describe JD Web Studios as a digital agency and product studio and to feature Blinxot under its current product name and dedicated subdomain.
- This initial implementation has not been built or run against PostgreSQL yet; dependency installation was unavailable in this environment. Apply migration 008 only after local validation and a verified database backup.

## JD Group V2 — governance and workforce operations

- Added AI assignment register with explicit allowed/restricted action lists and planned/active/paused/retired lifecycle. Assignment activation records founder approval metadata; it does not launch or connect an autonomous agent.
- Added strategic-goal listing, creation and status/progress updates.
- Added approval request register and decision workflow for spending, external communications, publication, production deployment, data access, contracts and strategy. Recording approval does not execute the underlying action.
- Added the Governance page to Central Admin.
- Kept the existing public website, client portal, CRM, finance and Blinxot product integration in the same workspace.
- Runtime build and database integration tests remain pending because package dependencies were not available in the offline environment.
