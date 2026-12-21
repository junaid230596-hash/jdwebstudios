-- Additive only: optional TOTP two-factor sign-in.
ALTER TABLE users ADD COLUMN totp_secret_enc text, ADD COLUMN totp_enabled_at timestamptz,
  ADD COLUMN totp_last_step bigint, ADD COLUMN totp_recovery text[] NOT NULL DEFAULT '{}';
