# JD Web Studios Lead Manager: data model (Migration 009)

Status: schema only. No API routes, screens or integrations exist yet. Tested on PGlite, not real Postgres.

## Ownership (no duplicate leads)
- `leads` (migrations 002/004) stays the source of truth for JD Web Studios' own enquiries and the agency CRM. Unchanged.
- `lm_*` tables hold client workspace leads only. Internal workspace kind exists but is not seeded; moving agency leads into it needs a separate reviewed cutover.
- Blinxot Leads share nothing with these tables.
- Lead to client conversion reuses `clients`; `lm_leads.converted_client_id` records it.

## Tables
lm_workspaces, lm_workspace_members, lm_stages (+ lm_seed_default_stages), lm_custom_fields, lm_leads, lm_lead_activities, lm_api_credentials, lm_webhooks, lm_webhook_deliveries, lm_integration_logs.

## Isolation rules enforced by the database
- One workspace per client; unique slug and subdomain.
- Composite foreign keys (id, workspace_id): a lead cannot use another workspace's stage; activities, credential logs and webhook deliveries cannot cross workspaces.
- `external_id` unique per workspace: a retried website submission cannot create two leads.
- API secrets stored as hash only (shown once); webhook secrets stored encrypted (key from environment); webhook URLs must be https; IPs stored hashed.

## Permissions added
leadmanager.manage, leadmanager.read, leadmanager.export. Founder has all; sales and department managers read only. Client users get access only through lm_workspace_members, checked in the API.

## Still to build (next steps)
1. Workspace and credential admin API (create workspace, seed stages, issue/regenerate keys).
2. Public intake endpoint: key auth, validation, rate limit, spam honeypot, idempotency, duplicate flagging, integration log.
3. Embed snippet and API examples; webhook sender with signing and retries.
4. Client portal workspace screens, reminders, notifications, reports.
5. Approval rule fix (no self-approval) and real-Postgres migration test before production.

## Update: API built (routes added after migration 009)
Staff (Central Admin API, session + permission checked on the server):
- `GET/POST /api/admin/lm/workspaces`, `PATCH /api/admin/lm/workspaces/:id` (allowed websites, status, monthly limit, require consent)
- `GET/POST /lm/workspaces/:id/credentials`, `POST .../:cid/regenerate`, `POST .../:cid/revoke`, `GET .../integration-logs`, `GET .../snippet`
- `GET /lm/workspaces/:id/leads`, `PATCH .../leads/:leadId` (stage, assignee, priority, follow-up, read), `POST .../leads/:leadId/notes`
- Manage actions need `leadmanager.manage`; viewing and working leads need `leadmanager.read`.

Public intake: `POST /api/lm/intake` with `Authorization: Bearer jdlm_...`.
- Server key (`leads:create`): no browser Origin allowed. Browser key (`leads:embed`): only from the workspace's Allowed websites. CORS never allows cookies.
- A key can only write to its own workspace; the workspace cannot be chosen in the request.
- Rate limit per key and address; honeypot field `_hp`; monthly limit; optional required consent; workspace custom fields validated.
- Duplicates: same `externalId` or same email/phone in the workspace returns 200 `duplicate:true`, adds a note to the existing lead and marks it unread. No second lead is created.
- Every attempt with a valid key is written to the integration log (IP stored hashed).

Also changed: approving or rejecting Group approval requests now requires the founder role (no self-approval).

## Not built yet (so do not claim it exists)
Outgoing webhook sending, email notifications and follow-up reminders, client-facing workspace screens in the portal, staff screens in Central Admin, CSV export, bulk actions, custom-field and stage editing screens, lead to client conversion, WordPress plugin, reports. Now also verified on real PostgreSQL 16 (see REAL_POSTGRES_VERIFICATION.md).

