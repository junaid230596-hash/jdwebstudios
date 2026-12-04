# Testing the Lead Manager on your own computer

You need Node.js 20 or newer and the project folder. Commands below work in PowerShell or Command Prompt on Windows, and in Terminal on Mac/Linux (where they differ, both are shown). Always open the apps at **http://localhost:...** (not 127.0.0.1), or sign-in cookies and the allowed-website check will not match.

There are two ways. Start with Path A.

| | Path A: quick | Path B: full |
|---|---|---|
| Setup time | about 10 minutes | 30+ minutes the first time |
| Database | none to install (in memory, wiped when you stop it) | real PostgreSQL |
| Workspaces, keys, lead intake, embed form, staff screens, client portal, reports, export approval, conversion | yes | yes |
| Webhooks | screens only; deliveries are simulated | real delivery |
| Notification emails and follow-up reminders | no | yes (printed in the API window, see below) |

## Path A: quick test

1. In the project folder, once: `npm install`
2. **Terminal 1** (the API with demo data and two ready-made keys):
   - PowerShell: `cd apps/api` then `$env:HARNESS_SEED_KEYS="1"; npx tsx ../../tests/e2e/lm-harness.mts`
   - Command Prompt: `cd apps/api` then `set HARNESS_SEED_KEYS=1` then `npx tsx ../../tests/e2e/lm-harness.mts`
   - Mac/Linux: `cd apps/api` then `HARNESS_SEED_KEYS=1 npx tsx ../../tests/e2e/lm-harness.mts`
   Wait for "harness API ready on 4000". It prints an **Acme server key** and an **Acme browser key**; copy both (they change every time you restart).
3. **Terminal 2**: `npm run dev:admin`, then open http://localhost:5174
4. **Terminal 3**: `npm run dev:portal`, then open http://localhost:5175

Demo accounts (password for all: `CorrectHorse42!`):
| Email | Opens | Can do |
|---|---|---|
| founder@example.com | JD Central (5174) | everything, including approvals |
| sales@example.com | JD Central (5174) | read and work leads only: no keys, settings, webhooks or exports |
| owner@acme.test | Client portal (5175) | Acme Traders' own workspace only |
| owner@globex.test | Client portal (5175) | Globex Retail's own workspace only |

### What to try, and what you should see
1. **Workspaces.** Sign in as the founder, open Lead Manager. Acme Traders and Globex Retail each have a workspace.
2. **Send a lead with the server key.** Replace PASTE_SERVER_KEY with the key from Terminal 1.
   - PowerShell:
     `$key = "PASTE_SERVER_KEY"`
     `Invoke-RestMethod -Method Post -Uri http://localhost:4000/api/lm/intake -Headers @{Authorization="Bearer $key"} -ContentType "application/json" -Body '{"name":"Asha Rao","email":"asha@example.com","message":"I would like a quote","externalId":"order-1001"}'`
   - Mac/Linux:
     `curl -X POST http://localhost:4000/api/lm/intake -H "Authorization: Bearer PASTE_SERVER_KEY" -H "Content-Type: application/json" -d '{"name":"Asha Rao","email":"asha@example.com","message":"I would like a quote","externalId":"order-1001"}'`
   You get `ok: true`. The lead shows in JD Central (Acme workspace) and, signed in as owner@acme.test, in the portal under Leads as New with a dot.
