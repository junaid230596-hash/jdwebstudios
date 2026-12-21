-- Additive only: help articles. Nothing is visible to clients until someone with content.manage publishes it.
CREATE TABLE kb_articles (
  id           bigserial PRIMARY KEY,
  title        text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 150),
  body         text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 8000),
  status       text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published')),
  created_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  published_by uuid REFERENCES users(id) ON DELETE SET NULL,
  published_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX kb_status_idx ON kb_articles (status, updated_at DESC);
