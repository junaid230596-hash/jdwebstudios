-- Additive only: an optional image library. Off unless MEDIA_LIBRARY_ENABLED is set.
CREATE TABLE media_files (
  id          bigserial PRIMARY KEY,
  filename    text NOT NULL UNIQUE CHECK (filename ~ '^[a-z0-9][a-z0-9\-]*\.(png|jpg|gif|webp)$'),
  title       text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 80),
  mime        text NOT NULL CHECK (mime IN ('image/png','image/jpeg','image/gif','image/webp')),
  size_bytes  int NOT NULL CHECK (size_bytes BETWEEN 1 AND 1000000),
  alt         text NOT NULL DEFAULT '' CHECK (char_length(alt) <= 150),
  folder      text NOT NULL DEFAULT '' CHECK (char_length(folder) <= 30),
  data        bytea NOT NULL,
  created_by  uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE blog_posts DROP CONSTRAINT blog_posts_featured_image_check;
ALTER TABLE blog_posts ADD CONSTRAINT blog_posts_featured_image_check CHECK (featured_image IS NULL OR featured_image ~ '^(https://|assets/|media/)');
