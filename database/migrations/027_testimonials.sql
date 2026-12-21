-- Additive only: one testimonial per client. Nothing is public until someone approves it.
CREATE TABLE testimonials (
  id           bigserial PRIMARY KEY,
  client_id    bigint NOT NULL UNIQUE REFERENCES clients(id) ON DELETE CASCADE,
  author_name  text NOT NULL CHECK (char_length(author_name) BETWEEN 2 AND 80),
  author_role  text CHECK (author_role IS NULL OR char_length(author_role) <= 100),
  body         text NOT NULL CHECK (char_length(body) BETWEEN 20 AND 600),
  status       text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  decided_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  decided_at   timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
