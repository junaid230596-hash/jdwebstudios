# Changelog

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
