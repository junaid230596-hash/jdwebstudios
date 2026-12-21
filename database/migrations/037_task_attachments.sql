-- Additive only: files attached to tasks reuse the documents storage (same type checks and storage cap).
ALTER TABLE documents ADD COLUMN task_id bigint REFERENCES tasks(id) ON DELETE SET NULL;
CREATE INDEX documents_task_idx ON documents (task_id) WHERE task_id IS NOT NULL;
