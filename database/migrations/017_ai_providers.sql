-- Migration 017: AI provider settings (HQ). ADDITIVE ONLY: one new table, one new permission, three seeded rows (all disabled, no key).
-- API keys are stored ENCRYPTED (AES-256-GCM, key from the server environment) and are never returned by any API.
-- Nothing in JD Central calls an AI provider yet. This only holds the configuration the AI workforce will need later.
CREATE TABLE ai_provider_settings (
  provider            text PRIMARY KEY CHECK (provider IN ('openai','anthropic','other')),
  display_name        text NOT NULL CHECK (char_length(display_name) BETWEEN 2 AND 60),
  enabled             boolean NOT NULL DEFAULT false,
  default_model       text CHECK (default_model IS NULL OR default_model ~ '^[A-Za-z0-9._:/-]{2,100}$'),
  monthly_limit_paise bigint CHECK (monthly_limit_paise IS NULL OR monthly_limit_paise >= 0),
  api_key_enc         text,
  key_last4           text CHECK (key_last4 IS NULL OR char_length(key_last4) = 4),
  key_updated_at      timestamptz,
  updated_by          uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at          timestamptz NOT NULL DEFAULT now(),
  CHECK (NOT enabled OR api_key_enc IS NOT NULL) -- a provider cannot be switched on without a key
);
INSERT INTO ai_provider_settings (provider, display_name) VALUES ('openai','OpenAI (ChatGPT)'), ('anthropic','Anthropic (Claude)'), ('other','Other provider') ON CONFLICT DO NOTHING;
INSERT INTO permissions (key) VALUES ('ai_providers.manage') ON CONFLICT (key) DO NOTHING;
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.key = 'founder' AND p.key = 'ai_providers.manage' ON CONFLICT DO NOTHING;
