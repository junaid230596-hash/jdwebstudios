-- Migration 012: link the service departments (divisions) to the group's business units, so reports can be split by business unit.
-- ADDITIVE ONLY. A record's business unit is the business unit of its department; records without a department, or whose
-- department has no business unit, are reported as "Not assigned". Nothing about existing invoices, expenses, projects or leads changes.
ALTER TABLE divisions ADD COLUMN business_unit_id bigint REFERENCES business_units(id) ON DELETE RESTRICT;
CREATE INDEX divisions_business_unit_idx ON divisions (business_unit_id);
-- The three seeded service departments are the agency's own services (see migration 006).
UPDATE divisions SET business_unit_id = (SELECT id FROM business_units WHERE key = 'agency')
 WHERE key IN ('web', 'ai', 'marketing') AND business_unit_id IS NULL;
