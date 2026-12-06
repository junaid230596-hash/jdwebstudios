#!/usr/bin/env bash
# Looks for impossible or inconsistent data (money that does not add up, broken links, gaps in invoice numbers).
# Read-only. Safe to run on the live database any time, for example after a restore.
# Usage: DATABASE_URL=postgres://... infrastructure/backup/integrity-check.sh
set -uo pipefail
: "${DATABASE_URL:?Set DATABASE_URL}"
bad=0
run() {  # name, sql returning one number: how many problems
  n="$(psql "$DATABASE_URL" -Atc "$2" 2>&1)" || { echo "ERROR $1: $n"; bad=1; return; }
  if [ "$n" = "0" ]; then printf 'PASS  %s\n' "$1"; else printf 'FAIL  %s (%s found)\n' "$1" "$n"; bad=1; fi
}
run "Every invoice total equals subtotal - discount + tax" "select count(*) from invoices where total_paise <> subtotal_paise - discount_paise + tax_paise"
run "Every invoice subtotal equals the sum of its lines (issued and void)" "select count(*) from invoices i where status <> 'draft' and subtotal_paise <> coalesce((select sum(line_total_paise) from invoice_items x where x.invoice_id = i.id),0)"
run "Every line total equals quantity x price (rounded)" "select count(*) from invoice_items where line_total_paise <> round(quantity_x100::numeric * unit_price_paise / 100)"
run "No invoice is paid more than its total" "select count(*) from invoices i where coalesce((select sum(amount_paise) from payments p where p.invoice_id = i.id and p.voided_at is null),0) > i.total_paise"
run "No live payment sits on a draft or void invoice" "select count(*) from payments p join invoices i on i.id = p.invoice_id where p.voided_at is null and i.status <> 'issued'"
run "Issued and void invoices have a number; drafts do not" "select count(*) from invoices where (status = 'draft') <> (number is null)"
run "Invoice numbers have no gaps (INV-0001, 0002, ...)" "select count(*) from (select count(*) c, max(substring(number from '[0-9]+\$')::int) m from invoices where number is not null) t where c <> m"
run "Receipt numbers have no gaps" "select count(*) from (select count(*) c, max(substring(receipt_number from '[0-9]+\$')::int) m from payments) t where c <> coalesce(m,0)"
run "Number counters are ahead of the numbers used" "select count(*) from number_sequences s where s.key = 'invoice' and s.next_value <= coalesce((select max(substring(number from '[0-9]+\$')::int) from invoices),0)"
run "Client accounts are linked to a company; staff accounts are not" "select count(*) from users u where (u.user_type = 'client') <> exists (select 1 from client_users c where c.user_id = u.id)"
run "Converted leads point at the client made from them, or are recorded as linked to an existing client" "select count(*) from leads l join clients c on c.id = l.converted_client_id where c.source_lead_id is distinct from l.id and not exists (select 1 from lead_activities a where a.lead_id = l.id and a.type = 'system' and a.body like 'Linked to existing client #' || c.id || '%')"
run "Lead Manager leads and stages belong to the same workspace" "select count(*) from lm_leads l join lm_stages s on s.id = l.stage_id where s.workspace_id <> l.workspace_id"
run "Every active Lead Manager key has a stored secret hash" "select count(*) from lm_api_credentials where status = 'active' and coalesce(secret_hash,'') = ''"
run "Every Lead Manager client workspace belongs to a client" "select count(*) from lm_workspaces where kind = 'client' and client_id is null"
run "Completed projects have a completion date" "select count(*) from projects where status = 'completed' and completed_at is null"
run "Invoices only use projects of the same client" "select count(*) from invoices i join projects p on p.id = i.project_id where p.client_id <> i.client_id"
run "Support tickets only point at projects of the same client" "select count(*) from support_tickets t join projects p on p.id = t.project_id where p.client_id <> t.client_id"
run "Shared documents only point at projects of the same client" "select count(*) from client_documents d join projects p on p.id = d.project_id where p.client_id <> d.client_id"
run "Every document's current version exists" "select count(*) from documents d where not exists (select 1 from document_versions v where v.document_id = d.id and v.version = d.current_version)"
run "Hired candidates are linked to a workforce profile" "select count(*) from recruit_candidates where stage = 'hired' and workforce_profile_id is null"
run "Enabled AI providers have a saved key" "select count(*) from ai_provider_settings where enabled and api_key_enc is null"
run "Attendance check-out is never before check-in" "select count(*) from attendance_records where check_in is not null and check_out is not null and check_out < check_in"
run "No account has an empty password hash" "select count(*) from users where password_hash is null or password_hash = ''"
run "The founder role is held by at least one active account" "select case when exists (select 1 from user_roles ur join roles r on r.id = ur.role_id join users u on u.id = ur.user_id where r.key = 'founder' and u.is_active) then 0 else 1 end"
[ "$bad" = 0 ] && echo "All integrity checks passed." || { echo "Some checks failed. Do not fix by hand; take a backup and ask for help." >&2; exit 1; }
