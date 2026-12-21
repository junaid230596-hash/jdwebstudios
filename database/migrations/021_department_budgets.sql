-- Additive only: one budget per department per month. Goals reuse strategic_goals.
CREATE TABLE department_budgets (
  division_id  int NOT NULL REFERENCES divisions(id) ON DELETE CASCADE,
  month        date NOT NULL CHECK (extract(day FROM month) = 1),
  amount_paise bigint NOT NULL CHECK (amount_paise >= 0),
  updated_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (division_id, month)
);
