-- Additive only: editable text for existing service pages and portfolio cards, and richer testimonials.
ALTER TABLE site_content DROP CONSTRAINT site_content_key_check;
ALTER TABLE site_content ADD CONSTRAINT site_content_key_check CHECK (key IN ('settings','navigation','footer','redirects','contact_page','about_page','seo','homepage','service_pages','portfolio_cards'));
INSERT INTO site_content (key) VALUES ('service_pages'), ('portfolio_cards');

ALTER TABLE testimonials
  ADD COLUMN rating smallint CHECK (rating IS NULL OR rating BETWEEN 1 AND 5),
  ADD COLUMN sort_order int NOT NULL DEFAULT 100,
  ADD COLUMN featured boolean NOT NULL DEFAULT false,
  ADD COLUMN logo text CHECK (logo IS NULL OR logo ~ '^(https://|assets/|media/)');
ALTER TABLE testimonials DROP CONSTRAINT testimonials_status_check;
ALTER TABLE testimonials ADD CONSTRAINT testimonials_status_check CHECK (status IN ('pending','approved','rejected','archived'));
