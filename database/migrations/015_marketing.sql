-- Migration 015 (JD Central's own numbering, separate from Blinxot's): Marketing (HQ module). ADDITIVE ONLY.
-- Everything here is entered by hand. Nothing connects to an ad platform, social network or search engine, so no result is ever invented.
-- Lead numbers are counted from real rows in `leads` whose source equals a campaign's tracking source. Spend is the sum of real, non-voided
-- expenses the founder links to a campaign. Existing tables are not changed except one new nullable column on expenses.
CREATE TABLE marketing_campaigns (
  id               bigserial PRIMARY KEY,
  name             text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  business_unit_id bigint REFERENCES business_units(id) ON DELETE RESTRICT,
  channel          text NOT NULL CHECK (channel IN ('organic_social','paid_social','search_ads','seo','email','referral','events','content','other')),
  status           text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','active','paused','completed','cancelled')),
  start_date       date,
  end_date         date,
  budget_paise     bigint CHECK (budget_paise IS NULL OR budget_paise >= 0),
  tracking_source  text CHECK (tracking_source IS NULL OR tracking_source ~ '^[a-z0-9_/-]{2,60}$'),
  notes            text CHECK (notes IS NULL OR char_length(notes) <= 1000),
  created_by       uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CHECK (start_date IS NULL OR end_date IS NULL OR end_date >= start_date)
);
CREATE UNIQUE INDEX marketing_campaigns_source_uq ON marketing_campaigns (tracking_source) WHERE tracking_source IS NOT NULL;
ALTER TABLE expenses ADD COLUMN campaign_id bigint REFERENCES marketing_campaigns(id) ON DELETE SET NULL;
CREATE INDEX expenses_campaign_idx ON expenses (campaign_id) WHERE campaign_id IS NOT NULL;
CREATE TABLE marketing_content (
  id           bigserial PRIMARY KEY,
  title        text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 150),
  channel      text NOT NULL CHECK (channel IN ('instagram','linkedin','facebook','x','youtube','blog','email','website','other')),
  planned_date date NOT NULL,
  status       text NOT NULL DEFAULT 'idea' CHECK (status IN ('idea','drafting','ready','published','cancelled')),
  campaign_id  bigint REFERENCES marketing_campaigns(id) ON DELETE SET NULL,
  owner_id     uuid REFERENCES users(id) ON DELETE SET NULL,
  url          text CHECK (url IS NULL OR (char_length(url) <= 300 AND url ~* '^https?://')),
  notes        text CHECK (notes IS NULL OR char_length(notes) <= 1000),
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX marketing_content_date_idx ON marketing_content (planned_date);
CREATE TABLE marketing_seo_entries (
  id          bigserial PRIMARY KEY,
  keyword     text NOT NULL CHECK (char_length(keyword) BETWEEN 2 AND 120),
  page_url    text CHECK (page_url IS NULL OR (char_length(page_url) <= 300 AND page_url ~* '^https?://')),
  position    numeric(5,1) NOT NULL CHECK (position >= 1 AND position <= 1000),
  recorded_on date NOT NULL,
  note        text CHECK (note IS NULL OR char_length(note) <= 300),
  recorded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX marketing_seo_kw_idx ON marketing_seo_entries (lower(keyword), recorded_on DESC);
INSERT INTO permissions (key) VALUES ('marketing.read'), ('marketing.manage') ON CONFLICT (key) DO NOTHING;
INSERT INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.key = 'founder' AND p.key IN ('marketing.read','marketing.manage') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.key IN ('sales','department_manager') AND p.key = 'marketing.read' ON CONFLICT DO NOTHING;
