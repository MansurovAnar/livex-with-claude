-- LV#35: "Become Partner" applications sent from the public landing page form (no login).
-- Admin sees them in "Partnership Applications" and marks them "Contacted" (status 'contacted').

CREATE TABLE IF NOT EXISTS partner_applications (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  first_name       VARCHAR(50)  NOT NULL,
  last_name        VARCHAR(50)  NOT NULL,
  father_name      VARCHAR(50)  NOT NULL,
  address          VARCHAR(150) NOT NULL,              -- village or street name
  mobile_number    VARCHAR(10)  NOT NULL,
  contact_method   VARCHAR(10)  NOT NULL CHECK (contact_method IN ('whatsapp', 'call')),
  call_time        VARCHAR(100),                        -- preferred call time, only for 'call'
  heard_from       VARCHAR(20)  NOT NULL
                   CHECK (heard_from IN ('friend', 'booklet', 'hedef_call', 'social_media', 'my_child')),
  status           VARCHAR(10)  NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted')),
  contacted_at     TIMESTAMPTZ,
  contacted_by     UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  CONSTRAINT partner_applications_call_time_chk
    CHECK (contact_method <> 'call' OR (call_time IS NOT NULL AND btrim(call_time) <> ''))
);

CREATE INDEX IF NOT EXISTS idx_partner_applications_status ON partner_applications (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_partner_applications_mobile ON partner_applications (mobile_number);
