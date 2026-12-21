-- Additive only: editable home page content.
ALTER TABLE site_content DROP CONSTRAINT site_content_key_check;
ALTER TABLE site_content ADD CONSTRAINT site_content_key_check CHECK (key IN ('settings','navigation','footer','redirects','contact_page','about_page','seo','homepage'));
INSERT INTO site_content (key) VALUES ('homepage');
