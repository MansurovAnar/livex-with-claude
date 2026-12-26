-- LV#116: bulk WhatsApp messages wait in whatsapp_messages with status 'queued' and are
-- sent one by one by the backend worker (backend/src/services/whatsappQueue.service.js).

ALTER TABLE whatsapp_messages
  ADD COLUMN params          JSONB,                        -- template parameters, needed to send the row later
  ADD COLUMN attempts        SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN next_attempt_at TIMESTAMPTZ,                  -- queued: not sent before this time
  ADD COLUMN claimed_at      TIMESTAMPTZ,                  -- when the API call was started
  ADD COLUMN sent_at         TIMESTAMPTZ,                  -- accepted by Meta (or possibly sent); counts towards the daily limit
  ADD COLUMN dedupe_key      VARCHAR(120);                 -- same key can't wait in the queue twice

-- New: queued → sending → accepted …, and cancelled (removed from the queue by an admin)
ALTER TABLE whatsapp_messages DROP CONSTRAINT whatsapp_messages_status_check;
ALTER TABLE whatsapp_messages ADD CONSTRAINT whatsapp_messages_status_check
  CHECK (status IN ('queued', 'sending', 'cancelled', 'accepted', 'sent', 'delivered', 'read',
                    'failed', 'not_sent', 'skipped', 'received'));

UPDATE whatsapp_messages SET sent_at = created_at WHERE direction = 'out' AND wa_message_id IS NOT NULL;

CREATE INDEX idx_whatsapp_messages_queue ON whatsapp_messages (next_attempt_at, created_at) WHERE status = 'queued';
CREATE INDEX idx_whatsapp_messages_sent_at ON whatsapp_messages (sent_at) WHERE direction = 'out';
CREATE UNIQUE INDEX uq_whatsapp_messages_active ON whatsapp_messages (dedupe_key) WHERE status IN ('queued', 'sending');

CREATE TABLE whatsapp_queue_state (
  id          BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),  -- one row only
  paused      BOOLEAN NOT NULL DEFAULT FALSE,
  reason      TEXT,                                         -- Meta's error; NULL when an admin paused it
  resume_at   TIMESTAMPTZ,                                  -- NULL = an admin must resume
  updated_by  UUID REFERENCES users(id) ON DELETE SET NULL,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO whatsapp_queue_state DEFAULT VALUES;
