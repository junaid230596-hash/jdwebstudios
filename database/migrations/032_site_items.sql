-- Additive only: services and portfolio projects. "live" is what visitors see; "data" is the working copy.
CREATE TABLE site_items (
  id           bigserial PRIMARY KEY,
  kind         text NOT NULL CHECK (kind IN ('service','project')),
  slug         text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 60),
  data         jsonb NOT NULL,
  live         jsonb,
  status       text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  sort_order   int NOT NULL DEFAULT 100,
  published_at timestamptz,
  updated_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  created_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, slug)
);
