# JD Web Studios

One platform for the whole company: the public website, **JD Central** (the internal admin), the **client portal**, a product directory, and the API behind them.

**Status:** all nine milestones built; software verified locally (233 automated tests (also run on real PostgreSQL 16), a 16-step browser journey and a 9-step phone-width check of the newer HQ screens, an access-control review of every route, backup and restore). **Not deployed yet.** It needs your domain, Neon, hosting and a few decisions. Read `docs/ACCEPTANCE.md` for exactly what is done, what was tested, and what is deferred.

## Quick start (on your computer)
Needs Node.js 20+ and a PostgreSQL database. Create an empty database first (for example named `jdws`).

    npm install
    copy .env.example .env            (Windows)      or      cp .env.example .env      (Mac, Linux)

Open the new `.env` file in any text editor and set `DATABASE_URL`, for example `postgres://postgres:YOURPASSWORD@localhost:5432/jdws`. The API reads this file by itself. Then:

    npm run db:migrate                # create the tables
    npm run provision:founder         # create the first admin (asks for your email and a password, once)

Start each of these in its own terminal window:

    npm run dev:api                   # API        http://localhost:4000/api/health
    npm run dev:web                   # website    http://localhost:5173
    npm run dev:admin                 # JD Central http://localhost:5174
    npm run dev:portal                # portal     http://localhost:5175

Other commands: `npm test`, `npm run build`, `npm run reset-password`.

**On Windows:** the commands above work in Command Prompt or PowerShell. The `.sh` scripts (`tests/e2e/run-e2e.sh`, the backup scripts, `verify-live.sh`) need Git Bash or WSL, and the backup scripts also need the PostgreSQL command-line tools on your PATH. A short folder path with no spaces (for example `C:\jdws`) avoids odd errors.

## What is in it
| Folder | What |
|---|---|
| `apps/company-website` | public website: the original JD Web Studios static site (about 40 pages: services, demos, blog, pricing, founder) built with Vite; the enquiry form posts to the API, and `products.html` lists the product directory |
| `apps/central-admin` | JD Central: leads, pipeline, clients, projects, proposals, invoices, payments, expenses, recurring services, departments, products, support, reports, team and activity log |
| `apps/client-portal` | clients see their own projects, invoices, proposals, plans, documents and support requests |
| `apps/api` | Express and TypeScript API |
| `packages/shared-types` | small shared definitions |
| `database/migrations` | numbered SQL files (001 to 011) |
| `infrastructure` | deployment config and checks, backup scripts, Cloudflare tunnel template |
| `tests/e2e` | browser journey |
| `docs` | all guides |

## Documents
`docs/GROUP_OPERATING_SYSTEM.md` (JD Group organization, authority, AI workforce and reporting) · `docs/ACCEPTANCE.md` (status and limits) · `ARCHITECTURE.md` · `DATABASE.md` · `API_DOCUMENTATION.md` · `SECURITY.md` · `DEPLOYMENT.md` · `COST_ESTIMATE.md` · `TESTING.md` · `OPERATIONS.md` (running it day to day) · `NEXT_STEPS.md` · `CHANGELOG.md`

## Deploying
Read `docs/DEPLOYMENT.md` and `docs/COST_ESTIMATE.md` first.

    npm run build -w @jdws/api && npm run migrate:prod        # apply database changes
    node infrastructure/deployment/predeploy-check.mjs        # safety checks before a release
    infrastructure/backup/backup.sh                            # verified database backup
    infrastructure/deployment/verify-live.sh                   # outside-in checks of a live deployment

## Progress checklist
- [x] M1 Architecture and setup
- [x] M2 Company website
- [x] M3 Authentication and database
- [x] M4 JD Central CRM
- [x] M5 Projects and finance
- [x] M6 Departments and products
- [x] M7 Client portal
- [x] M8 Deployment: prepared and verified locally; **going live needs your accounts**
- [x] M9 Final verification (locally)


## JD Group V2 additions

Central Admin now includes a Governance page for strategic goals and approval records, plus AI assignment management under JD Group. These are controlled administrative records; they do not launch agents or automatically perform approved actions. Apply the existing additive migration `008_group_management.sql` through the normal migration process before using these features. Do not apply migrations directly to production without a verified database backup and staging validation.

Build and integration status: not yet verified in this environment because npm dependencies could not be installed from the local cache. Run `npm ci`, `npm run build`, and `npm test` in a connected development environment before deployment.
