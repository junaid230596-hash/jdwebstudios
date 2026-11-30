# Deployment guide

Status: **nothing is deployed yet.** Everything below was prepared and checked locally (see "What has been verified"). The steps that need your accounts (domain, Cloudflare, Neon, Railway) have not been run, and I have not seen any of those services work with this project. Do them in order and use `verify-live.sh` at the end.

## The shape of it

| Hostname | What it is | Where it runs (recommended) | Status in the code |
|---|---|---|---|
| `jdwebstudios.com` | public website (includes /products) | Cloudflare Pages | built |
| `www.jdwebstudios.com` | redirect to the line above | Cloudflare redirect rule | n/a |
| `admin.jdwebstudios.com` | JD Central | Cloudflare Pages (second project) | built |
| `portal.jdwebstudios.com` | client portal | Cloudflare Pages (third project) | built |
| `api.jdwebstudios.com` | the API all three call | Railway (or your home server, option B) | built |
| `products.`, `web.`, `ai.`, `marketing.` | optional subdomains from your plan | not created | the content lives on the main site (`/products`, `/services/...`). Do not add subdomains just for SEO. To add `products.` later, make a Cloudflare redirect to `https://jdwebstudios.com/products`. |

One API, one database, three static front ends. No separate server per hostname.

**Where to host the front ends, and one rule you must know.** Vercel's free Hobby plan is for non-commercial personal use only (Vercel's own fair-use page); a business site needs Vercel Pro (about $20 a month per seat). Cloudflare Pages' free plan has unlimited static bandwidth and allows commercial use according to the summaries I found. Confirm against Cloudflare's current terms when you sign up. This guide uses Cloudflare Pages. A `vercel.json` is also generated for each app if you choose Vercel Pro. See COST_ESTIMATE.md.

## Step 0: accounts and decisions
1. A domain you control (registrar of your choice). In Cloudflare, add the domain and change the nameservers at your registrar to the two Cloudflare gives you. Everything below is then done in Cloudflare's DNS.
2. A Neon project (the database). Copy its connection string; keep it secret.
3. A Railway project for the API (or a home server, option B).
4. A GitHub repository for this code (private is fine). Never commit `.env` files.

## Step 1: database (Neon)
```bash
# on your computer, once, with DATABASE_URL pointing at Neon (do not paste it into chat or git):
export DATABASE_URL='postgresql://...'
npm ci
npm run build -w @jdws/api
npm run migrate:prod            # applies database/migrations in order; safe to run again
npm run provision:founder:prod  # asks for your email and a strong password, once
```
Neon free plan: 0.5 GB, 100 compute-hours a month per project, and compute stops when the allowance is used up. A live business should be on the paid Launch plan (pay as you go). Free keeps only a 6-hour restore window, so make your own backups (Step 6). See COST_ESTIMATE.md.

## Step 2: the API (Railway)
Environment variables (enter in Railway; list in `.env.production.example`):

| Variable | Value |
|---|---|
| `NODE_ENV` | `production` |
| `DATABASE_URL` | Neon string |
| `DATABASE_SSL` | `auto` (encrypted in production) |
| `CORS_ORIGINS` | `https://admin.jdwebstudios.com,https://portal.jdwebstudios.com` |
| `PUBLIC_ORIGINS` | `https://jdwebstudios.com,https://www.jdwebstudios.com` |
| `ADMIN_URL` / `PORTAL_URL` | the two https addresses |
| `TRUST_PROXY` | start with `2` behind Cloudflare plus Railway, `1` otherwise, then check (below) |
| `SESSION_HOURS` | `8` |

Railway provides `PORT` itself. Deploy from GitHub; Railway builds the included `Dockerfile` (or set the start command to `npm run start:api` after `npm run build -w @jdws/api`). The API **refuses to start** if origins are not https, contain localhost, or `TRUST_PROXY` is 0, and the log says why.

Custom domain: in Railway add `api.jdwebstudios.com`; Railway shows a CNAME target. In Cloudflare DNS add `CNAME api -> <that target>`. HTTPS certificates are issued by Railway/Cloudflare; confirm the padlock before continuing.

**Check TRUST_PROXY.** The API uses the visitor's address for rate limits. Open `https://api.jdwebstudios.com/api/health` from your phone on mobile data, then read the API log line: its `ip` must be your phone's public address, not a Cloudflare or Railway address. If it is not, raise `TRUST_PROXY` by one and repeat. Too low means all visitors share one rate limit; too high means a visitor could fake their address.

## Step 3: the three front ends (Cloudflare Pages)
Create three Pages projects from the same GitHub repository:

| Project | Build command | Output directory | Custom domain |
|---|---|---|---|
| website | `npm ci && npm run build -w @jdws/company-website` | `apps/company-website/dist` | `jdwebstudios.com` |
| admin | `npm ci && npm run build -w @jdws/central-admin` | `apps/central-admin/dist` | `admin.jdwebstudios.com` |
| portal | `npm ci && npm run build -w @jdws/client-portal` | `apps/client-portal/dist` | `portal.jdwebstudios.com` |

Environment variables for all three: `VITE_API_URL=https://api.jdwebstudios.com` and `NODE_VERSION=22`. They are built into public files, so never put a secret in them.

The security headers and the single-page-app routing come from `apps/*/public/_headers` and `_redirects`, generated by `node infrastructure/deployment/generate-static-config.mjs`. If your API address is not `https://api.jdwebstudios.com`, run it with `API_ORIGIN=https://your-api-address` and commit the result. Pages will add DNS records for the custom domains for you.

