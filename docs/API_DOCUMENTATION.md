# API
Base path /api. JSON only. State-changing /api/auth and /api/admin calls need an allowed Origin header.
Public: GET /health; POST /leads (name, email, phone?, service, message, consent=true, source?; 201 ok, 400 field errors, 429, 503 if no database).
Auth: POST /auth/login, POST /auth/logout, GET /auth/me, POST /auth/change-password, POST /auth/forgot, POST /auth/reset.
Admin (internal accounts only): GET /admin/ping; GET|POST /admin/users (users.manage); PATCH /admin/users/:id/active (users.manage); GET /admin/audit-logs (audit.read).
Errors: 401 not signed in, 403 not allowed, 400 invalid input, 409 duplicate.
## CRM (Milestone 4), all under /admin, internal accounts only
GET /dashboard (leads.read). GET /pipeline/stages (leads.read).
Leads: GET /leads?search&stage&followUp=due|upcoming&archived=1&page&pageSize (leads.read); POST /leads; GET|PATCH /leads/:id; POST /leads/:id/stage|notes|archive|restore (leads.write); POST /leads/:id/convert (leads.write and clients.write); GET /leads/export.csv (leads.export, audited, formula-safe).
Clients: GET /clients?search&status&archived (clients.read); POST /clients; GET|PATCH /clients/:id; POST /clients/:id/notes|archive|restore (clients.write).
Visibility: anyone with leads.read sees all leads (small-team model). Sales: leads and clients. Project members: no leads. Finance: read clients. Export is founder-only by default.
## Projects, finance and reports (Milestone 5), all under /admin
GET /team (any staff). Projects (projects.read / projects.write): GET|POST /projects, GET|PATCH /projects/:id, POST /projects/:id/archive|restore|milestones|tasks, PATCH|DELETE /milestones/:id, PATCH|DELETE /tasks/:id, GET /tasks?assignee=me&open=1.
Proposals (proposals.read / write): GET|POST /proposals, GET|PATCH /proposals/:id.
Invoices (finance.read / finance.write): GET|POST /invoices, GET|PUT|DELETE /invoices/:id (PUT and DELETE only while draft), POST /invoices/:id/issue, POST /invoices/:id/void {reason}, POST /invoices/:id/payments {amount, paidOn, method, reference?, notes?}, POST /payments/:id/void {reason}, GET /payments.
Expenses (finance): GET|POST /expenses, PATCH /expenses/:id, POST /expenses/:id/void.
Reports: GET /dashboard/finance (finance.read); GET /reports/finance?from&to (finance.read and reports.read); GET /reports/outstanding (finance.read); GET /reports/sales?from&to (reports.read). Dates are YYYY-MM-DD in India time; default range is the current month.
Money in requests is rupees as a string or number with at most 2 decimals; totals sent by clients are ignored.
## Departments, recurring services and products (Milestone 6)
Admin (internal accounts): GET /department-options (any staff, names only); GET /departments (founders see all; others see only departments they belong to); POST /departments, PATCH /departments/:id, PUT /departments/:id/members (departments.manage); GET /departments/:id (managers or members; money only with finance.read; others get 404); GET /reports/departments?from&to (finance.read and reports.read).
Recurring services (finance.read / write): GET|POST /recurring, PATCH /recurring/:id.
Products (products.manage, founder only): GET|POST /products, GET|PATCH /products/:id, POST|DELETE /products/:id/integration-key.
Public, no sign-in: GET /api/public/products returns only products marked public (name, brand, description, status, links, version). Internal notes and departments are never included.
Product reporting (server to server): POST /api/integrations/metrics with header `Authorization: Bearer jdw_xxxxxxxxxx_...` and a JSON body using only these optional fields: metricDate (YYYY-MM-DD), totalAccounts, activeAccounts, paidAccounts (whole numbers), monthlyRecurringRevenue (rupees, 2 decimals). Any other field is rejected. Active and paid cannot exceed total. 60 requests a minute. Sending again for the same date updates only the fields you send.
## Client portal (Milestone 7)
Public (rate limited, origin checked): POST /portal/invite-info {token}; POST /portal/accept-invite {token, fullName, password}. Sign in with POST /auth/login (client accounts have userType "client"); reset with POST /auth/reset.
Client accounts only (all scoped to the signed-in client's own company, never to an id in the request): GET /portal/me, /dashboard, /projects, /projects/:id, /invoices, /invoices/:id, /proposals, /proposals/:id, /plans, /documents, /tickets, /tickets/:id; POST /portal/tickets {subject, message, priority?, projectId?}; POST /portal/tickets/:id/messages {body}; PATCH /portal/profile {fullName}; POST /auth/change-password.
What a client never receives: draft or voided invoices, voided payments, draft proposals, projects not shared, internal project notes, tasks, internal ticket notes, resolution notes, or anything about another client.
Staff tools (internal accounts): GET /clients/:id/portal (clients.read); POST /clients/:id/portal/invites, DELETE /portal/invites/:id, PATCH /portal/users/:userId/active, POST /portal/users/:userId/reset-link, POST /clients/:id/documents, DELETE /documents/:id (clients.write). Links are returned once and must be passed to the client by the staff member.
Support (support.read / support.write): GET|POST /support/tickets, GET|PATCH /support/tickets/:id, POST /support/tickets/:id/messages {body, internal?}.
Projects: PATCH /projects/:id accepts clientVisible (true or false) to show or hide a project in the portal.

## Operations (M8)
GET /api/health (liveness: answers while the process is up). GET /api/health/db (readiness: 200 `{"status":"ok"}` when the database answers, otherwise 503 `{"status":"unavailable"}`; no detail is ever returned). Use the second for uptime monitoring.
CORS: the apps in CORS_ORIGINS may call everything with cookies; origins in PUBLIC_ORIGINS may call only POST /api/leads and GET /api/public/*, without cookies.

## JD Group organization and workforce (new, migration 008)
All routes below are under `/api/admin`, require an authenticated internal account, and enforce the listed permission. `group_reports.read` is founder-granted by migration 008.
- `GET /group/overview` (`group_reports.read`): organization, business units, departments, position catalogue and aggregate workforce/goals/approval counts. The position catalogue describes planned roles, not staffed positions.
- `GET /group/workforce` (`workforce.read`): workforce profiles with position and department labels.
- `POST /group/workforce` (`workforce.manage`): creates a workforce profile in `planned` status. Accepts `displayName`, `workerType` (`human` or `ai`), optional `positionId`, optional `userId` for a human profile, and optional AI `provider` / `modelName` / `notes`. AI profiles cannot be linked to human login accounts. Planned profiles do not activate an agent or grant external access.

The group-management interface is an initial read/registry milestone. Department CRUD, reporting-line editing, AI assignment activation, approvals, goal management and report submission screens are not yet implemented. Do not activate agents or use the new tables for production approvals until those workflows and tests are completed.

## Lead Manager, reports and exports (summary)
Staff (`/api/admin`, permission checked on the server): `lm/workspaces` (list, create, patch, settings), `.../credentials` (list, create, regenerate, revoke), `.../integration-logs`, `.../snippet`, `.../webhooks` (+ test, deliveries), `.../leads` (list, patch, notes), `lm/reports`, `.../exports` (request, list, download). `leads/:id/convert` accepts `linkToClientId`, `createNew` and an optional `project`.
Client portal (`/api/portal`, own workspace only): `lm/workspace`, `lm/leads` (+ detail, patch, notes), `lm/integration` (read only), `lm/report`, `lm/exports` (request, list, download).
Public: `POST /api/lm/intake` with `Authorization: Bearer jdlm_...`. Full details and examples: `LEAD_MANAGER_DESIGN.md`.
Reporting from products: `POST /api/integrations/metrics` with a `jdw_...` key (four aggregate numbers).

## Activity log (audit.read)
`GET /api/admin/audit-logs` returns `{ logs, total, page, pageSize }`, newest first, 25 per page (up to 100). Filters (all optional): `from`, `to` (Indian days, inclusive), `action` (starts with, any case), `entity`, `userId`, `q` (action, item or person's email), `page`, `pageSize`. `GET /api/admin/audit-logs/choices` lists the recorded actions and people for the filter boxes. Read only: the log cannot be edited or deleted from the app.

## Business units (reports and departments)
`GET /api/admin/business-units` (any signed-in staff, names only). Departments accept and return `businessUnitId` (set, change or clear with `null`). `businessUnitId=<id>` or `none` (not assigned) filters `dashboard/finance`, `reports/finance`, `reports/sales` and `reports/outstanding`. `GET /api/admin/reports/finance/by-unit?from=&to=` returns one row per business unit plus "Not assigned" and the overall figures; the rows add up to the overall totals (tested).

## System Settings, Documents, Marketing (all under /api/admin, staff only, state-changing calls need an allowed Origin)
- `GET /settings` (any staff), `PATCH /settings` and `GET /settings/status` (`settings.manage`). Only the keys `company.*` and `finance.*` listed in `apps/api/src/admin/settings.ts` are accepted; unknown keys are refused.
- `GET /documents` (`documents.read`; restricted documents only for `documents.manage`), `GET /documents/:id`, `GET /documents/:id/download?version=` (attachment, logged), `POST /documents?title&category&access&clientId&description&filename` with the file as the raw request body, `POST /documents/:id/versions?filename=`, `PATCH /documents/:id` (`documents.manage`). Limits: 5 MB, types pdf png jpg jpeg docx xlsx pptx txt csv, content checked against type; 413, 400 or 507 (storage full) on refusal. There is no delete.
- `GET /marketing/campaigns`, `GET /marketing/campaigns/:id`, `GET /marketing/acquisition?from&to`, `GET /marketing/content`, `GET /marketing/seo` (`marketing.read`; money fields only with `finance.read`). `POST|PATCH /marketing/campaigns`, `POST|PATCH /marketing/content`, `POST|DELETE /marketing/seo` (`marketing.manage`). `PUT /marketing/expenses/:id/campaign` and `GET /marketing/unlinked-expenses` need `marketing.manage` and `finance.write` or `finance.read`.

## Recruitment and Attendance (under /api/admin)
- Recruitment, founder only (`recruitment.read` / `recruitment.manage`): `GET|POST /recruitment/openings`, `PATCH /recruitment/openings/:id`, `GET /recruitment/options`, `GET|POST /recruitment/candidates`, `GET|PATCH|DELETE /recruitment/candidates/:id`, `POST /recruitment/candidates/:id/stage` (never to `hired`), `POST /recruitment/candidates/:id/hire` (Offer stage only; creates a planned workforce profile), `GET /recruitment/onboarding/:profileId`, `PATCH /recruitment/onboarding/items/:id`.
- Attendance: `GET /attendance/me?month=`, `POST /attendance/check-in`, `POST /attendance/check-out` (`attendance.self`, own profile only). Founder (`attendance.manage`): `GET /attendance/summary?month=`, `GET /attendance/person/:profileId?month=`, `PUT /attendance/person/:profileId/:date` (times as HH:MM Indian time; not in the future).

## AI providers and company tasks (under /api/admin)
- `GET /ai-providers`, `PATCH /ai-providers/:provider` (`enabled`, `defaultModel`, `monthlyLimit`, `displayName` for `other` only), `PUT /ai-providers/:provider/key` (`{apiKey}`; 503 until `LM_ENCRYPTION_KEY` is set), `DELETE /ai-providers/:provider/key`. All need `ai_providers.manage`. No response ever contains a key.
- `GET /tasks/overview?status=open|todo|in_progress|done&priority&assignee=me|none|<user id>&projectId&businessUnitId&overdue=1&q` (`projects.read`): tasks from active projects (max 300), company `summary`, and per-person `workload`. Changes still go through `PATCH /tasks/:id` (`projects.write`).
