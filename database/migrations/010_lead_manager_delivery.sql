-- Migration 010: outgoing webhooks, email outbox and reminder tracking for the Lead Manager.
-- ADDITIVE ONLY: new columns on lm_* tables created in migration 009 and one new table. Nothing existing is dropped or renamed.

ALTER TABLE lm_webhook_deliveries
  ADD COLUMN payload jsonb,
  ADD COLUMN next_attempt_at timestamptz,
  ADD COLUMN delivered_at timestamptz;
CREATE INDEX lm_webhook_deliveries_due_idx ON lm_webhook_deliveries (next_attempt_at) WHERE outcome = 'pending';

ALTER TABLE lm_webhooks ADD COLUMN disabled_reason text CHECK (disabled_reason IS NULL OR char_length(disabled_reason) <= 200);

-- One reminder per scheduled follow-up time, one stale alert per lead.
ALTER TABLE lm_leads
  ADD COLUMN reminder_sent_at timestamptz,
  ADD COLUMN stale_alerted_at timestamptz;

-- Emails wait here until a mail provider is configured and the worker sends them. dedupe_key makes queuing idempotent.
CREATE TABLE lm_outbox (
  id bigserial PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES lm_workspaces(id) ON DELETE CASCADE,
  lead_id bigint,
  kind text NOT NULL CHECK (kind IN ('new_lead','follow_up_due','stale_lead')),
  to_email text NOT NULL CHECK (char_length(to_email) <= 254),
  subject text NOT NULL CHECK (char_length(subject) <= 200),
  body text NOT NULL CHECK (char_length(body) <= 5000),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed','expired')),
  attempts int NOT NULL DEFAULT 0,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  last_error text CHECK (last_error IS NULL OR char_length(last_error) <= 300),
  dedupe_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  sent_at timestamptz,
  UNIQUE (workspace_id, dedupe_key),
  FOREIGN KEY (lead_id, workspace_id) REFERENCES lm_leads(id, workspace_id) ON DELETE CASCADE
);
CREATE INDEX lm_outbox_due_idx ON lm_outbox (next_attempt_at) WHERE status = 'pending';