`www`: in Cloudflare, Rules, Redirect Rules: if hostname equals `www.jdwebstudios.com`, redirect to `https://jdwebstudios.com` + the same path (301). Add a proxied DNS record for `www` (any placeholder IP such as `192.0.2.1`, orange cloud on) so the rule can run.

## Step 4: DNS summary
| Name | Type | Target | Proxy |
|---|---|---|---|
| `@` | CNAME (flattened) | added by Pages | on |
| `www` | A | `192.0.2.1` (placeholder, only the redirect rule uses it) | on |
| `admin` | CNAME | added by Pages | on |
| `portal` | CNAME | added by Pages | on |
| `api` | CNAME | Railway's target | off at first (grey cloud) so you can see Railway's certificate working; turn it on later only if you want Cloudflare's protection, and re-check `TRUST_PROXY` after changing it |

## Step 5: verify
```bash
WEB_URL=https://jdwebstudios.com ADMIN_URL=https://admin.jdwebstudios.com PORTAL_URL=https://portal.jdwebstudios.com \
API_URL=https://api.jdwebstudios.com WWW_URL=https://www.jdwebstudios.com \
infrastructure/deployment/verify-live.sh
```
It checks HTTPS, security headers, the database link, the www redirect, CORS (the admin and portal may sign in; the public website may not), and that private data is refused when not signed in. Then do one manual pass: sign in to JD Central, send a test enquiry from the website and see it as a lead, invite a test contact and open the link on your phone.

Search Console: add `https://jdwebstudios.com` as a property (DNS TXT verification in Cloudflare) and submit `https://jdwebstudios.com/sitemap.xml`.

## Step 6: backups, monitoring
- Backups: `infrastructure/backup/backup.sh` (needs the PostgreSQL client tools) makes a verified compressed dump with a checksum and keeps the newest 14. Copy the file somewhere other than the database provider (Cloudflare R2 has a free 10 GB allowance; see the template `.github/workflows/backup.yml`, untested). Test a restore every month: `ADMIN_URL=... DATABASE_URL=... infrastructure/backup/verify-restore.sh` restores into a temporary database and compares every table. Restoring for real: create an empty database, then `TARGET_DATABASE_URL=... infrastructure/backup/restore.sh <file>`; it refuses non-empty databases unless `CONFIRM_OVERWRITE=yes`.
- Monitoring: add an uptime check on `https://jdwebstudios.com/`, `https://admin.jdwebstudios.com/` and `https://api.jdwebstudios.com/api/health/db`, with email alerts. Free monitoring plans have changed their commercial-use terms recently and sources disagree, so read the current terms of whichever you pick (see COST_ESTIMATE.md).
- Logs: the API writes one JSON line per request (time, method, path, status, milliseconds, visitor address; never query strings, bodies or cookies). Railway keeps them for a limited time. Mention the logging in your privacy policy.

## Deploying changes and rolling back
1. Work on a branch; GitHub CI (`.github/workflows/ci.yml`) runs the tests, the build, the pre-deploy checks and a vulnerability check.
2. Before a release that changes the database: take a backup (`backup.sh`), then run `npm run migrate:prod`, then deploy the API.
3. Tag the release: `git tag v0.8.0 && git push --tags`.
4. **Front ends:** Cloudflare Pages keeps earlier deployments; open the project, Deployments, choose the previous good one and roll back.
5. **API:** in Railway open Deployments and redeploy the previous one.
6. **Database:** migrations only go forward. Write them so the previous version of the API still works with the new database (add columns and tables first, remove old ones in a later release). If a migration itself is wrong, restore the pre-release backup into a new database and point `DATABASE_URL` at it (you lose changes made since the backup), or write a new corrective migration.
7. Run `verify-live.sh` after every deploy and rollback.

## Option B: your home server instead of Railway
Possible with `docker-compose.yml` (API plus a Cloudflare Tunnel, optional local database) and `infrastructure/cloudflare/tunnel-config.example.yml`. **I could not test this: Docker is not available where I built the project.** I did test the same install and start steps outside Docker (production-only install, compiled app, migrations, health check, clean shutdown).
Steps: create a tunnel in Cloudflare Zero Trust, copy its token into `CLOUDFLARE_TUNNEL_TOKEN`, add a public hostname `api.jdwebstudios.com -> http://api:4000`, copy `.env.production.example` to `.env.production` and fill it in, then `docker compose up -d --build`. `TRUST_PROXY=1`. Nothing needs to be opened on your router.
Honest risks of production at home: power or internet cuts take the portal and the lead form down; a home connection has no uptime promise; the machine needs security updates, disk monitoring and its own backups; if the database is on the same machine, one failure loses both the service and the data (keep Neon, or copy backups off the machine). A cheap cloud service is usually safer for paying clients. If you still choose it, use a UPS, enable automatic security updates, and keep the database in Neon.

## What has been verified (and what has not)
Verified here, against real PostgreSQL 16 and real browsers: all migrations from empty; the compiled production API refusing unsafe settings, starting with safe ones, sending Secure cookies, logging without secrets, shutting down cleanly; the production-only install used by the container; cross-origin sign-in, forms and CSV download between three apps on different origins with the Content-Security-Policy applied (no violations); backup, checksum, restore, refusal to overwrite and refusal of a damaged file, and a full restore that matched every table; the pre-deploy checks; the 33 live checks against local servers.
Not verified: anything on your real domain, Cloudflare, Neon or Railway; Docker and the tunnel; the backup workflow; email (none configured); how the free plans behave under real traffic.
