-- LV#114: WhatsApp Cloud API. Consent is kept per phone number (a parent's number can
-- belong to several students), every message sent or received is logged.

-- Local mobile number → international WhatsApp format (0501234567 → 994501234567).
-- Returns NULL for anything that isn't an Azerbaijani mobile number. Same rules as
-- toWhatsAppPhone() in backend/src/services/whatsapp.service.js.
CREATE OR REPLACE FUNCTION wa_phone(raw TEXT) RETURNS TEXT
LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN n ~ '^994(10|50|51|55|60|70|77|99)[0-9]{7}$' THEN n
    WHEN n ~ '^0(10|50|51|55|60|70|77|99)[0-9]{7}$' THEN '994' || substr(n, 2)
    WHEN n ~ '^(10|50|51|55|60|70|77|99)[0-9]{7}$' THEN '994' || n
  END
  FROM (SELECT regexp_replace(COALESCE(raw, ''), '[^0-9]', '', 'g') AS n) d
$$;

CREATE TABLE IF NOT EXISTS whatsapp_consents (
  phone          VARCHAR(15) PRIMARY KEY,                       -- 994XXXXXXXXX
  status         VARCHAR(10) NOT NULL CHECK (status IN ('pending', 'opted_in', 'opted_out')),
  source         VARCHAR(10) NOT NULL CHECK (source IN ('whatsapp', 'web_form', 'admin')),
  requested_at   TIMESTAMPTZ,                                   -- last consent_request sent
  opted_in_at    TIMESTAMPTZ,
  opted_out_at   TIMESTAMPTZ,
  updated_by     UUID REFERENCES users(id) ON DELETE SET NULL,  -- admin who changed it by hand
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_consents_status ON whatsapp_consents (status, updated_at DESC);

CREATE TABLE IF NOT EXISTS whatsapp_messages (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wa_message_id  VARCHAR(128) UNIQUE,                           -- Meta's message id (wamid…)
  direction      VARCHAR(3)  NOT NULL CHECK (direction IN ('out', 'in')),
  phone          VARCHAR(20) NOT NULL,                          -- international format, or the raw number if invalid
  template       VARCHAR(64),                                   -- outgoing template name
  body           TEXT,                                          -- incoming text / button
  student_id     UUID REFERENCES students(id) ON DELETE SET NULL,
  exam_id        UUID REFERENCES exams(id) ON DELETE SET NULL,
  -- accepted → sent → delivered → read come from Meta; failed from Meta or the API call;
  -- not_sent (WHATSAPP_ENABLED off), skipped (no consent / invalid number), received (incoming)
  status         VARCHAR(10) NOT NULL CHECK (status IN ('accepted', 'sent', 'delivered', 'read', 'failed', 'not_sent', 'skipped', 'received')),
  error          TEXT,
  sent_by        UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  status_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_created ON whatsapp_messages (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_phone ON whatsapp_messages (phone, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_whatsapp_messages_exam ON whatsapp_messages (exam_id, template) WHERE exam_id IS NOT NULL;

-- Students are matched to consent by their number
CREATE INDEX IF NOT EXISTS idx_students_wa_phone ON students (wa_phone(mobile_number)) WHERE is_active = true;

-- The WhatsApp box ticked on the landing-page exam application form (LV#109) counts as
-- consent; the partner application form does not.
INSERT INTO whatsapp_consents (phone, status, source, opted_in_at, updated_at)
SELECT wa_phone(mobile_number), 'opted_in', 'web_form', MIN(whatsapp_consent_at), NOW()
FROM exam_applications
WHERE whatsapp_consent_at IS NOT NULL AND wa_phone(mobile_number) IS NOT NULL
GROUP BY wa_phone(mobile_number)
ON CONFLICT (phone) DO NOTHING;
