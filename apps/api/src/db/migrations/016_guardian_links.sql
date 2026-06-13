-- Phase 2: Guardian/Parent read-only access
-- Note: users.role column already exists as VARCHAR(20) — no ALTER TABLE needed

CREATE TABLE IF NOT EXISTS guardian_links (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id   UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  guardian_id  UUID REFERENCES users(id) ON DELETE SET NULL,
  invite_token VARCHAR(64) UNIQUE NOT NULL,
  invite_email VARCHAR(254) NOT NULL,
  status       VARCHAR(10) NOT NULL DEFAULT 'pending', -- pending | accepted | revoked
  expires_at   TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '72 hours',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_guardian_links_student  ON guardian_links(student_id);
CREATE INDEX IF NOT EXISTS idx_guardian_links_token    ON guardian_links(invite_token);
CREATE INDEX IF NOT EXISTS idx_guardian_links_guardian ON guardian_links(guardian_id);
