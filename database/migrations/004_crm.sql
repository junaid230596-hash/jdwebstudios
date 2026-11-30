-- Milestone 4: CRM (pipeline stages, leads upgrade, lead activities, clients).
CREATE TABLE pipeline_stages (
  id serial PRIMARY KEY,
  key text NOT NULL UNIQUE,
  name text NOT NULL,
  position int NOT NULL,
  is_won boolean NOT NULL DEFAULT false,
  is_lost boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true
);
INSERT INTO pipeline_stages (key, name, position, is_won, is_lost) VALUES
  ('new_lead','New lead',1,false,false),('contacted','Contacted',2,false,false),('qualified','Qualified',3,false,false),
  ('proposal_sent','Proposal sent',4,false,false),('negotiation','Negotiation',5,false,false),
  ('won','Won',6,true,false),('lost','Lost',7,false,true);

CREATE TABLE clients (
  id bigserial PRIMARY KEY,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 150),
  company text CHECK (company IS NULL OR char_length(company) <= 150),
  email text CHECK (email IS NULL OR char_length(email) <= 254),
  phone text CHECK (phone IS NULL OR char_length(phone) <= 20),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 2000),
  source_lead_id bigint REFERENCES leads(id) ON DELETE SET NULL,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX clients_name_idx ON clients (lower(name));
CREATE TABLE client_notes (
  id bigserial PRIMARY KEY,
  client_id bigint NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  type text NOT NULL DEFAULT 'note' CHECK (type IN ('note','call','email','whatsapp','meeting')),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX client_notes_client_idx ON client_notes (client_id, created_at DESC);

-- Leads: manual leads may have a short note and only a phone number, so two checks are relaxed (nothing is deleted).
ALTER TABLE leads DROP CONSTRAINT leads_message_check;
ALTER TABLE leads ADD CONSTRAINT leads_message_len CHECK (char_length(message) <= 2000);
ALTER TABLE leads ALTER COLUMN email DROP NOT NULL;
ALTER TABLE leads ADD CONSTRAINT leads_contact_present CHECK (email IS NOT NULL OR phone IS NOT NULL);
ALTER TABLE leads
  ADD COLUMN company text CHECK (company IS NULL OR char_length(company) <= 150),
  ADD COLUMN stage_id int REFERENCES pipeline_stages(id),
  ADD COLUMN estimated_value numeric(12,2) CHECK (estimated_value IS NULL OR estimated_value >= 0),
  ADD COLUMN next_follow_up date,
  ADD COLUMN assigned_to uuid REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN archived_at timestamptz,
  ADD COLUMN converted_client_id bigint REFERENCES clients(id) ON DELETE SET NULL,
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();
UPDATE leads SET stage_id = (SELECT id FROM pipeline_stages WHERE key = 'new_lead');
ALTER TABLE leads ALTER COLUMN stage_id SET NOT NULL;
-- leads.status (from migration 002) is deprecated: stage_id replaces it. Remove later, with a backup and approval.
CREATE INDEX leads_stage_idx ON leads (stage_id);
CREATE INDEX leads_follow_up_idx ON leads (next_follow_up) WHERE archived_at IS NULL;
CREATE INDEX leads_assigned_idx ON leads (assigned_to);

CREATE TABLE lead_activities (
  id bigserial PRIMARY KEY,
  lead_id bigint NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id) ON DELETE SET NULL,
  type text NOT NULL CHECK (type IN ('note','call','email','whatsapp','meeting','stage_change','system')),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX lead_activities_lead_idx ON lead_activities (lead_id, created_at DESC);
