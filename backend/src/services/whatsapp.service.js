// LV#114: sending WhatsApp template messages and handling the Cloud API webhook.
// Rules: nothing but `consent_request` goes to a number without consent, consent_request
// never goes to a number that already agreed or declined, and every attempt is logged.
const crypto = require('crypto');
const pool = require('../config/database');
const logger = require('../utils/logger');
const cfg = require('../config/whatsapp');

// Azerbaijani mobile operator codes. Same rules as the wa_phone() SQL function (migration 046).
const MOBILE_RE = /^(10|50|51|55|60|70|77|99)\d{7}$/;

// 0501234567 / 050 123 45 67 / +994501234567 → 994501234567; anything else → null
function toWhatsAppPhone(raw) {
  const n = String(raw || '').replace(/\D/g, '');
  if (n.startsWith('994') && MOBILE_RE.test(n.slice(3))) return n;
  if (n.startsWith('0') && MOBILE_RE.test(n.slice(1))) return `994${n.slice(1)}`;
  if (MOBILE_RE.test(n)) return `994${n}`;
  return null;
}

const isConfigured = () => Boolean(cfg.token && cfg.phoneNumberId);

async function logMessage(db, m) {
  const { rows } = await db.query(
    `INSERT INTO whatsapp_messages (wa_message_id, direction, phone, template, body, student_id, exam_id, status, error, sent_by)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (wa_message_id) DO NOTHING
     RETURNING id, wa_message_id, phone, template, status, error`,
    [m.wa_message_id || null, m.direction, String(m.phone || '').slice(0, 20), m.template || null, m.body || null,
      m.student_id || null, m.exam_id || null, m.status, m.error || null, m.sent_by || null]
  );
  return rows[0] || null;
}

