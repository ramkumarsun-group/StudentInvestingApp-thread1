-- Migration 014: Add idempotency constraint to xp_events
-- Prevents duplicate XP awards for the same reference_id (e.g., same order ID)
-- Partial index: only applies when reference_id is NOT NULL

-- Deduplicate any existing rows that would violate the new unique index.
-- Keep the earliest row (by created_at) for each (user_id, event_type, reference_id) group.
-- Uses ctid as a tiebreaker when created_at values are identical.
DELETE FROM xp_events
WHERE ctid NOT IN (
  SELECT DISTINCT ON (user_id, event_type, reference_id) ctid
  FROM xp_events
  WHERE reference_id IS NOT NULL
  ORDER BY user_id, event_type, reference_id, created_at, ctid
)
AND reference_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_xp_events_idempotent
  ON xp_events(user_id, event_type, reference_id)
  WHERE reference_id IS NOT NULL;
