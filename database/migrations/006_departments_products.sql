-- Milestone 6: departments (divisions), recurring services, products, restricted product reporting.
CREATE TABLE divisions (
  id serial PRIMARY KEY,
  key text NOT NULL UNIQUE CHECK (key ~ '^[a-z0-9-]{2,40}$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  description text CHECK (description IS NULL OR char_length(description) <= 500),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
-- The three service departments named in the company plan. Edit or deactivate them in JD Central.
INSERT INTO divisions (key, name, description) VALUES
  ('web', 'Web Development', 'Business websites, landing pages, e-commerce, redesigns, maintenance and custom web apps.'),
  ('ai', 'AI and Automation', 'Chatbots, support automation, AI integrations and workflow automation.'),
  ('marketing', 'Digital Marketing', 'SEO, local SEO, content, analytics, social media and conversion work.');
CREATE TABLE division_members (
  division_id int NOT NULL REFERENCES divisions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (division_id, user_id)
);
ALTER TABLE leads ADD COLUMN division_id int REFERENCES divisions(id) ON DELETE SET NULL;
ALTER TABLE projects ADD COLUMN division_id int REFERENCES divisions(id) ON DELETE SET NULL;
ALTER TABLE invoices ADD COLUMN division_id int REFERENCES divisions(id) ON DELETE SET NULL;
ALTER TABLE expenses ADD COLUMN division_id int REFERENCES divisions(id) ON DELETE SET NULL;
CREATE INDEX leads_division_idx ON leads (division_id);
CREATE INDEX projects_division_idx ON projects (division_id);
CREATE INDEX invoices_division_idx ON invoices (division_id);
CREATE INDEX expenses_division_idx ON expenses (division_id) WHERE voided_at IS NULL;

CREATE TABLE recurring_services (
  id bigserial PRIMARY KEY,
  client_id bigint NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  division_id int REFERENCES divisions(id) ON DELETE SET NULL,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 150),
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  billing_interval text NOT NULL CHECK (billing_interval IN ('monthly','yearly')),
  start_date date NOT NULL,
  end_date date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','ended')),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 1000),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date IS NULL OR end_date >= start_date)
);
CREATE INDEX recurring_client_idx ON recurring_services (client_id);

CREATE TABLE products (
  id serial PRIMARY KEY,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 80),
  slug text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9-]{2,60}$'),
  brand text NOT NULL CHECK (char_length(brand) BETWEEN 2 AND 80),
  description text CHECK (description IS NULL OR char_length(description) <= 1000),
  status text NOT NULL DEFAULT 'in_development' CHECK (status IN ('concept','in_development','beta','live','retired')),
  website_url text CHECK (website_url IS NULL OR website_url ~ '^https://'),
  app_url text CHECK (app_url IS NULL OR app_url ~ '^https://'),
  division_id int REFERENCES divisions(id) ON DELETE SET NULL,
  release_version text CHECK (release_version IS NULL OR char_length(release_version) <= 30),
  internal_notes text CHECK (internal_notes IS NULL OR char_length(internal_notes) <= 4000),
  is_public boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
-- Blinxot is the first planned product. It is NOT launched, so it starts as in_development and unlisted.
INSERT INTO products (name, slug, brand, description, status, is_public)
  VALUES ('Blinxot', 'blinxot', 'Blinxot', 'Planned business and work-management platform. In development and not yet publicly launched.', 'in_development', false);

-- Restricted reporting: a product may push a few aggregate numbers using its own revocable key. No customer data.
CREATE TABLE product_integrations (
  id serial PRIMARY KEY,
  product_id int NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  key_prefix text NOT NULL UNIQUE,
  key_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  revoked_at timestamptz
);
CREATE UNIQUE INDEX product_one_active_key ON product_integrations (product_id) WHERE revoked_at IS NULL;
CREATE TABLE product_metrics (
  product_id int NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  metric_date date NOT NULL,
  total_accounts int CHECK (total_accounts IS NULL OR total_accounts >= 0),
  active_accounts int CHECK (active_accounts IS NULL OR active_accounts >= 0),
  paid_accounts int CHECK (paid_accounts IS NULL OR paid_accounts >= 0),
  mrr_paise bigint CHECK (mrr_paise IS NULL OR mrr_paise >= 0),
  reported_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (product_id, metric_date),
  CHECK (active_accounts IS NULL OR total_accounts IS NULL OR active_accounts <= total_accounts),
  CHECK (paid_accounts IS NULL OR total_accounts IS NULL OR paid_accounts <= total_accounts)
);