## Update: screens and client portal API
Client portal API (`/api/portal/lm/*`, client accounts only; workspace is found from the signed-in client's company, never from the request):
`GET workspace`, `GET leads` (search, stage, unread, paging), `GET leads/:id`, `PATCH leads/:id` (stage, priority, follow-up, read), `POST leads/:id/notes`, `GET integration` (read-only; keys are never shown to clients). Writes are blocked while a workspace is paused. Clients never see staff user ids.

Screens built (not yet checked in a real browser):
- Central Admin: Lead Manager list and create form, workspace page (allowed websites, pause/resume, create/regenerate/revoke keys with show-once display, developer instructions, integration activity, leads).
- Client Portal: Leads tab (stats, search, stage filter, unread filter, paging), lead page (contact tap-to-call/email, stage, priority, follow-up, notes, history), website connection page. Mobile-first: 44px+ tap targets, stacked layouts, bottom navigation.

Known gaps: any user linked to the client sees the workspace (no per-user roles yet; `lm_workspace_members` is unused); clients cannot assign leads to staff; no client export (needs an approval rule first); outgoing webhooks, email/reminders, lead to client conversion and reports are still to do.

## Update: browser verification
`tests/e2e/run-lm-browser.sh` runs the real API (in-memory PGlite database, seeded with a founder, a sales user and two client companies) with the built Central Admin and Client Portal, driven by Playwright/Chromium at 375px (phone) and 1280px (desktop). Result on 2026-11-26: 43 checks, 43 passed, run twice.
Covers: key created and shown once (not visible after reload), intake with that key creates a lead, regenerate kills the old key, client sees only their own leads, stage change and note saved with history, Leads tab in navigation, no sideways scrolling, buttons/inputs/selects at least 44px tall, client accounts refused by the admin sign-in, no unexpected browser errors.
Not covered: real PostgreSQL, real email, real devices/Safari, other screens, screen-reader testing, webhooks (not built). Web fonts could not load on the offline test machine, so font rendering is unchecked.

## Update: webhooks, email notifications and reminders (migration 010)
Outgoing webhooks (per workspace, up to 5):
- Events: `lead.created` (from the intake endpoint) and `lead.stage_changed` (from staff or client changes). Payload has the lead's contact details, message, stage and custom fields; no internal ids, assignees or hashes.
- Signed with HMAC-SHA256: header `X-JDLM-Signature: t=<unix>,v1=<hex>` over `<t>.<body>`; also `X-JDLM-Event` and `X-JDLM-Delivery`. Receivers should check the signature and reject old timestamps. Signing secrets are shown once and stored AES-256-GCM encrypted with `LM_ENCRYPTION_KEY` (never in the database). Without the key in production, creating webhooks returns 503.
- Safety: https only, standard port, no credentials in the address, no IP addresses, no localhost/.local; the host name is resolved at creation AND at every delivery and refused if any answer is private, loopback, link-local (cloud metadata) or similar. Redirects are not followed. 5-second timeout.
- Reliability: retried after 1, 5, 30, 120 and 360 minutes (6 attempts), then marked failed; a webhook is switched off after 10 consecutive failed attempts and can be turned back on by staff. Workers claim rows with SKIP LOCKED so several app instances do not double-send.
- Staff screen: add (secret shown once), send test, turn on/off, delete.

Email notifications and reminders:
- Recipients (up to 5 per workspace) are set by staff only, so clients cannot make the system email third parties. Clients see the list read-only.
- Queued in `lm_outbox` (idempotent): new lead, follow-up due (once per scheduled time; rescheduling reminds again), and no activity for 3 days (once per lead; never for Won/Lost leads; none for paused workspaces). Subjects are stripped of line breaks.
- IMPORTANT: no email provider is connected. Rows stay `pending` and expire after 7 days; in development they print to the console. Choosing and configuring a provider (for example a free-tier transactional email service) is an open decision for the founder. Nothing sends real email today.
- The worker runs inside the API process every minute (`apps/api/src/lm/worker.ts`).

Verified: 15 new API tests (safety helpers, encryption, signatures, isolation, retries/disable, redirects, DNS re-check, email dedupe, reminders, expiry); browser checks now 57/57 (phone and desktop). Not verified: real delivery to a third-party server, real email, real Postgres (`SKIP LOCKED` ran on the in-memory test database only), timing under load.

## Update: lead to client conversion (correction and upgrade)
Correction to the earlier design: conversion belongs to JD Web Studios' OWN leads (the agency CRM `leads` table), not to Lead Manager workspace leads. A workspace lead is the client's own prospect, not a JD customer, so `lm_leads.converted_client_id` (migration 009) is unused and should be removed in a later reviewed migration. Conversion for agency leads already existed; it has been upgraded.

`POST /api/admin/leads/:id/convert` (needs `leads.write` and `clients.write`; body optional):
- Looks for an existing active client with the same email, the same phone number (last 10 digits) or the same company. If found, nothing is created and the API answers 409 `possible_duplicate` with the matches.
- Staff then choose `{ "linkToClientId": 12 }` (link the lead to that client) or `{ "createNew": true }` (confirm a new client). Both together is refused.
- `{ "project": { "name": "...", "description": "..." } }` also creates a first project (status planning) for that client in the same transaction; needs `projects.write`. If any step fails, nothing is saved.
- A lead already converted returns 409 `already_converted`. Archived leads must be restored first. History and audit entries record who converted, whether it was linked, and any project.
- Screen: Convert panel on the lead page (project option, look-alike clients with "Use this client" / "No, create a new client"). After a project is created staff land on it.

Verified: 6 new API tests (email, phone and company matches, link, confirm-new, project creation, permission, rollback); this found and fixed a real bug (the phone-number pattern was being stripped by a JavaScript string). Browser checks 75/75 at phone and desktop sizes.
Not done: client portal access invitation on conversion, and tidying the client page text that says projects "will be listed here".

## Update: reports and approved CSV exports (migration 011)
Reports (Indian days, inclusive dates, default last 30 days, max one year; numbers come only from `lm_leads`, archived leads excluded):
- Staff: `GET /api/admin/lm/reports?workspaceId=&from=&to=` (needs `leadmanager.read`). All workspaces gives totals plus a per-client table. Client portal: `GET /api/portal/lm/report` (own workspace only; the URL cannot choose another).
- Shows: new leads, won, lost, still open, conversion (won / new leads in range), average time to first human action (system notes do not count), unread and follow-ups due right now (these ignore the range), by stage, by source, per day (zero days filled).
- Screens: Central Admin "Reports" (workspace filter, date range, 7/30/90-day shortcuts) and Client Portal "Reports and export". Bars are plain CSS with the numbers written out.

CSV export of personal data (names, emails, phones, messages):
- Every export is an approval request of type `data_access` (visible to the founder under Governance). Staff need `leadmanager.export` (founder only by default); clients can ask for their own workspace.
- Founder's own export is approved at once but still logged. Everyone else waits for the founder to approve; a client can never approve.
- After approval: downloadable once, within 48 hours, only by the person who asked (founder also allowed). The file is built at download time. Later: "already downloaded" or "expired", and a new request is needed. Limit 10,000 leads per file.
- CSV is spreadsheet-safe (cells starting with = + - @ are neutralised) and Excel-friendly (UTF-8 with BOM, IST times). Requests and downloads are written to the audit log.
- Not covered: exports of other modules, scheduled/emailed reports, PDF reports, per-user client roles, anything about WhatsApp.

Bug found while testing: an impossible date such as 2026-13-45 would have crashed the report endpoint (500). It now returns a clear 400.
Verified: 9 new API tests (boundaries at midnight IST, filters, isolation, export lifecycle, injection, client flow); browser checks 105/105 on real PostgreSQL at phone and desktop sizes.

## Related: Blinxot to HQ reporting
Blinxot sends four aggregate numbers (total, active and paid accounts, monthly recurring revenue) to HQ's existing `POST /api/integrations/metrics` with a per-product reporting key. See the Blinxot project's `docs/HQ-REPORTING.md`. Live check: `tests/e2e/hq-contract.mts` runs the real Blinxot command against the real HQ API (10 of 10 passed on 2026-11-28). Blinxot Leads and the Lead Manager remain separate systems.