async function callApi(payload) {
  const res = await fetch(`https://graph.facebook.com/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = json.error;
    const details = e?.error_data?.details ? ` — ${e.error_data.details}` : '';
    throw new Error(e ? `${e.code}: ${e.message}${details}` : `HTTP ${res.status}`);
  }
  const id = json.messages?.[0]?.id;
  if (!id) throw new Error('No message id in the WhatsApp response');
  return id;
}

// Sends an approved template. `values` holds the template's named parameters
// (see config/whatsapp.js). Returns the logged message row.
async function sendTemplate({ db = pool, phone: rawPhone, template, values = {}, studentId, examId, sentBy }) {
  const paramNames = cfg.templates[template];
  if (!paramNames) throw new Error(`Unknown WhatsApp template: ${template}`);
  const base = { direction: 'out', template, student_id: studentId, exam_id: examId, sent_by: sentBy };

  const phone = toWhatsAppPhone(rawPhone);
  if (!phone) return logMessage(db, { ...base, phone: rawPhone || '—', status: 'skipped', error: 'Invalid number' });

  const { rows } = await db.query('SELECT status FROM whatsapp_consents WHERE phone = $1', [phone]);
  const consent = rows[0]?.status || null;
  if (template === 'consent_request') {
    if (consent === 'opted_in') return logMessage(db, { ...base, phone, status: 'skipped', error: 'Already agreed' });
    if (consent === 'opted_out') return logMessage(db, { ...base, phone, status: 'skipped', error: 'Declined' });
  } else if (consent !== 'opted_in') {
    return logMessage(db, { ...base, phone, status: 'skipped', error: 'No consent' });
  }

  if (!cfg.enabled) return logMessage(db, { ...base, phone, status: 'not_sent', error: 'Sending is off (WHATSAPP_ENABLED)' });
  if (!isConfigured()) return logMessage(db, { ...base, phone, status: 'failed', error: 'WhatsApp is not configured' });

  const parameters = paramNames.map(name => ({ type: 'text', parameter_name: name, text: String(values[name] ?? '') }));
  const payload = {
    messaging_product: 'whatsapp',
    to: phone,
    type: 'template',
    template: {
      name: template,
      language: { code: cfg.languageCode },
      ...(parameters.length ? { components: [{ type: 'body', parameters }] } : {}),
    },
  };

  let waId;
  try {
    waId = await callApi(payload);
  } catch (err) {
    logger.warn('WhatsApp send failed', { template, error: err.message });
    return logMessage(db, { ...base, phone, status: 'failed', error: err.message.slice(0, 1000) });
  }
  const row = await logMessage(db, { ...base, phone, wa_message_id: waId, status: 'accepted' });
  if (template === 'consent_request') {
    await db.query(
      `INSERT INTO whatsapp_consents (phone, status, source, requested_at, updated_at)
       VALUES ($1, 'pending', 'whatsapp', NOW(), NOW())
       ON CONFLICT (phone) DO UPDATE SET requested_at = NOW(), updated_at = NOW()
       WHERE whatsapp_consents.status = 'pending'`,
      [phone]
    );
  }
  return row;
}

// ── Webhook ──

// X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(app secret, raw request body)
function verifySignature(rawBody, header) {
  if (!cfg.appSecret || !Buffer.isBuffer(rawBody) || typeof header !== 'string') return false;
  const expected = Buffer.from(`sha256=${crypto.createHmac('sha256', cfg.appSecret).update(rawBody).digest('hex')}`);
  const given = Buffer.from(header);
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

// Statuses only move forward; "failed" can replace accepted/sent only
const PREVIOUS = {
  sent: ['accepted'],
  delivered: ['accepted', 'sent'],
  read: ['accepted', 'sent', 'delivered'],
  failed: ['accepted', 'sent'],
};

async function handleStatus(st) {
  if (!st?.id || !PREVIOUS[st.status]) return;
  const e = st.errors?.[0];
  const error = e ? `${e.code}: ${e.title || e.message || ''}${e.error_data?.details ? ` — ${e.error_data.details}` : ''}`.slice(0, 1000) : null;
  const at = Number(st.timestamp) > 0 ? new Date(Number(st.timestamp) * 1000) : new Date();
  await pool.query(
    `UPDATE whatsapp_messages SET status = $2, error = COALESCE($3, error), status_at = $4
     WHERE wa_message_id = $1 AND direction = 'out' AND status = ANY($5)`,
    [st.id, st.status, error, at, PREVIOUS[st.status]]
  );
}

const normalizeReply = text => String(text || '').toLocaleLowerCase('az').replace(/[^\p{L}\p{N}\s]/gu, '').trim();
const OPT_IN = new Set(['bəli', 'beli', 'hə', 'he', 'razıyam', 'raziyam']);
const OPT_OUT = new Set(['xeyr', 'yox', 'stop', 'dayandır', 'dayandir', 'imtina']);
const isOptOut = text => OPT_OUT.has(text) || text.startsWith('stop');

function incomingText(msg) {
  if (msg.type === 'button') return msg.button?.text || msg.button?.payload || '';
  if (msg.type === 'interactive') return msg.interactive?.button_reply?.title || msg.interactive?.list_reply?.title || '';
  if (msg.type === 'text') return msg.text?.body || '';
  return `[${msg.type}]`;
}

async function handleIncoming(msg) {
  if (!msg?.id || !msg.from) return;
  const phone = toWhatsAppPhone(msg.from) || msg.from;
  const text = incomingText(msg);

  // The consent request this message answers: the replied-to message, else the latest one
  const { rows: reqRows } = await pool.query(
    `SELECT student_id, exam_id FROM whatsapp_messages
     WHERE direction = 'out' AND template = 'consent_request' AND phone = $1
       AND status IN ('accepted', 'sent', 'delivered', 'read')
     ORDER BY (wa_message_id = $2) DESC NULLS LAST, created_at DESC
     LIMIT 1`,
    [phone, msg.context?.id || null]
  );
  const request = reqRows[0] || null;

  const logged = await logMessage(pool, {
    direction: 'in', phone, body: text.slice(0, 2000), wa_message_id: msg.id, status: 'received',
    student_id: request?.student_id, exam_id: request?.exam_id,
  });
  if (!logged) return; // Meta delivered the same message again

  const reply = normalizeReply(text);
  if (isOptOut(reply)) {
    await pool.query(
      `INSERT INTO whatsapp_consents (phone, status, source, opted_out_at, updated_at, updated_by)
       VALUES ($1, 'opted_out', 'whatsapp', NOW(), NOW(), NULL)
       ON CONFLICT (phone) DO UPDATE SET status = 'opted_out', source = 'whatsapp', opted_out_at = NOW(),
         updated_at = NOW(), updated_by = NULL`,
      [phone]
    );
    return;
  }
  // "Bəli" only counts as an answer to a consent request we actually sent
  if (OPT_IN.has(reply) && request) {
    await pool.query(
      `INSERT INTO whatsapp_consents (phone, status, source, opted_in_at, updated_at, updated_by)
       VALUES ($1, 'opted_in', 'whatsapp', NOW(), NOW(), NULL)
       ON CONFLICT (phone) DO UPDATE SET status = 'opted_in', source = 'whatsapp', opted_in_at = NOW(),
         updated_at = NOW(), updated_by = NULL
       WHERE whatsapp_consents.status <> 'opted_in'`,
      [phone]
    );
  }
}

async function handleWebhook(body) {
  for (const entry of body?.entry || []) {
    for (const change of entry.changes || []) {
      if (change.field !== 'messages') continue;
      const value = change.value || {};
      for (const st of value.statuses || []) {
        try { await handleStatus(st); } catch (err) { logger.error('WhatsApp status update failed', { error: err.message }); }
      }
      for (const msg of value.messages || []) {
        try { await handleIncoming(msg); } catch (err) { logger.error('WhatsApp incoming message failed', { error: err.message }); }
      }
    }
  }
}

module.exports = { toWhatsAppPhone, isConfigured, sendTemplate, verifySignature, handleWebhook };
