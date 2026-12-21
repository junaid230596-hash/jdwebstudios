-- Additive only: per-page search settings for the existing website pages.
ALTER TABLE site_content DROP CONSTRAINT site_content_key_check;
ALTER TABLE site_content ADD CONSTRAINT site_content_key_check CHECK (key IN ('settings','navigation','footer','redirects','contact_page','about_page','seo'));
INSERT INTO site_content (key) VALUES ('seo');
