-- Additive only: link a restricted document to a person, and monthly performance reviews.
ALTER TABLE documents ADD COLUMN workforce_profile_id bigint REFERENCES workforce_profiles(id) ON DELETE SET NULL;
CREATE INDEX documents_person_idx ON documents (workforce_profile_id) WHERE workforce_profile_id IS NOT NULL;
CREATE TABLE performance_reviews (
  id                   bigserial PRIMARY KEY,
  workforce_profile_id bigint NOT NULL REFERENCES workforce_profiles(id) ON DELETE CASCADE,
  period               date NOT NULL CHECK (extract(day FROM period) = 1),
  rating               int NOT NULL CHECK (rating BETWEEN 1 AND 5),
  notes                text CHECK (notes IS NULL OR char_length(notes) <= 1500),
  reviewed_by          uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workforce_profile_id, period)
);
