-- One department list, managed on the Departments page (divisions). Nothing is deleted:
-- org_departments stays, because positions, recruitment, goals and reports point at it, and is now kept in step.
ALTER TABLE divisions ADD COLUMN org_department_id bigint UNIQUE REFERENCES org_departments(id) ON DELETE RESTRICT;

-- Link departments that already share a name, one to one.
UPDATE divisions d SET org_department_id = m.oid FROM (
  SELECT DISTINCT ON (lower(o.name)) x.id AS did, o.id AS oid FROM divisions x JOIN org_departments o ON lower(o.name) = lower(x.name)
  ORDER BY lower(o.name), x.id) m WHERE d.id = m.did;

-- Bring the remaining organisation departments onto the Departments page.
INSERT INTO divisions (key, name, description, is_active, business_unit_id, org_department_id)
SELECT 'org-' || o.id, -- never clashes with a key made from a typed name
       left(o.name, 80), left(o.description, 500), o.is_active, o.business_unit_id, o.id
  FROM org_departments o WHERE NOT EXISTS (SELECT 1 FROM divisions d WHERE d.org_department_id = o.id);

CREATE FUNCTION sync_org_department() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s text;
BEGIN
  SELECT CASE key WHEN 'agency' THEN 'agency' WHEN 'blinxot' THEN 'blinxot' ELSE 'group' END INTO s FROM business_units WHERE id = NEW.business_unit_id;
  IF NEW.org_department_id IS NULL THEN
    INSERT INTO org_departments (business_unit_id, key, name, description, department_scope, is_active)
    VALUES (NEW.business_unit_id, 'div-' || NEW.id, NEW.name, NEW.description, COALESCE(s, 'group'), NEW.is_active)
    RETURNING id INTO NEW.org_department_id;
  ELSE
    UPDATE org_departments SET name = NEW.name, description = NEW.description, is_active = NEW.is_active,
      business_unit_id = NEW.business_unit_id, department_scope = COALESCE(s, 'group'), updated_at = now() WHERE id = NEW.org_department_id;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER divisions_sync_org BEFORE INSERT OR UPDATE ON divisions FOR EACH ROW EXECUTE FUNCTION sync_org_department();

-- Gives the older departments their organisation record.
UPDATE divisions SET name = name WHERE org_department_id IS NULL;
