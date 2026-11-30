# Cost estimate

Prices are in US dollars as the vendors publish them. I checked the vendor pages and recent comparisons on 21 October 2026. Prices and limits change, so confirm on the vendor's own page before you pay. I did not find a service-level guarantee (uptime promise) for any free plan: assume there is none. I have not verified domain prices, email-provider prices, or the Indian rupee amounts (they depend on the exchange rate and on GST/taxes your bank or the vendor adds).

## What you must pay for, and what you can avoid

| Service | What it does here | Free plan and its limits | What you pay beyond free | Alternatives | Moving away later |
|---|---|---|---|---|---|
| **Domain** (`jdwebstudios.com`) | your address | none | yearly renewal at the registrar's price (not checked) | any registrar | change nameservers; no code changes |
| **Cloudflare** (DNS, certificates, Pages hosting for the 3 front ends, Tunnel for option B) | routing and static hosting | Pages: unlimited static bandwidth, 500 builds a month on the free plan, 100 custom domains per project; commercial use allowed according to the sources I found (confirm in Cloudflare's terms) | nothing for this project's size | Netlify, Vercel Pro, GitHub Pages (not for business sites) | the built files in each `dist` folder work on any static host; headers are also generated as `vercel.json` |
| **Neon** (PostgreSQL) | all data | 100 compute-hours a month and 0.5 GB per project; compute stops when the monthly allowance is used; **only a 6-hour restore window** | Launch plan, pay as you go, no monthly minimum: $0.106 per compute-hour, $0.35 per GB-month, restore window up to 7 days | Supabase, Railway Postgres, any PostgreSQL (the app uses plain PostgreSQL) | `pg_dump` with `infrastructure/backup/backup.sh`, restore anywhere, change `DATABASE_URL` |
| **Railway** (the API) | runs the API | trial credit only; the Free plan gives $1 of usage a month (not enough for an always-on API) | Hobby $5 a month which includes $5 of usage; usage priced at $10 per GB of RAM per month, $20 per vCPU per month, $0.05 per GB sent out. Railway lists Hobby for personal projects and Pro ($20 a month) for production apps and teams | Render, Fly.io, a home server, a small VPS | the `Dockerfile` runs anywhere; env vars move with it |
| **Off-site backups** (recommended) | copies of the database in a second place | Cloudflare R2: 10 GB-month of storage, 1 million write and 10 million read operations a month, free egress | $0.015 per GB-month beyond 10 GB | Backblaze B2, Google Drive by hand | any S3-compatible storage |
| **Uptime monitoring** | tells you when the site is down | several have free plans; see note | paid plans from about $7 to $9 a month | StatusCake free (10 monitors, log in every 90 days), HetrixTools free (15 monitors, 1-minute checks), Better Stack free, Uptime Kuma (self-hosted) | no lock-in |
| **Email provider** | portal invitations, password resets, invoice emails | not chosen yet; today staff copy links by hand | depends on the provider | to be decided | the API only has a small `Mailer` interface to fill in |
| **GitHub** | code and CI | free private repositories and a monthly allowance of CI minutes (not checked in detail) | none expected | GitLab | git is portable |

Notes
- **Vercel:** its free Hobby plan is limited to non-commercial personal use by Vercel's own rules, so a business website or client portal needs Vercel Pro (about $20 a month per seat). That is why Cloudflare Pages is the default here.
- **Netlify:** its free plan became credit-based in 2025 (about 300 credits a month; a production deploy costs 15 credits and bandwidth 10 credits per GB, which works out to roughly 30 GB). One source says exceeding the credits can pause the whole account. I did not check Netlify's commercial terms.
- **UptimeRobot:** sources disagree on whether its free plan may be used commercially (some say restricted since late 2024, one says its terms changed in May 2026 to allow it). Read its current terms, or pick a tool that clearly allows business use.
- **Neon free plan and a live business:** 100 compute-hours is about 4 days of continuous use at the smallest size (0.25 compute unit), so a database that is queried all day can use the allowance up and stop. It also scales to zero after about 5 idle minutes, which saves hours but makes the first request after a quiet spell slower. Treat Free as fine for testing and the first weeks, and plan to move to Launch.

## Monthly scenarios (rough, USD, before domain, taxes and email)

| Scenario | Neon | Railway | Cloudflare | Backups | Total |
|---|---|---|---|---|---|
| **Lean start:** Neon Free, Railway Hobby | $0 | $5 (usage likely within the included $5 for a small API) | $0 | $0 (R2 free) | about **$5** |
| **Recommended for paying clients:** Neon Launch, Railway Hobby | about $2 to $19, see below | $5 to $10 | $0 | $0 | about **$7 to $34** |
| **Safer production:** Neon Launch, Railway Pro | about $2 to $19 | $20 plus usage above the plan | $0 | $0 | about **$22 to $45** |
| **Home server (option B):** Neon Launch, tunnel, no Railway | about $2 to $19 | $0 | $0 | $0 | **$2 to $19**, plus electricity, internet and your time, with the risks in DEPLOYMENT.md |

How I got the Neon range: compute = compute units x hours awake x $0.106, storage = GB x $0.35. A small database that is awake about 50 hours a month at 0.25 units costs about $1.33 for compute (one pricing calculator shows about $1.50 a month including 0.5 GB of storage). The same size awake all month (720 hours) is 0.25 x 720 x $0.106 = about $19. Your real number sits between the two and depends on traffic; watch the first month's bill.

How I got the Railway example: an API using about 0.5 GB of memory and 0.25 of a CPU all month is 0.5 x $10 + 0.25 x $20 = $10 of usage, so the bill is $10 (the $5 plan fee counts toward usage). A small idle Node API often uses much less than that, but I have not measured this one on Railway.

## Rules I followed
- Nothing was bought and no paid service is required to run the project locally.
- AI features are off until credentials are supplied; no paid AI service is used.
- Free tiers were not assumed to be unlimited, to include production backups, or to have an uptime promise. Backups are made by this project's own scripts.
- Spending decisions that remain yours: domain renewal, Neon Launch (recommended before real client data), Railway plan, an email provider, an uptime monitor.
