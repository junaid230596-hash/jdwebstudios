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
