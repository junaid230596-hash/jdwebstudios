# Setting up staging (a safe rehearsal copy of the whole system)

Do this once. Then every release goes to staging first, you test it, and only then to production. Staging uses **its own database, its own secrets and test data only**. Never copy real customer data into it.
Menu names on Neon, Railway and Cloudflare change from time to time; the ideas below stay the same. The cost of staging on free or small plans depends on each provider's current limits, so check them before you start.

## 0. Three rules that make staging work
1. **Use addresses under your own domain, side by side with production.** The sign-in cookie is `SameSite=Strict` and belongs to the API's address. The apps and the API must therefore share one registered domain (for example everything under `jdwebstudios.com`). If you put staging on `*.pages.dev` and `*.up.railway.app`, the apps and API are on different sites and **sign-in will not stick**. Use:
| What | Staging address |
|---|---|
| Website | `staging.jdwebstudios.com` |
| JD Central (admin) | `staging-admin.jdwebstudios.com` |
| Client portal | `staging-portal.jdwebstudios.com` |
| API | `staging-api.jdwebstudios.com` |
2. **Staging must not touch production.** Separate database, separate `LM_ENCRYPTION_KEY`, separate keys, separate founder password. A Neon "branch" of your production database would carry your real customers' data with it (branches are copy-on-write copies), so for staging create a **separate Neon project** with an empty database instead.
3. **Staging must not be indexed or counted.** The website build supports `STAGING=1`, which adds a "do not index" header; JD Central and the portal always send it. Analytics (Google Analytics) now loads only on `jdwebstudios.com` and `www.jdwebstudios.com`, so testing on staging never adds visits to your real numbers.

## 1. Database (Neon)
1. Create a new Neon project, for example `jdws-staging`, with one empty database.
2. Copy its connection string (it ends with `sslmode=require`).

## 2. API (Railway)
1. In your Railway project, create an environment named `staging` (duplicating `production` copies the services and variables; secret variables are not copied, so enter them again). In the staging environment, set the service to deploy from a git branch named `staging`.
2. Set these variables **for staging only** (everything else as in `DEPLOYMENT.md`, Step 2):
| Variable | Staging value |
|---|---|
| `DATABASE_URL` | the staging Neon connection string |
| `DATABASE_SSL` | `true` |
| `CORS_ORIGINS` | `https://staging-admin.jdwebstudios.com,https://staging-portal.jdwebstudios.com` |
| `PUBLIC_ORIGINS` | `https://staging.jdwebstudios.com` |
| `ADMIN_URL` / `PORTAL_URL` | the two staging addresses above |
| `API_PUBLIC_URL` | `https://staging-api.jdwebstudios.com` |
| `LM_ENCRYPTION_KEY` | a **new** value (`openssl rand -hex 32`), different from production |
| `TRUST_PROXY` | as in `DEPLOYMENT.md` (check it the same way) |
3. Add the custom domain `staging-api.jdwebstudios.com` to the staging service and create the DNS record Railway shows (in Cloudflare DNS).
4. Prepare the database, once, using the staging variables (Railway shell or one-off command): `npm run migrate:prod` then `npm run provision:founder:prod` (use a staging-only password).

## 3. The three front ends (Cloudflare Pages)
Create **three more Pages projects** from the same repository, named for example `jdws-staging-website`, `jdws-staging-admin`, `jdws-staging-portal`. For each, set the production branch to `staging` and add the custom domain from the table in section 0. Settings (same as `DEPLOYMENT.md` Step 3, with the staging address):
| Project | Build command | Output directory |
|---|---|---|
| staging website | `npm ci && STAGING=1 API_ORIGIN=$VITE_API_URL node infrastructure/deployment/generate-static-config.mjs && npm run build -w @jdws/company-website` | `apps/company-website/dist` |
| staging admin | `npm ci && API_ORIGIN=$VITE_API_URL node infrastructure/deployment/generate-static-config.mjs && npm run build -w @jdws/central-admin` | `apps/central-admin/dist` |
| staging portal | `npm ci && API_ORIGIN=$VITE_API_URL node infrastructure/deployment/generate-static-config.mjs && npm run build -w @jdws/client-portal` | `apps/client-portal/dist` |
Variables for all three: `VITE_API_URL=https://staging-api.jdwebstudios.com`, `NODE_VERSION=22`.
The generator step writes the security headers with the staging API address (otherwise the contact form is blocked) and, for the website, the "do not index" header.
Optional extra lock: put Cloudflare Access in front of the three staging addresses so only you can open them.

## 4. Releasing to staging
Push the code to the `staging` branch. Railway and the three Pages projects build from it. Run migrations if the release has new ones (`npm run migrate:prod` against the staging database).

## 5. What to test on staging
1. `WEB_URL=https://staging.jdwebstudios.com ADMIN_URL=https://staging-admin.jdwebstudios.com PORTAL_URL=https://staging-portal.jdwebstudios.com API_URL=https://staging-api.jdwebstudios.com infrastructure/deployment/verify-live.sh`
2. Website: open on a real phone; Accept and Decline on the cookie banner (Decline loads nothing; on staging even Accept loads nothing, by design); send a test message through the contact form and find the lead in JD Central.
3. JD Central and portal: sign in, stay signed in after a page reload (this proves rule 1 above), run the checks in `LEAD_MANAGER_LOCAL_TESTING.md` items 1 to 12, using the staging API address and test emails only.
4. Webhook: add a webhook pointing at a free test address from webhook.site; confirm delivery and the signature header.
5. Speed: run PageSpeed Insights or Lighthouse on `staging.jdwebstudios.com` and fix anything serious before production.
6. Backup and recovery: run `backup.sh` against the staging database, restore it into a new empty database with `restore.sh`, run `integrity-check.sh` on both.
7. Blinxot (if releasing its HQ report): create a reporting key in **staging** JD HQ, run `npm run hq:report -- --dry-run` and then a real send to the staging HQ address, never to production, until you are ready.

## 6. When staging passes
Follow the go-live checklist in `PRODUCTION_READINESS.md` and the Release 2 steps in `DEPLOYMENT.md`. Keep staging after launch for the next release.

## 7. Cleaning up
To remove staging: delete the Railway `staging` environment, the three Pages projects, the staging DNS records and the Neon staging project. Revoke any staging keys you shared.

## Appendix: the git branches (Windows or Mac; the commands are the same)
Staging and production deploy from two branches of one GitHub repository: `staging` and `main`.
1. Once: create a **private** repository on GitHub (an empty one, no README). In the project folder:
   `git init` (skip if the folder is already a repository), `git add .`, `git commit -m "Release 2"`, `git branch -M main`, `git remote add origin https://github.com/YOUR-NAME/YOUR-REPO.git`, `git push -u origin main`.
   Check first that no `.env` file is listed by `git status` (the project's `.gitignore` excludes them; keys must never be committed).
2. Once: create the staging branch: `git checkout -b staging` then `git push -u origin staging`.
3. Every release: make your changes on a new branch (`git checkout -b my-change`), then merge into staging: `git checkout staging`, `git merge my-change`, `git push`. Railway and the three staging Pages projects build from `staging`.
4. When staging passes and you have approved: `git checkout main`, `git merge staging`, `git push`. Production builds from `main`.
5. To undo a bad release: redeploy the previous deployment in Railway or Pages (see `DEPLOYMENT.md`); to undo in git, `git revert` the merge instead of rewriting history.
