-- Additive only: contracts per client. The signed copy is stored as an https link, not a file.
CREATE TABLE contracts (
  id           bigserial PRIMARY KEY,
  client_id    bigint NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  title        text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 150),
  status       text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','expired','terminated')),
  start_date   date,
  end_date     date,
  value_paise  bigint CHECK (value_paise IS NULL OR value_paise >= 0),
  signed_url   text CHECK (signed_url IS NULL OR (signed_url ~ '^https://' AND char_length(signed_url) <= 500)),
  notes        text CHECK (notes IS NULL OR char_length(notes) <= 1000),
  created_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date IS NULL OR start_date IS NULL OR end_date >= start_date)
);
CREATE INDEX contracts_client_idx ON contracts (client_id);
