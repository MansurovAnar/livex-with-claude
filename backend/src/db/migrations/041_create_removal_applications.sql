-- LV#102: partners apply for a student's removal from an exam; the student is only removed
-- (registrations.removed_at, see 027) once an admin approves the application.

CREATE TABLE IF NOT EXISTS removal_applications (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  registration_id  UUID NOT NULL REFERENCES registrations(id) ON DELETE CASCADE,
  requested_by     UUID REFERENCES users(id) ON DELETE SET NULL,
  reason           VARCHAR(500) NOT NULL CHECK (btrim(reason) <> ''),
  status           VARCHAR(10)  NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_at       TIMESTAMPTZ,
  decided_by       UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- One open application per registration; a new one can be sent after a rejection
CREATE UNIQUE INDEX IF NOT EXISTS uq_removal_applications_pending
  ON removal_applications (registration_id) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS idx_removal_applications_registration
  ON removal_applications (registration_id, created_at DESC);
