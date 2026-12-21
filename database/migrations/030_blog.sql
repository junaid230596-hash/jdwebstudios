-- Additive only: blog posts. "live" is what visitors see; the working copy can be edited without changing it.
CREATE TABLE blog_posts (
  id              bigserial PRIMARY KEY,
  slug            text NOT NULL UNIQUE CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND char_length(slug) <= 80),
  title           text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 150),
  excerpt         text NOT NULL DEFAULT '' CHECK (char_length(excerpt) <= 300),
  body_md         text NOT NULL DEFAULT '' CHECK (char_length(body_md) <= 50000),
  category        text NOT NULL DEFAULT 'General' CHECK (char_length(category) BETWEEN 2 AND 40),
  tags            text[] NOT NULL DEFAULT '{}',
  author_name     text NOT NULL DEFAULT 'JD Web Studios' CHECK (char_length(author_name) BETWEEN 2 AND 80),
  featured_image  text CHECK (featured_image IS NULL OR featured_image ~ '^(https://|assets/)'),
  featured_alt    text CHECK (featured_alt IS NULL OR char_length(featured_alt) <= 150),
  seo_title       text CHECK (seo_title IS NULL OR char_length(seo_title) <= 70),
  seo_description text CHECK (seo_description IS NULL OR char_length(seo_description) <= 170),
  ai_assisted     boolean NOT NULL DEFAULT false,
  status          text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','scheduled','published','archived')),
  publish_at      timestamptz,
  live            jsonb,
  scheduled       jsonb,
  published_at    timestamptz,
  created_by      uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at      timestamptz NOT NULL DEFAULT now(),
  created_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX blog_posts_status_idx ON blog_posts (status, publish_at);
