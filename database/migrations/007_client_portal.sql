-- Milestone 7: client portal accounts, invitations, shared document links, support tickets.
CREATE TABLE client_users (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  client_id bigint NOT NULL REFERENCES clients(id) ON DELETE CASCADE
);
CREATE INDEX client_users_client_idx ON client_users (client_id);
CREATE TABLE client_invites (
  id bigserial PRIMARY KEY,
  client_id bigint NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (email = lower(email) AND char_length(email) <= 254),
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE projects ADD COLUMN client_visible boolean NOT NULL DEFAULT true;
-- Links to files kept elsewhere (for example a shared folder). Uploads arrive once file storage is chosen.
CREATE TABLE client_documents (
  id bigserial PRIMARY KEY,
  client_id bigint NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  project_id bigint REFERENCES projects(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 150),
  url text NOT NULL CHECK (url ~ '^https://' AND char_length(url) <= 500),
  description text CHECK (description IS NULL OR char_length(description) <= 500),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX client_documents_client_idx ON client_documents (client_id);
CREATE TABLE support_tickets (
  id bigserial PRIMARY KEY,
  client_id bigint NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  project_id bigint REFERENCES projects(id) ON DELETE SET NULL,
  subject text NOT NULL CHECK (char_length(subject) BETWEEN 3 AND 150),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','waiting_on_client','resolved','closed')),
  assigned_to uuid REFERENCES users(id) ON DELETE SET NULL,
  resolution_notes text CHECK (resolution_notes IS NULL OR char_length(resolution_notes) <= 2000),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE INDEX tickets_client_idx ON support_tickets (client_id, created_at DESC);
CREATE INDEX tickets_status_idx ON support_tickets (status);
CREATE TABLE ticket_messages (
  id bigserial PRIMARY KEY,
  ticket_id bigint NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  author_type text NOT NULL CHECK (author_type IN ('client','staff')),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 4000),
  is_internal boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT (is_internal AND author_type = 'client'))
);
CREATE INDEX ticket_messages_ticket_idx ON ticket_messages (ticket_id, created_at);
