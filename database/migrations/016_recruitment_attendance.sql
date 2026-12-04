-- Migration 016: Recruitment, onboarding and staff attendance (HQ). ADDITIVE ONLY: new tables and permissions; nothing existing changes.
-- Personal data here (candidates, attendance) is founder-only, except that each staff member can record and see their OWN attendance.
-- No salary, ID numbers, bank details or documents are stored. Hiring creates a PLANNED workforce profile, never a login or system access.
CREATE TABLE recruit_openings (
  id            bigserial PRIMARY KEY,
  title         text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 120),
  department_id bigint REFERENCES org_departments(id) ON DELETE SET NULL,
  position_id   bigint REFERENCES job_positions(id) ON DELETE SET NULL,
  status        text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','open','on_hold','filled','closed')),
  headcount     int NOT NULL DEFAULT 1 CHECK (headcount BETWEEN 1 AND 50),
  description   text CHECK (description IS NULL OR char_length(description) <= 2000),
  created_by    uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE recruit_candidates (
  id                   bigserial PRIMARY KEY,
  opening_id           bigint NOT NULL REFERENCES recruit_openings(id) ON DELETE RESTRICT,
  full_name            text NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 120),
  email                text NOT NULL CHECK (char_length(email) <= 254),
  phone                text CHECK (phone IS NULL OR char_length(phone) <= 30),
  source               text CHECK (source IS NULL OR char_length(source) <= 60),
  stage                text NOT NULL DEFAULT 'applied' CHECK (stage IN ('applied','screening','interview','offer','hired','rejected','withdrawn')),
  notes                text CHECK (notes IS NULL OR char_length(notes) <= 1000),
  consent_recorded     boolean NOT NULL DEFAULT false, -- the person agreed that we keep their details for this opening
  workforce_profile_id bigint REFERENCES workforce_profiles(id) ON DELETE SET NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX recruit_candidates_dup_uq ON recruit_candidates (opening_id, lower(email));
CREATE INDEX recruit_candidates_stage_idx ON recruit_candidates (opening_id, stage);
CREATE TABLE recruit_stage_events (
  id           bigserial PRIMARY KEY,
  candidate_id bigint NOT NULL REFERENCES recruit_candidates(id) ON DELETE CASCADE,
  from_stage   text,
  to_stage     text NOT NULL,
  note         text CHECK (note IS NULL OR char_length(note) <= 300),
  changed_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE onboarding_items (
  id                   bigserial PRIMARY KEY,
  workforce_profile_id bigint NOT NULL REFERENCES workforce_profiles(id) ON DELETE CASCADE,
  title                text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 150),
  is_done              boolean NOT NULL DEFAULT false,
  done_at              timestamptz,
  done_by              uuid REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX onboarding_profile_idx ON onboarding_items (workforce_profile_id);
CREATE TABLE attendance_records (
  id                   bigserial PRIMARY KEY,
  workforce_profile_id bigint NOT NULL REFERENCES workforce_profiles(id) ON DELETE CASCADE,
  work_date            date NOT NULL,
  status               text NOT NULL CHECK (status IN ('present','remote','half_day','leave','absent','holiday')),
  check_in             timestamptz,
  check_out            timestamptz,
  note                 text CHECK (note IS NULL OR char_length(note) <= 200),
  source               text NOT NULL DEFAULT 'manager' CHECK (source IN ('self','manager')),
  recorded_by          uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workforce_profile_id, work_date),
  CHECK (check_in IS NULL OR check_out IS NULL OR check_out >= check_in)
);
INSERT INTO permissions (key) VALUES ('recruitment.read'), ('recruitment.manage'), ('attendance.self'), ('attendance.manage') ON CONFLICT (key) DO NOTHING;
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
  WHERE r.key = 'founder' AND p.key IN ('recruitment.read','recruitment.manage','attendance.self','attendance.manage') ON CONFLICT DO NOTHING;
INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r CROSS JOIN permissions p
  WHERE r.key <> 'founder' AND p.key = 'attendance.self' ON CONFLICT DO NOTHING;
