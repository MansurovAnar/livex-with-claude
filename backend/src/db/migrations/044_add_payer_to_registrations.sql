-- LV#69: who is going to pay for a registered student whose payment comes later (often after
-- the exam is completed). Either a partner from the system or a free-text name, never both.
ALTER TABLE registrations
  ADD COLUMN IF NOT EXISTS payer_partner_id UUID REFERENCES users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS payer_name       VARCHAR(255);

ALTER TABLE registrations DROP CONSTRAINT IF EXISTS registrations_payer_check;
ALTER TABLE registrations
  ADD CONSTRAINT registrations_payer_check CHECK (payer_partner_id IS NULL OR payer_name IS NULL);
