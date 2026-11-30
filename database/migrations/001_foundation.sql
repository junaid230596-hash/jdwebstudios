-- Milestone 1: foundation only. Real tables arrive with their milestones.
CREATE TABLE IF NOT EXISTS app_meta (
  key text PRIMARY KEY,
  value text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO app_meta(key, value) VALUES ('schema_version', '1') ON CONFLICT DO NOTHING;
