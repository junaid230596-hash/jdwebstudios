-- JD Group operating model. Additive only: preserves the existing service divisions,
-- CRM, products, clients, finance and user records.
CREATE TABLE organizations (
  id bigserial PRIMARY KEY,
  key text NOT NULL UNIQUE CHECK (key ~ '^[a-z0-9-]{2,50}$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  organization_type text NOT NULL DEFAULT 'parent' CHECK (organization_type IN ('parent','subsidiary','brand')),
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE business_units (
  id bigserial PRIMARY KEY,
  organization_id bigint NOT NULL REFERENCES organizations(id) ON DELETE RESTRICT,
  key text NOT NULL UNIQUE CHECK (key ~ '^[a-z0-9-]{2,50}$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  unit_type text NOT NULL CHECK (unit_type IN ('agency','saas_product','shared_services','other')),
  website_url text CHECK (website_url IS NULL OR website_url ~ '^https://'),
  description text,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('planned','active','paused','retired')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE org_departments (
  id bigserial PRIMARY KEY,
  business_unit_id bigint REFERENCES business_units(id) ON DELETE RESTRICT,
  key text NOT NULL UNIQUE CHECK (key ~ '^[a-z0-9-]{2,60}$'),
  name text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 100),
  description text,
  department_scope text NOT NULL CHECK (department_scope IN ('group','agency','blinxot')),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE job_positions (
  id bigserial PRIMARY KEY,
  department_id bigint NOT NULL REFERENCES org_departments(id) ON DELETE RESTRICT,
  key text NOT NULL UNIQUE CHECK (key ~ '^[a-z0-9-]{2,80}$'),
  title text NOT NULL CHECK (char_length(title) BETWEEN 2 AND 120),
  reports_to_position_id bigint REFERENCES job_positions(id) ON DELETE SET NULL,
  position_type text NOT NULL DEFAULT 'functional' CHECK (position_type IN ('executive','manager','specialist','functional')),
  responsibilities text NOT NULL,
  decision_scope text,
  is_founder_reserved boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE workforce_profiles (
  id bigserial PRIMARY KEY,
  user_id uuid UNIQUE REFERENCES users(id) ON DELETE SET NULL,
  position_id bigint REFERENCES job_positions(id) ON DELETE SET NULL,
  worker_type text NOT NULL CHECK (worker_type IN ('human','ai')),
  display_name text NOT NULL CHECK (char_length(display_name) BETWEEN 2 AND 120),
  provider text CHECK (provider IS NULL OR char_length(provider) <= 80),
  model_name text CHECK (model_name IS NULL OR char_length(model_name) <= 120),
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','active','inactive')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((worker_type = 'human' AND provider IS NULL AND model_name IS NULL) OR worker_type = 'ai')
);

CREATE TABLE reporting_relationships (
  id bigserial PRIMARY KEY,
  workforce_profile_id bigint NOT NULL REFERENCES workforce_profiles(id) ON DELETE CASCADE,
  manager_profile_id bigint NOT NULL REFERENCES workforce_profiles(id) ON DELETE RESTRICT,
  starts_at date NOT NULL DEFAULT CURRENT_DATE,
  ends_at date,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (workforce_profile_id <> manager_profile_id),
  CHECK (ends_at IS NULL OR ends_at >= starts_at)
);
CREATE INDEX reporting_relationships_current_idx ON reporting_relationships(workforce_profile_id) WHERE ends_at IS NULL;

CREATE TABLE ai_worker_assignments (
  id bigserial PRIMARY KEY,
  workforce_profile_id bigint NOT NULL REFERENCES workforce_profiles(id) ON DELETE CASCADE,
  business_unit_id bigint REFERENCES business_units(id) ON DELETE RESTRICT,
  department_id bigint REFERENCES org_departments(id) ON DELETE RESTRICT,
  assignment_name text NOT NULL CHECK (char_length(assignment_name) BETWEEN 2 AND 150),
  instruction_version text NOT NULL DEFAULT '1.0',
  allowed_actions jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(allowed_actions) = 'array'),
  restricted_actions jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(restricted_actions) = 'array'),
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','active','paused','retired')),
  approved_by uuid REFERENCES users(id) ON DELETE SET NULL,
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE strategic_goals (
  id bigserial PRIMARY KEY,
  business_unit_id bigint REFERENCES business_units(id) ON DELETE RESTRICT,
  department_id bigint REFERENCES org_departments(id) ON DELETE SET NULL,
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 180),
  description text,
  metric_key text,
  target_value numeric(18,2),
  current_value numeric(18,2),
  unit_label text,
  starts_on date,
  due_on date,
  status text NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','active','at_risk','completed','cancelled')),
  owner_profile_id bigint REFERENCES workforce_profiles(id) ON DELETE SET NULL,
  created_by uuid REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (due_on IS NULL OR starts_on IS NULL OR due_on >= starts_on)
);

CREATE TABLE approval_requests (
  id bigserial PRIMARY KEY,
  business_unit_id bigint REFERENCES business_units(id) ON DELETE RESTRICT,
  requested_by uuid REFERENCES users(id) ON DELETE SET NULL,
  assigned_to uuid REFERENCES users(id) ON DELETE SET NULL,
  request_type text NOT NULL CHECK (request_type IN ('spend','external_communication','publication','production_deploy','data_access','contract','strategy','other')),
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 180),
  details text NOT NULL,
  amount_paise bigint CHECK (amount_paise IS NULL OR amount_paise >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','cancelled')),
  decision_note text,
  decided_by uuid REFERENCES users(id) ON DELETE SET NULL,
  decided_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX approval_requests_pending_idx ON approval_requests(created_at DESC) WHERE status = 'pending';

CREATE TABLE department_reports (
  id bigserial PRIMARY KEY,
  department_id bigint NOT NULL REFERENCES org_departments(id) ON DELETE RESTRICT,
  reporting_period_start date NOT NULL,
  reporting_period_end date NOT NULL,
  submitted_by uuid REFERENCES users(id) ON DELETE SET NULL,
  summary text NOT NULL,
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(metrics) = 'object'),
  blockers jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(blockers) = 'array'),
  next_actions jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(next_actions) = 'array'),
  status text NOT NULL DEFAULT 'submitted' CHECK (status IN ('draft','submitted','reviewed','accepted')),
  reviewed_by uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (reporting_period_end >= reporting_period_start),
  UNIQUE (department_id, reporting_period_start, reporting_period_end)
);

-- Permission vocabulary for the future group-management API. Founder inherits all permissions.
INSERT INTO permissions(key) VALUES
  ('organization.manage'),('workforce.manage'),('workforce.read'),('approvals.manage'),
  ('goals.manage'),('group_reports.read'),('division_reports.read')
ON CONFLICT (key) DO NOTHING;
INSERT INTO role_permissions(role_id, permission_id)
SELECT r.id, p.id FROM roles r CROSS JOIN permissions p WHERE r.key = 'founder'
ON CONFLICT DO NOTHING;

INSERT INTO organizations(key, name, organization_type, description)
VALUES ('jd-web-studios', 'JD Web Studios', 'parent', 'Parent organization and central headquarters for its digital agency and software product operations.')
ON CONFLICT (key) DO NOTHING;

INSERT INTO business_units(organization_id, key, name, unit_type, website_url, description)
SELECT o.id, v.key, v.name, v.unit_type, v.website_url, v.description
FROM organizations o CROSS JOIN (VALUES
  ('agency', 'JD Web Studios Agency', 'agency', 'https://jdwebstudios.com/', 'Client services: websites, web applications, software, AI integrations and digital growth.'),
  ('blinxot', 'Blinxot', 'saas_product', 'https://blinxot.jdwebstudios.com/', 'SaaS product division for business and individual workflows.')
) AS v(key, name, unit_type, website_url, description)
WHERE o.key = 'jd-web-studios'
ON CONFLICT (key) DO NOTHING;

INSERT INTO org_departments(business_unit_id, key, name, description, department_scope)
SELECT NULL, v.key, v.name, v.description, 'group' FROM (VALUES
 ('executive-office','Executive Office','Group strategy, founder decisions and governance.'),
 ('group-operations','Group Operations','Operating cadence, cross-division coordination and process quality.'),
 ('group-technology','Group Technology','Architecture standards, infrastructure governance and security.'),
 ('group-finance','Finance','Budgets, bookkeeping, cash flow and financial reporting.'),
 ('group-marketing','Group Marketing','Parent brand, communications and shared marketing standards.'),
 ('group-revenue','Group Revenue','Revenue strategy, sales standards and partnerships.'),
 ('people-compliance','People and Compliance','Recruitment, agreements, records and compliance coordination.')
) AS v(key,name,description)
ON CONFLICT (key) DO NOTHING;

INSERT INTO org_departments(business_unit_id, key, name, description, department_scope)
SELECT b.id, v.key, v.name, v.description, v.scope FROM business_units b CROSS JOIN (VALUES
 ('agency-sales','Sales and Business Development','Prospecting, qualification, proposals and closing.','agency'),
 ('agency-client-services','Client Services','Discovery, client communication, onboarding and account care.','agency'),
 ('agency-projects','Project Delivery','Scope, schedule, delivery coordination and quality gates.','agency'),
 ('agency-development','Development','Website, application, API and integration delivery.','agency'),
 ('agency-design','Design','User experience, interface design and brand assets.','agency'),
 ('agency-marketing','Marketing and SEO','Search visibility, content, campaigns and analytics.','agency'),
 ('agency-support','Support and Maintenance','Client support, maintenance and service continuity.','agency'),
 ('blinxot-product','Product Management','Product strategy, roadmap, requirements and prioritization.','blinxot'),
 ('blinxot-design','Product Design','Product interface design, user flows and accessibility.','blinxot'),
 ('blinxot-engineering','Engineering','Frontend, backend, database and integrations.','blinxot'),
 ('blinxot-infrastructure','Infrastructure and Security','Deployment, monitoring, backups and security controls.','blinxot'),
 ('blinxot-quality','Quality Assurance','Testing, defect triage and release acceptance.','blinxot'),
 ('blinxot-growth','Growth and Marketing','Acquisition, positioning, partnerships and activation.','blinxot'),
 ('blinxot-success','Customer Success','Onboarding, user education and support.','blinxot')
) AS v(key,name,description,scope)
WHERE b.key = v.scope
ON CONFLICT (key) DO NOTHING;

-- Position catalogue. These are planned roles, not a claim that the positions are staffed.
INSERT INTO job_positions(department_id, key, title, position_type, responsibilities, is_founder_reserved)
SELECT d.id, v.key, v.title, v.position_type, v.responsibilities, v.founder_reserved
FROM (VALUES
 ('executive-office','founder-ceo','Founder and Group CEO','executive','Owns company vision, final strategic decisions, major approvals and group performance.',true),
 ('executive-office','group-coo','Group Chief Operating Officer','executive','Coordinates daily operations, priorities, reporting cadence and cross-division execution.',false),
 ('group-technology','group-cto','Group Chief Technology Officer','executive','Owns technical standards, architecture governance, security and engineering quality.',false),
 ('group-finance','group-cfo','Group Chief Financial Officer','executive','Owns financial controls, budgets, cash flow, accounting oversight and reporting.',false),
 ('group-marketing','group-cmo','Group Chief Marketing Officer','executive','Owns parent brand, marketing standards, positioning and communications.',false),
 ('group-revenue','group-cro','Group Chief Revenue Officer','executive','Owns revenue strategy, sales pipeline, partnerships and growth targets.',false),
 ('executive-office','group-people-lead','People and Compliance Lead','manager','Coordinates recruitment, onboarding, records, contracts and compliance reviews.',false),
 ('agency-projects','agency-director','Agency Director','manager','Owns agency delivery, client outcomes, service quality and division performance.',false),
 ('agency-sales','agency-sales-manager','Sales Manager','manager','Manages prospecting, pipeline, follow-up and sales execution.',false),
 ('agency-sales','business-development-executive','Business Development Executive','specialist','Researches prospects, qualifies opportunities and books discovery conversations.',false),
 ('agency-client-services','client-relationship-manager','Client Relationship Manager','specialist','Owns client communication, requirements, expectations and account health.',false),
 ('agency-projects','agency-project-manager','Project Manager','manager','Plans delivery, assigns tasks, manages deadlines and escalates blockers.',false),
 ('agency-development','web-development-lead','Web Development Lead','manager','Reviews technical scope and leads website and application implementation.',false),
 ('agency-development','frontend-developer','Frontend Developer','specialist','Builds accessible responsive interfaces and frontend integrations.',false),
 ('agency-development','backend-developer','Backend Developer','specialist','Builds APIs, server logic, integrations and database-backed features.',false),
 ('agency-design','ui-ux-designer','UI/UX Designer','specialist','Creates user flows, wireframes, interface systems and usability improvements.',false),
 ('agency-marketing','seo-specialist','SEO Specialist','specialist','Handles technical SEO, on-page optimization, search research and reporting.',false),
 ('agency-marketing','digital-marketing-manager','Digital Marketing Manager','manager','Plans campaigns, channel execution and marketing performance reviews.',false),
 ('agency-marketing','content-strategist','Content Strategist','specialist','Plans useful content, editorial calendars and conversion-focused messaging.',false),
 ('agency-design','graphic-designer','Graphic Designer','specialist','Creates brand graphics, social assets and marketing visuals.',false),
 ('agency-development','ai-solutions-developer','AI Solutions Developer','specialist','Builds approved AI integrations, assistants and workflow automations.',false),
 ('agency-projects','agency-qa-tester','QA Tester','specialist','Tests client deliverables against scope, usability and acceptance criteria.',false),
 ('agency-support','client-support-executive','Client Support Executive','specialist','Handles support requests, maintenance coordination and issue follow-up.',false),
 ('blinxot-product','blinxot-product-director','Blinxot Product Director','manager','Owns product roadmap, product outcomes, release priorities and user feedback.',false),
 ('blinxot-product','product-manager','Product Manager','specialist','Maintains requirements, prioritization, acceptance criteria and release notes.',false),
 ('blinxot-engineering','software-architect','Software Architect','specialist','Maintains system design, technical decisions and integration boundaries.',false),
 ('blinxot-engineering','blinxot-frontend-engineer','Frontend Engineer','specialist','Builds and maintains the Blinxot user experience.',false),
 ('blinxot-engineering','blinxot-backend-engineer','Backend Engineer','specialist','Builds secure product APIs, business logic and integrations.',false),
 ('blinxot-engineering','database-administrator','Database Administrator','specialist','Maintains schema quality, performance, backups and data integrity.',false),
 ('blinxot-infrastructure','devops-engineer','DevOps Engineer','specialist','Maintains deployment pipelines, monitoring, environments and recovery.',false),
 ('blinxot-quality','blinxot-qa-engineer','QA Engineer','specialist','Tests critical workflows, regressions and release acceptance.',false),
 ('blinxot-design','blinxot-ui-ux-designer','Blinxot UI/UX Designer','specialist','Improves product flows, accessibility and interface consistency.',false),
 ('blinxot-product','subscription-manager','Subscription Operations Manager','specialist','Monitors plans, entitlements, billing operations and subscription support.',false),
 ('blinxot-success','customer-success-manager','Customer Success Manager','manager','Owns onboarding, adoption, retention feedback and user education.',false),
 ('blinxot-success','technical-support-specialist','Technical Support Specialist','specialist','Investigates user issues and coordinates verified fixes.',false),
 ('blinxot-growth','blinxot-growth-manager','Growth Manager','manager','Plans acquisition experiments, activation improvements and partnerships.',false),
 ('blinxot-growth','product-marketing-manager','Product Marketing Manager','specialist','Owns product messaging, launch materials and product education.',false),
 ('group-finance','finance-manager','Finance Manager','manager','Maintains financial records, reconciliations, expense controls and reports.',false),
 ('people-compliance','hr-manager','HR Manager','manager','Coordinates recruitment, onboarding, role records and people processes.',false),
 ('people-compliance','legal-compliance-officer','Legal and Compliance Officer','specialist','Coordinates legal research, policy reviews, agreements and compliance tracking.',false),
 ('group-operations','operations-manager','Operations Manager','manager','Maintains SOPs, operating reviews, issue logs and process improvements.',false),
 ('group-operations','data-analyst','Data Analyst','specialist','Produces accurate performance analysis from approved source records.',false),
 ('group-operations','research-analyst','Research Analyst','specialist','Researches markets, competitors and business opportunities with source notes.',false)
) AS v(department_key,key,title,position_type,responsibilities,founder_reserved)
JOIN org_departments d ON d.key = v.department_key
ON CONFLICT (key) DO NOTHING;
