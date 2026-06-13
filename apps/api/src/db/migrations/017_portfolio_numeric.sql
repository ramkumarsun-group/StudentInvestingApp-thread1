-- Migration 017: Change portfolio cash/value columns from INTEGER to NUMERIC
-- INTEGER rejects fractional dollar amounts (e.g. 3 shares of AAPL at $187.52 = $562.56).
-- Existing values (stored as whole dollars, e.g. 10000000 = $10,000,000) are preserved exactly.

ALTER TABLE portfolios
  ALTER COLUMN virtual_cash  TYPE NUMERIC(18,2),
  ALTER COLUMN total_value   TYPE NUMERIC(18,2);
