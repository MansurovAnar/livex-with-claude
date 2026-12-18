-- LV#109: when the applicant ticked the WhatsApp consent box on the public landing page
-- forms. NULL = applied before the box existed, so there is no recorded consent.

ALTER TABLE exam_applications ADD COLUMN IF NOT EXISTS whatsapp_consent_at TIMESTAMPTZ;
ALTER TABLE partner_applications ADD COLUMN IF NOT EXISTS whatsapp_consent_at TIMESTAMPTZ;
