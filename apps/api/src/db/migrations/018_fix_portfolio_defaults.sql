-- Migration 018: Fix portfolio starting balance default (10,000,000 → 100,000)
-- The original migration incorrectly used 10000000 ($10M) instead of 100000 ($100K).
-- Reset portfolios that have never been meaningfully traded (balance ≥ 9,900,000
-- means no real trades have eaten into the wrong $10M starting value).

-- Fix the column defaults for new portfolios
ALTER TABLE portfolios
  ALTER COLUMN virtual_cash SET DEFAULT 100000,
  ALTER COLUMN total_value  SET DEFAULT 100000;

-- Reset untouched portfolios (still at or near the wrong $10M default)
-- Clears their orders and holdings since those were placed with wrong starting money.
DELETE FROM orders
  WHERE portfolio_id IN (
    SELECT id FROM portfolios WHERE virtual_cash >= 9900000
  );

DELETE FROM holdings
  WHERE portfolio_id IN (
    SELECT id FROM portfolios WHERE virtual_cash >= 9900000
  );

DELETE FROM leaderboard_snapshots
  WHERE user_id IN (
    SELECT user_id FROM portfolios WHERE virtual_cash >= 9900000
  );

UPDATE portfolios
  SET virtual_cash      = 100000,
      total_value       = 100000,
      total_return_pct  = 0,
      updated_at        = NOW()
  WHERE virtual_cash >= 9900000;
