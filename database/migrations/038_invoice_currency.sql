-- Additive only. Every existing amount stays in rupees, so all reports stay correct.
-- A foreign-currency invoice keeps what was typed in its own currency, plus the exchange rate used to turn it into rupees.
ALTER TABLE invoices
  ADD COLUMN currency char(3) NOT NULL DEFAULT 'INR' CHECK (currency IN ('INR','USD','EUR','GBP','AED')),
  ADD COLUMN fx_rate_micro bigint CHECK (fx_rate_micro IS NULL OR fx_rate_micro > 0),
  ADD COLUMN original_total_minor bigint CHECK (original_total_minor IS NULL OR original_total_minor >= 0),
  ADD COLUMN original_discount_minor bigint CHECK (original_discount_minor IS NULL OR original_discount_minor >= 0),
  ADD CONSTRAINT invoices_currency_rate_check CHECK ((currency = 'INR' AND fx_rate_micro IS NULL AND original_total_minor IS NULL) OR (currency <> 'INR' AND fx_rate_micro IS NOT NULL AND original_total_minor IS NOT NULL));
ALTER TABLE invoice_items ADD COLUMN original_unit_minor bigint CHECK (original_unit_minor IS NULL OR original_unit_minor >= 0);
