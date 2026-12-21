-- Additive only: an agreed budget per project, and leave requests.
ALTER TABLE projects ADD COLUMN budget_paise bigint CHECK (budget_paise IS NULL OR budget_paise >= 0);
CREATE TABLE leave_requests (
  id                   bigserial PRIMARY KEY,
  workforce_profile_id bigint NOT NULL REFERENCES workforce_profiles(id) ON DELETE CASCADE,
  from_date            date NOT NULL,
  to_date              date NOT NULL,
  reason               text CHECK (reason IS NULL OR char_length(reason) <= 300),
  status               text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  decided_by           uuid REFERENCES users(id) ON DELETE SET NULL,
  decided_at           timestamptz,
  created_at           timestamptz NOT NULL DEFAULT now(),
  CHECK (to_date >= from_date AND to_date - from_date <= 60)
);
CREATE INDEX leave_requests_status_idx ON leave_requests (status, from_date);
