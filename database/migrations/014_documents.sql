-- Migration 014: Documents (HQ module). ADDITIVE ONLY: two new tables and two new permissions. Nothing existing changes.
-- JD Central's migration numbers are its own and are separate from Blinxot's.
-- Files are stored inside PostgreSQL (bytea), 5 MB each at most, enforced by the API. Documents are archived, never deleted from the app.
CREATE TABLE documents (
  id               bigserial PRIMARY KEY,
  title            text NOT NULL,
  category         text NOT NULL CHECK (category IN ('company','policy','contract','proposal','client','project','financial','technical','hr','other')),
  access           text NOT NULL DEFAULT 'staff' CHECK (access IN ('staff','restricted')), -- restricted: only people who can manage documents
  description      text,
  client_id        bigint REFERENCES clients(id) ON DELETE SET NULL,
  current_version  int NOT NULL DEFAULT 1,
  is_archived      boolean NOT NULL DEFAULT false,
  created_by       uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX documents_category_idx ON documents (category, is_archived);
CREATE INDEX documents_client_idx ON documents (client_id);
CREATE TABLE document_versions (
  id           bigserial PRIMARY KEY,
  document_id  bigint NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  version      int NOT NULL,
  filename     text NOT NULL,
  mime_type    text NOT NULL,
  size_bytes   int NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 5242880),
  sha256       text NOT NULL,
  content      bytea NOT NULL,
  uploaded_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (document_id, version)
);
INSERT INTO permissions (key) VALUES ('documents.read'), ('documents.manage') ON CONFLICT (key) DO NOTHING;
-- Founder gets both. Every other staff role can read "staff" documents; restricted ones and all changes need documents.manage.
INSERT INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.key = 'founder' AND p.key IN ('documents.read','documents.manage')
ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.key <> 'founder' AND p.key = 'documents.read'
ON CONFLICT DO NOTHING;
