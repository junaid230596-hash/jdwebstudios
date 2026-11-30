-- Migration 011: approved CSV exports of Lead Manager leads. ADDITIVE ONLY.
-- Every export is tied to an approval request (type data_access). The file is built only when it is downloaded, only if the
-- approval is approved, within 48 hours of the decision, once, and only by the person who asked.
CREATE TABLE lm_export_requests (
  id bigserial PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES lm_workspaces(id) ON DELETE CASCADE,
  requested_by uuid REFERENCES users(id) ON DELETE SET NULL,
  requested_by_type text NOT NULL CHECK (requested_by_type IN ('staff','client')),
  approval_id bigint NOT NULL REFERENCES approval_requests(id) ON DELETE RESTRICT,
  from_date date NOT NULL,
  to_date date NOT NULL,
  downloaded_at timestamptz,
  row_count int CHECK (row_count IS NULL OR row_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (to_date >= from_date),
  CHECK (to_date - from_date <= 366),
  UNIQUE (approval_id)
);
CREATE INDEX lm_export_requests_ws_idx ON lm_export_requests (workspace_id, created_at DESC);