3. **Duplicates.** Send the same command again. You get `duplicate: true` and no second lead; the first lead gets a note.
4. **Isolation.** Sign in to the portal as owner@globex.test: none of Acme's leads are visible. A wrong key gives 401.
5. **Website form (browser key).** In a new terminal: `cd tests/e2e` then `python -m http.server 5500` (or `npx serve -l 5500`). Open http://localhost:5500/lm-embed-test.html, paste the **browser key**, send. A lead is created. Then serve the page on another port (for example 5501): it is refused ("This website is not allowed"), because only http://localhost:5500 is on Acme's allowed list.
6. **Work a lead as the client.** In the portal open the lead: change stage, priority, set a follow-up, add a note. Refresh JD Central: the changes and the history are there.
7. **Keys.** In JD Central, Acme's workspace: create a key (shown once), Regenerate it (the old key now returns 401), Revoke it.
8. **Webhooks (screens).** Add a webhook with `https://example.com/hook`: the secret is shown once. Send test says delivered (simulated in Path A).
9. **Reports.** JD Central, Lead Manager, Reports; and in the portal, Leads, Reports and export. Change the dates; numbers follow the leads you created.
10. **Export with approval.** In the portal press Request export: status "Waiting for approval", no download yet. As founder open Governance, approve it. In the portal the Download button appears; it works once. A founder's own export (workspace page, Download leads) is ready at once.
11. **Convert your own lead to a client.** These are JD Web Studios' own enquiries (public website form), separate from client workspaces. Create one: `curl -X POST http://localhost:4000/api/leads -H "Origin: http://localhost:5173" -H "Content-Type: application/json" -d '{"name":"Ravi Shah","email":"ravi@shah.example","service":"Landing page","message":"Need a landing page please","consent":true,"source":"home"}'` (PowerShell: `Invoke-RestMethod` with `-Headers @{Origin="http://localhost:5173"}` and the same JSON). In JD Central open Leads, the lead, Convert to client. Create a second lead with the same email and convert it: you are asked whether it is the same customer.
12. **Permissions.** Sign in as sales@example.com: Lead Manager is visible but there are no keys, settings, webhooks or export buttons.

Stopping Terminal 1 wipes all data. Starting it again creates fresh data and new keys.

## Path B: full test with real PostgreSQL

Follow the README quick start (install PostgreSQL, create an empty database `jdws`, `copy .env.example .env` or `cp .env.example .env`, set `DATABASE_URL`), then:
`npm run db:migrate` (applies 001 to 011), `npm run provision:founder` (asks for your email and a password), and in separate terminals `npm run dev:api`, `npm run dev:admin`, `npm run dev:portal`. You do not need `LM_ENCRYPTION_KEY` on your own computer.

Create everything through the screens: Clients (add a client, then open it and use its Client portal section to create a login for that client), then Lead Manager (New client workspace, then a key). Then repeat the checks above. Extra checks that only work here:
- **Real webhook.** Localhost addresses are refused on purpose, so use a free public test address from https://webhook.site. Add it as a webhook. Send test delivers at once. A new lead is delivered within about a minute (the background worker runs every minute). On webhook.site you see the headers `X-JDLM-Event` and `X-JDLM-Signature` and the JSON body.
- **Notification emails.** On the workspace page add your address under Email notifications and save. Send a lead. Within a minute the API window prints a line like `[dev mail] to you@example.com: New lead: Asha Rao (Acme Traders)`. Nothing is really emailed: no email provider is connected yet.
- **Follow-up reminder.** Open a lead in the portal, set the follow-up to a few minutes from now. When it is due, the API window prints `[dev mail] ... Follow-up due: ...` within a minute.
- **Survives restarts.** Stop and start the API: your data is still there.

## Automated tests (optional)
`npm test` (about 3 to 4 minutes; skips the tests that need a real server). Real PostgreSQL: `tests/e2e/run-real-postgres.sh`. Browser check at phone and desktop sizes: `tests/e2e/run-lm-browser.sh`. The two `.sh` files need Git Bash or WSL on Windows; the browser one also needs Python with Playwright.

## If something goes wrong
- **Port already in use:** another copy is running; close it. Ports used: 4000 (API), 5174, 5175, 5500.
- **Sign-in fails or a page says it cannot reach the server:** the API (Terminal 1) is not running, or you opened 127.0.0.1 instead of localhost.
- **Key refused after restarting Terminal 1:** keys are new each start; copy the new ones.
- **Browser form says not allowed:** the page must be served exactly at http://localhost:5500.
- **Webhook refused:** the address must be https and public.
