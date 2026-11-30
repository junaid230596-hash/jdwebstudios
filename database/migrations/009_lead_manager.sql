-- Migration 009: JD Web Studios Lead Manager (client workspaces, integrations, pipeline).
-- ADDITIVE ONLY: no existing table, column or row is changed. Everything is prefixed lm_ so the
-- Lead Manager can be separated into its own product later, and so it never mixes with the
-- agency CRM `leads` table (migrations 002/004) or with any Blinxot data.
-- Isolation is enforced in the database too: child rows carry workspace_id and use composite
-- foreign keys, so a lead can never point at another workspace's stage, and so on.

CREATE TABLE lm_workspaces (
  id bigserial PRIMARY KEY,
  client_id bigint REFERENCES clients(id) ON DELETE RESTRICT,
  kind text NOT NULL DEFAULT 'client' CHECK (kind IN ('client','internal')),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 150),
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]([a-z0-9-]{0,48}[a-z0-9])?$'),
  access_mode text NOT NULL DEFAULT 'same_domain' CHECK (access_mode IN ('same_domain','subdomain')),
  subdomain text CHECK (subdomain IS NULL OR subdomain ~ '^[a-z0-9]([a-z0-9-]{0,48}[a-z0-9])?$'),
  allowed_origins jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(allowed_origins) = 'array'),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','archived')),
  plan_key text NOT NULL DEFAULT 'agency_managed' CHECK (char_length(plan_key) <= 40),
  monthly_lead_limit int CHECK (monthly_lead_limit IS NULL OR monthly_lead_limit > 0),
  settings jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(settings) = 'object'),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'client' AND client_id IS NOT NULL) OR kind = 'internal'),
  CHECK (access_mode <> 'subdomain' OR subdomain IS NOT NULL)
);
CREATE UNIQUE INDEX lm_workspaces_slug_key ON lm_workspaces (slug);
CREATE UNIQUE INDEX lm_workspaces_subdomain_key ON lm_workspaces (subdomain) WHERE subdomain IS NOT NULL;
CREATE UNIQUE INDEX lm_workspaces_client_key ON lm_workspaces (client_id) WHERE kind = 'client';

