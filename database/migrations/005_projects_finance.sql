-- Milestone 5: projects, tasks, proposals, invoices, payments, expenses. All money is stored as integer paise (INR).
CREATE TABLE number_sequences (
  key text PRIMARY KEY,
  prefix text NOT NULL,
  pad int NOT NULL DEFAULT 4,
  next_value bigint NOT NULL DEFAULT 1
);
INSERT INTO number_sequences (key, prefix) VALUES ('invoice','INV-'),('proposal','PRO-'),('receipt','RCT-');

INSERT INTO permissions (key) VALUES ('proposals.read'),('proposals.write');
INSERT INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.key = 'founder' AND p.key IN ('proposals.read','proposals.write');
INSERT INTO role_permissions (role_id, permission_id)
  SELECT r.id, p.id FROM (VALUES
    ('department_manager','proposals.read'),('department_manager','proposals.write'),
    ('sales','proposals.read'),('sales','proposals.write'),('finance','proposals.read')
  ) AS m(role_key, perm_key) JOIN roles r ON r.key = m.role_key JOIN permissions p ON p.key = m.perm_key;

CREATE TABLE projects (
  id bigserial PRIMARY KEY,
  client_id bigint NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 150),
  description text CHECK (description IS NULL OR char_length(description) <= 2000),
  status text NOT NULL DEFAULT 'planning' CHECK (status IN ('planning','active','on_hold','completed','cancelled')),
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
  start_date date,
  due_date date,
  owner_id uuid REFERENCES users(id) ON DELETE SET NULL,
  internal_notes text CHECK (internal_notes IS NULL OR char_length(internal_notes) <= 4000),
  completed_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (start_date IS NULL OR due_date IS NULL OR due_date >= start_date)
);
CREATE INDEX projects_client_idx ON projects (client_id);
CREATE INDEX projects_status_idx ON projects (status) WHERE archived_at IS NULL;
CREATE TABLE project_milestones (
  id bigserial PRIMARY KEY,
  project_id bigint NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 150),
  description text CHECK (description IS NULL OR char_length(description) <= 1000),
  due_date date,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done')),
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX milestones_project_idx ON project_milestones (project_id);
CREATE TABLE tasks (
  id bigserial PRIMARY KEY,
  project_id bigint NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  milestone_id bigint REFERENCES project_milestones(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 200),
  description text CHECK (description IS NULL OR char_length(description) <= 2000),
  status text NOT NULL DEFAULT 'todo' CHECK (status IN ('todo','in_progress','done')),
  priority text NOT NULL DEFAULT 'medium' CHECK (priority IN ('low','medium','high')),
  assignee_id uuid REFERENCES users(id) ON DELETE SET NULL,
  due_date date,
  completed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX tasks_project_idx ON tasks (project_id);
CREATE INDEX tasks_assignee_idx ON tasks (assignee_id) WHERE status <> 'done';

CREATE TABLE proposals (
  id bigserial PRIMARY KEY,
  number text NOT NULL UNIQUE,
  client_id bigint NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 150),
  scope text CHECK (scope IS NULL OR char_length(scope) <= 4000),
  amount_paise bigint CHECK (amount_paise IS NULL OR amount_paise >= 0),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','sent','accepted','rejected')),
  valid_until date,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX proposals_client_idx ON proposals (client_id);

CREATE TABLE invoices (
  id bigserial PRIMARY KEY,
  number text UNIQUE,                       -- assigned when issued, so drafts never burn a number
  client_id bigint NOT NULL REFERENCES clients(id) ON DELETE RESTRICT,
  project_id bigint REFERENCES projects(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','issued','void')),
  issue_date date,
  due_date date,
  subtotal_paise bigint NOT NULL DEFAULT 0 CHECK (subtotal_paise >= 0),
  discount_paise bigint NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  tax_label text CHECK (tax_label IS NULL OR char_length(tax_label) <= 30),
  tax_rate_bp int CHECK (tax_rate_bp IS NULL OR tax_rate_bp BETWEEN 0 AND 10000),
  tax_paise bigint NOT NULL DEFAULT 0 CHECK (tax_paise >= 0),
  total_paise bigint NOT NULL DEFAULT 0 CHECK (total_paise >= 0),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 1000),
  void_reason text,
  voided_at timestamptz,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status = 'draft' OR number IS NOT NULL),
  CHECK (discount_paise <= subtotal_paise),
  CHECK (total_paise = subtotal_paise - discount_paise + tax_paise)
);
CREATE INDEX invoices_client_idx ON invoices (client_id);
CREATE INDEX invoices_status_idx ON invoices (status, due_date);
CREATE TABLE invoice_items (
  id bigserial PRIMARY KEY,
  invoice_id bigint NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  position int NOT NULL,
  description text NOT NULL CHECK (char_length(description) BETWEEN 1 AND 300),
  quantity_x100 int NOT NULL CHECK (quantity_x100 > 0 AND quantity_x100 <= 100000),
  unit_price_paise bigint NOT NULL CHECK (unit_price_paise >= 0 AND unit_price_paise <= 10000000000),
  line_total_paise bigint NOT NULL CHECK (line_total_paise >= 0)
);
CREATE INDEX invoice_items_invoice_idx ON invoice_items (invoice_id);
CREATE TABLE payments (
  id bigserial PRIMARY KEY,
  invoice_id bigint NOT NULL REFERENCES invoices(id) ON DELETE RESTRICT,
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  paid_on date NOT NULL,
  method text NOT NULL CHECK (method IN ('cash','upi','bank_transfer','card','cheque','other')),
  reference text CHECK (reference IS NULL OR char_length(reference) <= 100),
  notes text CHECK (notes IS NULL OR char_length(notes) <= 500),
  receipt_number text NOT NULL UNIQUE,
  recorded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  voided_at timestamptz,
  void_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX payments_invoice_idx ON payments (invoice_id);
CREATE INDEX payments_paid_on_idx ON payments (paid_on) WHERE voided_at IS NULL;
CREATE TABLE expenses (
  id bigserial PRIMARY KEY,
  category text NOT NULL CHECK (category IN ('hosting','domains','software','marketing','salaries','contractors','equipment','travel','office','taxes_fees','other')),
  amount_paise bigint NOT NULL CHECK (amount_paise > 0),
  expense_date date NOT NULL,
  vendor text CHECK (vendor IS NULL OR char_length(vendor) <= 150),
  description text CHECK (description IS NULL OR char_length(description) <= 500),
  payment_status text NOT NULL DEFAULT 'paid' CHECK (payment_status IN ('paid','unpaid')),
  recorded_by uuid REFERENCES users(id) ON DELETE SET NULL,
  voided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX expenses_date_idx ON expenses (expense_date) WHERE voided_at IS NULL;
