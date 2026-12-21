-- Additive only: two more editable website contents, for the Contact and About pages.
ALTER TABLE site_content DROP CONSTRAINT site_content_key_check;
ALTER TABLE site_content ADD CONSTRAINT site_content_key_check CHECK (key IN ('settings','navigation','footer','redirects','contact_page','about_page'));
INSERT INTO site_content (key) VALUES ('contact_page'), ('about_page');