-- Who may open a workspace. Client-portal users must belong to the workspace's own client (checked by the API).
CREATE TABLE lm_workspace_members (
  workspace_id bigint NOT NULL REFERENCES lm_workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner','manager','member','viewer')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);
CREATE INDEX lm_workspace_members_user_idx ON lm_workspace_members (user_id);

-- Pipeline stages are per workspace and editable. Default set is created by lm_seed_default_stages().
CREATE TABLE lm_stages (
  id bigserial PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES lm_workspaces(id) ON DELETE CASCADE,
  key text NOT NULL CHECK (key ~ '^[a-z0-9_]{2,40}$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 60),
  position int NOT NULL,
  is_won boolean NOT NULL DEFAULT false,
  is_lost boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  UNIQUE (workspace_id, key),
  UNIQUE (id, workspace_id),
  CHECK (NOT (is_won AND is_lost))
);

CREATE FUNCTION lm_seed_default_stages(ws bigint) RETURNS void AS $$
  INSERT INTO lm_stages (workspace_id, key, name, position, is_won, is_lost) VALUES
    (ws,'new','New',1,false,false),(ws,'contacted','Contacted',2,false,false),
    (ws,'interested','Interested',3,false,false),(ws,'qualified','Qualified',4,false,false),
    (ws,'proposal_sent','Proposal Sent',5,false,false),(ws,'negotiation','Negotiation',6,false,false),
    (ws,'won','Won',7,true,false),(ws,'lost','Lost',8,false,true)
  ON CONFLICT (workspace_id, key) DO NOTHING;
$$ LANGUAGE sql;

CREATE TABLE lm_custom_fields (
  id bigserial PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES lm_workspaces(id) ON DELETE CASCADE,
  key text NOT NULL CHECK (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 80),
  field_type text NOT NULL DEFAULT 'text' CHECK (field_type IN ('text','number','date','select','boolean')),
  options jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(options) = 'array'),
  is_required boolean NOT NULL DEFAULT false,
  position int NOT NULL DEFAULT 0,
  UNIQUE (workspace_id, key)
);

CREATE TABLE lm_leads (
  id bigserial PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES lm_workspaces(id) ON DELETE CASCADE,
  stage_id bigint NOT NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  email text CHECK (email IS NULL OR (email = lower(email) AND char_length(email) <= 254)),
  phone text CHECK (phone IS NULL OR char_length(phone) <= 20),
  company text CHECK (company IS NULL OR char_length(company) <= 150),
  website text CHECK (website IS NULL OR char_length(website) <= 300),
  message text CHECK (message IS NULL OR char_length(message) <= 4000),
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','api','embed_form','webhook','wordpress','import','jd_website','other')),
  source_detail text CHECK (source_detail IS NULL OR char_length(source_detail) <= 200),
  external_id text CHECK (external_id IS NULL OR char_length(external_id) <= 120),
  priority text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low','normal','high','urgent')),
  assigned_to uuid REFERENCES users(id) ON DELETE SET NULL,
  next_follow_up timestamptz,
  estimated_value numeric(12,2) CHECK (estimated_value IS NULL OR estimated_value >= 0),
  tags text[] NOT NULL DEFAULT '{}',
  custom jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(custom) = 'object'),
  consent boolean NOT NULL DEFAULT false,
  consent_text text CHECK (consent_text IS NULL OR char_length(consent_text) <= 500),
  consent_at timestamptz,
  dedupe_key text,
  duplicate_of bigint REFERENCES lm_leads(id) ON DELETE SET NULL,
  is_read boolean NOT NULL DEFAULT false,
  archived_at timestamptz,
  converted_client_id bigint REFERENCES clients(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, workspace_id),
  FOREIGN KEY (stage_id, workspace_id) REFERENCES lm_stages(id, workspace_id),
  CHECK (email IS NOT NULL OR phone IS NOT NULL)
);
-- A client's website retrying the same submission must not create a second lead.
CREATE UNIQUE INDEX lm_leads_external_key ON lm_leads (workspace_id, external_id) WHERE external_id IS NOT NULL;
CREATE INDEX lm_leads_workspace_created_idx ON lm_leads (workspace_id, created_at DESC);
CREATE INDEX lm_leads_stage_idx ON lm_leads (workspace_id, stage_id) WHERE archived_at IS NULL;
CREATE INDEX lm_leads_followup_idx ON lm_leads (workspace_id, next_follow_up) WHERE archived_at IS NULL AND next_follow_up IS NOT NULL;
CREATE INDEX lm_leads_dedupe_idx ON lm_leads (workspace_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX lm_leads_assigned_idx ON lm_leads (workspace_id, assigned_to);

CREATE TABLE lm_lead_activities (
  id bigserial PRIMARY KEY,
  workspace_id bigint NOT NULL,
  lead_id bigint NOT NULL,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  type text NOT NULL CHECK (type IN ('note','call','email','meeting','stage_change','assignment','follow_up','system')),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (lead_id, workspace_id) REFERENCES lm_leads(id, workspace_id) ON DELETE CASCADE
);
CREATE INDEX lm_lead_activities_lead_idx ON lm_lead_activities (lead_id, created_at DESC);

-- API credentials. The secret is shown once at creation; only its hash is stored. key_prefix is the public id.
CREATE TABLE lm_api_credentials (
  id bigserial PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES lm_workspaces(id) ON DELETE CASCADE,
  label text NOT NULL CHECK (char_length(label) BETWEEN 2 AND 80),
  key_prefix text NOT NULL CHECK (key_prefix ~ '^[a-z0-9_]{8,40}$'),
  secret_hash text NOT NULL,
  scopes jsonb NOT NULL DEFAULT '["leads:create"]'::jsonb CHECK (jsonb_typeof(scopes) = 'array'),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','revoked')),
  last_used_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (key_prefix),
  UNIQUE (id, workspace_id)
);
CREATE INDEX lm_api_credentials_ws_idx ON lm_api_credentials (workspace_id);

-- Outgoing webhooks. signing_secret_enc is encrypted by the API with a key from the environment, never plain text.
CREATE TABLE lm_webhooks (
  id bigserial PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES lm_workspaces(id) ON DELETE CASCADE,
  url text NOT NULL CHECK (url ~ '^https://' AND char_length(url) <= 500),
  events jsonb NOT NULL DEFAULT '["lead.created"]'::jsonb CHECK (jsonb_typeof(events) = 'array'),
  signing_secret_enc text NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  consecutive_failures int NOT NULL DEFAULT 0,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (id, workspace_id)
);
CREATE TABLE lm_webhook_deliveries (
  id bigserial PRIMARY KEY,
  workspace_id bigint NOT NULL,
  webhook_id bigint NOT NULL,
  event text NOT NULL,
  lead_id bigint,
  outcome text NOT NULL CHECK (outcome IN ('pending','delivered','failed')),
  http_status int,
  attempt int NOT NULL DEFAULT 1,
  error text CHECK (error IS NULL OR char_length(error) <= 300),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (webhook_id, workspace_id) REFERENCES lm_webhooks(id, workspace_id) ON DELETE CASCADE
);
CREATE INDEX lm_webhook_deliveries_hook_idx ON lm_webhook_deliveries (webhook_id, created_at DESC);

-- Integration activity log (what the client's website sent and what happened). IPs are stored hashed.
CREATE TABLE lm_integration_logs (
  id bigserial PRIMARY KEY,
  workspace_id bigint NOT NULL REFERENCES lm_workspaces(id) ON DELETE CASCADE,
  credential_id bigint,
  channel text NOT NULL CHECK (channel IN ('api','embed_form','webhook','wordpress','test','import')),
  outcome text NOT NULL CHECK (outcome IN ('accepted','duplicate','rejected','rate_limited','spam','error')),
  http_status int,
  reason text CHECK (reason IS NULL OR char_length(reason) <= 300),
  lead_id bigint,
  ip_hash text,
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (credential_id, workspace_id) REFERENCES lm_api_credentials(id, workspace_id) ON DELETE CASCADE
);
CREATE INDEX lm_integration_logs_ws_idx ON lm_integration_logs (workspace_id, created_at DESC);

-- Permissions: staff who manage workspaces vs staff who only work leads. Founder inherits everything.
INSERT INTO permissions (key) VALUES ('leadmanager.manage'),('leadmanager.read'),('leadmanager.export')
ON CONFLICT (key) DO NOTHING;
INSERT INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.key = 'founder'
ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM (VALUES ('sales','leadmanager.read'),('department_manager','leadmanager.read')) AS m(rk, pk)
  JOIN roles r ON r.key = m.rk JOIN permissions p ON p.key = m.pk
ON CONFLICT DO NOTHING;
