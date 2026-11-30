# Running JD Central day to day

Written for one founder. Commands are run on your computer from the project folder with `DATABASE_URL` set to the real database (never paste it into chat or git).

## Every week (10 minutes)
1. Open JD Central, Overview: handle follow-ups due and new leads; open Support for anything waiting.
2. Reports: check invoiced, collected and owed; chase invoices marked overdue.
3. Team page, Activity log: skim for sign-in failures or actions you do not recognise.
4. Uptime alerts: nothing outstanding.

## Every month
1. Take a backup and **test it**: `infrastructure/backup/backup.sh`, then `ADMIN_URL=... DATABASE_URL=... infrastructure/backup/verify-restore.sh`. Copy the backup file off the database provider.
2. Run `infrastructure/backup/integrity-check.sh` (all lines should say PASS).
3. Check the hosting bills (Neon, Railway) against COST_ESTIMATE.md.
4. `npm audit --omit=dev` and update patched packages; run `npm test` and `tests/e2e/run-e2e.sh` before deploying.

## People and access
- **Add a colleague:** Team, Add team member. Give them the starting password in person; ask them to change it.
- **A colleague is locked out or forgot their password:** Team, Create reset link, give them the link (works once, 24 hours).
- **Someone leaves:** Team, Block. They are signed out immediately. Rotate anything they knew (see below).
- **You forgot your own password:** on a machine with `DATABASE_URL`, run `npm run reset-password` (or `npm run reset-password:prod` after a build). It asks for your email and a new password, ends all your sign-ins and writes to the activity log. Anyone who can run it already controls the database, so protect that access.
- **Invite a client:** open the client, Client portal access, Create invitation link, send it yourself. Block or reset from the same place.

## Keys and secrets
- Product reporting key (Blinxot and others): Products, open the product, Replace key (old one stops at once) or Revoke key.
- Database password: rotate in Neon, update `DATABASE_URL` in Railway, redeploy, run `verify-live.sh`.
- If a secret may have leaked: rotate it first, then look at the activity log.

## When something is wrong
| Sign | Look at | Likely fix |
|---|---|---|
| Whole site down | Cloudflare status, then Pages deployment list | roll back to the previous deployment |
| Sign-in or forms fail, pages load | `https://api.jdwebstudios.com/api/health/db` | 503 means the database is unreachable: check Neon (free plan compute allowance used up?) and `DATABASE_URL` |
| API will not start | Railway logs: it prints exactly which setting is unsafe | fix the named variable |
| "Too many requests" for everyone | `TRUST_PROXY` too low, so all visitors share one limit | raise it by one and check the log's `ip` field |
| A client sees something wrong | stop: Block the portal user, then check Activity log and the project's "show in portal" setting | report it; the isolation tests should make this impossible |
| Numbers look wrong | `integrity-check.sh` | do not edit by hand; back up first |
| Bad release | DEPLOYMENT.md, "Deploying changes and rolling back" | roll back front ends and API; database only goes forward |

## Handy commands
```bash
npm test                                   # all API tests (about 2 minutes)
tests/e2e/run-e2e.sh                       # full browser journey on a throw-away database
npm run migrate:prod                       # apply database changes (after a backup)
npm run provision:founder:prod             # first-time founder (refuses if one exists)
npm run reset-password:prod                # last-resort password reset
node infrastructure/deployment/predeploy-check.mjs
infrastructure/deployment/verify-live.sh   # after every deploy
```
