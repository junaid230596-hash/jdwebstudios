-- Additive only: company details frozen onto an invoice or proposal when it leaves draft.
ALTER TABLE invoices  ADD COLUMN issuer jsonb;
ALTER TABLE proposals ADD COLUMN issuer jsonb;
