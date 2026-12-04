-- Migration 013: System Settings (HQ module). ADDITIVE ONLY: one new table and one new permission. Nothing existing changes.
-- Holds non-secret company settings (name, contact details, finance defaults). Secrets such as API keys, passwords and
-- encryption keys are NEVER stored here; they stay in server environment variables.
CREATE TABLE system_settings (
  key         text PRIMARY KEY,
  value       text NOT NULL,
  updated_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
-- Reading settings needs no special permission for staff (names/contact only); changing them is founder-only.
INSERT INTO permissions (key) VALUES ('settings.manage') ON CONFLICT (key) DO NOTHING;
INSERT INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.key = 'founder' AND p.key = 'settings.manage'
ON CONFLICT DO NOTHING;
