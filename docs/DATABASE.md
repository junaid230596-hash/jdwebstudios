# Database
PostgreSQL. Migrations are numbered SQL files in database/migrations, applied in order by `npm run db:migrate` and recorded in schema_migrations. Each runs in a transaction. Never edit an applied migration; add a new one.
| Migration | Contents |
|---|---|
| 001 | app_meta |
| 002 | leads (public enquiries) |
| 003 | roles, permissions, role_permissions, users, user_roles, sessions, password_reset_tokens, audit_logs |
Roles seeded: founder, department_manager, sales, project_member, finance, support. users.user_type is 'internal' or 'client' so staff and client accounts stay separate.
Local setup: create an empty database, set DATABASE_URL in .env, run `npm run db:migrate`, then `npm run provision:founder`.
Backups and restore: documented in Milestone 8 (Neon offers point-in-time restore on some plans; check the current free-tier limits before relying on it).
| 004 | pipeline_stages (7 seeded, configurable later), clients, client_notes, lead_activities; leads gain company, stage, estimated value, follow-up date, assignee, archive and conversion fields |
Notes: leads.status (from 002) is deprecated and unused; stage_id replaces it. It will be removed later, with a backup and your approval. Migration 004 relaxed two lead checks (minimum message length, email required) so phone-in leads can be saved; a lead still needs an email or a phone number.
Dates and "follow-up due" use India time (Asia/Kolkata). Money amounts are INR estimates.
| 005 | number_sequences (invoice, proposal, receipt), projects, project_milestones, tasks, proposals, invoices, invoice_items, payments, expenses; new permissions proposals.read / proposals.write |
Money rules: every amount is stored as whole paise (integer), never as a decimal or float. The database itself checks that total = subtotal - discount + tax and that a discount never exceeds the subtotal. Invoice numbers (INV-0001...) are given only when an invoice is issued, inside a transaction, so drafts never use up a number. Issued invoices are locked; mistakes are fixed by voiding (the number is kept). Payments and expenses are voided, not deleted, so history stays complete. Invoice and receipt prefixes are in number_sequences and can be changed with a future settings screen.
| 006 | divisions (departments; Web, AI, Marketing seeded), division_members, recurring_services, products (Blinxot seeded as in development, unlisted), product_integrations, product_metrics; division_id added to leads, projects, invoices, expenses |
Departments: a record belongs to at most one department. Invoices inherit the project's department when none is chosen. Revenue by department follows the invoice's department; costs follow the expense's department.
Product reporting is a restricted one-way interface, not a shared database. The Blinxot product keeps its own database. It can only send four aggregate numbers using a revocable key; only a SHA-256 hash of the key is stored.
| 007 | client_users (links a client login to exactly one client company), client_invites, client_documents (https links), support_tickets, ticket_messages (with internal notes); projects.client_visible |
Client accounts are rows in users with user_type = 'client'. The link in client_users is the only thing that decides which company's data a client sees. Invitation and reset tokens are stored only as hashes.
| 008 | JD Group organization hierarchy, agency and Blinxot business units, group/agency/product departments, 43 planned job positions, human/AI workforce profiles, reporting relationships, AI worker assignments, strategic goals, approval requests, department reports and group permissions |

Migration 008 is additive. It does not alter existing CRM, finance, product or client records. Seeded positions are a role catalogue only; they do not mean the roles are staffed. Test the migration on a database copy and take a verified backup before production application.
