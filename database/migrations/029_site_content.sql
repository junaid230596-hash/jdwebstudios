-- Additive only: versioned website content that JD Central publishes to the public site at build time.
CREATE TABLE site_content (
  key               text PRIMARY KEY CHECK (key IN ('settings','navigation','footer','redirects')),
  draft             jsonb,
  published         jsonb,
  published_version int NOT NULL DEFAULT 0,
  updated_by        uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at        timestamptz NOT NULL DEFAULT now(),
  published_at      timestamptz
);
CREATE TABLE site_content_versions (
  id         bigserial PRIMARY KEY,
  key        text NOT NULL REFERENCES site_content(key),
  version    int NOT NULL,
  data       jsonb NOT NULL,
  note       text CHECK (note IS NULL OR char_length(note) <= 200),
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (key, version)
);
CREATE TABLE site_publish_log (
  id            bigserial PRIMARY KEY,
  user_id       uuid REFERENCES users(id) ON DELETE SET NULL,
  action        text NOT NULL,
  content_key   text NOT NULL,
  version       int,
  deploy_status text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now()
);
INSERT INTO site_content (key) VALUES ('settings'), ('navigation'), ('footer'), ('redirects');
