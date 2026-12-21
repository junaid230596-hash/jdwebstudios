# Known issues and remaining work (2026-12-16)

Stages B to F added many features: see `docs/UPGRADE_STAGES_B_TO_F.md`. Items below marked *done* were completed there.
**Needs a decision or input from the founder**
1. *Done in code, needs your settings:* email through Resend or Gmail (see the upgrade guide). Before: none connected. Password reset links, Lead Manager notifications and reminders cannot be emailed. Free-tier transactional email services exist; choose one.
2. Resume PDF (`assets/Junaid-Sheikh-Resume.pdf`) and the real GitHub and LinkedIn addresses for the founder page: links are broken or hidden until supplied.
3. Legal pages (privacy policy, terms): lawyer review needed (Google Analytics not named, no complaints contact, no governing law or refund terms).
4. Founder page wording ("Open to Work", "aspiring developer") kept as requested; it conflicts with presenting an international agency.
5. Business email at your own domain (Gmail address in use).
6. Blinxot: review owner subscription conflicts on a production copy before applying migration 015; confirm the public status ("In Development" on the website).
7. Which lead tool for which customers (JD Lead Manager for agency clients, Blinxot Leads for Blinxot customers, never both on one site).

**Not built**
- *Done (stage B):* two-factor sign-in for the founder. Turn it on from the account menu.
- Per-user roles inside a client workspace; clients cannot assign leads to staff.
- Online payments in Blinxot (manual verification by decision; Razorpay later).
- WhatsApp automation, WordPress plugin, scheduled or emailed reports, PDF reports.
- Case studies and Solutions pages (no real client results to report; Solutions merged into Products).
- **HQ modules from the master prompt:** the modules previously listed here as not built (System Settings, Documents, Marketing, AI provider settings, recruitment and attendance, and the company-wide task view) now exist, but several are deliberately simple (see the limits below). Blinxot Management at HQ is limited to what Blinxot's reporting command sends. Present and working: Overview dashboard with business unit filter, Activity log, Leads and Pipeline, Clients, Projects with tasks and milestones, Proposals, Invoices, Expenses, Recurring services, Reports, Departments, Team and permissions, Products, Group (organization, workforce registry, goals), Governance approvals, Support, Lead Manager with reports and exports, client portal, **System Settings, Documents, Marketing, Recruitment, Attendance, AI providers and the company-wide Tasks view (new, migrations 013 to 017)**.

**Business unit reporting: how it works and its limits**
- A record belongs to the business unit of its department. Records with no department, or whose department is not linked to a unit, show as **Not assigned**; link departments on the Departments page (the three agency service departments are already linked to JD Web Studios).
- Blinxot's subscription income is recorded in Blinxot (its numbers reach HQ through the reporting command), not in JD Central invoices, so a Blinxot row here shows only what you record in JD Central under a Blinxot department.
- The dashboard shows the current month only; the Reports page has date ranges.

**New modules: limits**
- System Settings: the saved company name, contact details, currency, payment terms and invoice note are not yet read by invoices, proposals or emails; they are stored and shown only.
- Documents: files are stored in the database (5 MB each, 250 MB in total). No virus scanning, no folders (categories instead), no in-browser preview, no per-person sharing, no sharing with clients through the client portal, no approval step for downloading restricted files. Documents cannot be deleted from the app (archive only); a founder deletion needs a database step.
- Marketing: no import from ad platforms, social networks, Google Search Console or Analytics; everything is typed in. Lead counts only cover enquiries recorded in JD Central (Blinxot sign-ups are counted inside Blinxot). A lead is attributed only when its `source` equals the campaign's tracking source and it arrived inside the campaign dates. Revenue per campaign is not calculated. Spend is only what you link from existing expenses.
- Recruitment: no resume or file attachments (store them in Documents and mention the title in notes), no interview scheduling, no emails to candidates, no public careers page or application form, no salary or offer-amount records. Hiring does not set a joining date; the profile starts as "planned" and you set it active in Group, Workforce.
- Attendance: no payroll, leave balances, approvals for leave, shifts, geolocation or device checks. Self check-in trusts the signed-in person. Staff cannot correct their own days, only the founder can. A profile must be active, human and linked to a login to check in.
- AI providers: nothing in JD Central calls an AI provider yet. Keys are stored encrypted but never tested, the monthly limit is not enforced, and the AI workforce registry still only records planned roles. Losing `LM_ENCRYPTION_KEY` means every saved key must be entered again. There is no usage tracking, key rotation reminder or per-assistant permission screen.
- Tasks: AI assistants cannot be assigned tasks, and tasks have no evidence, reviewer or approval workflow, dependencies, comments, attachments, subtasks or recurrence (the master prompt lists these). Tasks without a project cannot exist. The company view shows at most 300 tasks at a time.
- None of the seven new screens has been clicked through in a real browser or on a real phone in this environment: the API is covered by automated tests, the screens are type-checked and build cleanly.

**Technical notes**
- `lm_leads.converted_client_id` unused (see DATABASE.md).
- Website security policy still allows small `style=""` attributes.
- Website font swap raises layout shift slightly on slow connections (measured 0.07, still "good").
- Desktop footer links stay compact; large tap targets apply to touch and narrow screens.
- `tests/e2e/*.sh` need bash (Git Bash or WSL on Windows).

**Not verified anywhere**
Real devices and Safari, screen readers, real-network speed and Core Web Vitals, Neon, Railway and Cloudflare behaviour, real email, load, Docker/home-server option, restore of a real production-sized backup, other PostgreSQL versions.
