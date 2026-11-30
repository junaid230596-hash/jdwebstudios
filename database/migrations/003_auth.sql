-- Milestone 3: users, roles, permissions, sessions, password resets, audit log.
CREATE TABLE roles (
  id serial PRIMARY KEY,
  key text NOT NULL UNIQUE,
  name text NOT NULL
);
CREATE TABLE permissions (
  id serial PRIMARY KEY,
  key text NOT NULL UNIQUE
);
CREATE TABLE role_permissions (
  role_id int NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id int NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);
CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL CHECK (email = lower(email) AND char_length(email) <= 254),
  password_hash text NOT NULL,
  full_name text NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 100),
  user_type text NOT NULL CHECK (user_type IN ('internal','client')),
  is_active boolean NOT NULL DEFAULT true,
  email_verified_at timestamptz,
  failed_attempts int NOT NULL DEFAULT 0,
  locked_until timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX users_email_key ON users (email);
CREATE TABLE user_roles (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role_id int NOT NULL REFERENCES roles(id) ON DELETE RESTRICT,
  PRIMARY KEY (user_id, role_id)
);
CREATE TABLE sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  ip text,
  user_agent text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX sessions_user_idx ON sessions (user_id);
CREATE TABLE password_reset_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash text NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE audit_logs (
  id bigserial PRIMARY KEY,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  action text NOT NULL,
  entity text,
  entity_id text,
  ip text,
  meta jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_logs_created_idx ON audit_logs (created_at DESC);
CREATE INDEX audit_logs_user_idx ON audit_logs (user_id);

-- Reference data (not credentials)
INSERT INTO roles (key, name) VALUES
  ('founder','Founder / super administrator'),
  ('department_manager','Department manager'),
  ('sales','Sales staff'),
  ('project_member','Project team member'),
  ('finance','Finance staff'),
  ('support','Support staff');
INSERT INTO permissions (key) VALUES
  ('users.manage'),('audit.read'),('leads.read'),('leads.write'),('leads.export'),
  ('clients.read'),('clients.write'),('projects.read'),('projects.write'),
  ('finance.read'),('finance.write'),('support.read'),('support.write'),
  ('departments.manage'),('products.manage'),('reports.read'),('content.manage');
INSERT INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.key = 'founder';
INSERT INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM (VALUES
    ('department_manager','leads.read'),('department_manager','leads.write'),('department_manager','clients.read'),
    ('department_manager','projects.read'),('department_manager','projects.write'),('department_manager','reports.read'),('department_manager','support.read'),
    ('sales','leads.read'),('sales','leads.write'),('sales','clients.read'),('sales','clients.write'),
    ('project_member','projects.read'),('project_member','projects.write'),('project_member','clients.read'),
    ('finance','finance.read'),('finance','finance.write'),('finance','clients.read'),('finance','reports.read'),
    ('support','support.read'),('support','support.write'),('support','clients.read')
  ) AS m(role_key, perm_key)
  JOIN roles r ON r.key = m.role_key JOIN permissions p ON p.key = m.perm_key;
