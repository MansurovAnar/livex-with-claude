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

// Meta took the message (it can still turn into 'failed' later)
const DELIVERED_STATUSES = ['accepted', 'sent', 'delivered', 'read'];

const SENDING_OFF = 'Sending is off (WHATSAPP_ENABLED)';
const NOT_CONFIGURED = 'WhatsApp is not configured';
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

// ── Sending ──

// Meta error codes, by what to do next (LV#116)
const PAIR_LIMIT = 131056;                          // too many messages to this one number
const THROTTLE_CODES = new Set([4, 80007, 130429]); // sending too fast
// Token, account or template problem: every further message would fail too
const PAUSE_CODES = new Set([190, 368, 131031, 131048, 132001, 132015, 132016]);
// The connection was never made, so nothing was sent
const NOT_CONNECTED = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT']);

// kind: 'retry' | 'throttle' | 'pause' | 'uncertain' (may have been sent) | 'failed'
function sendError(message, kind) {
  return Object.assign(new Error(message), { kind });
}

function errorKind(code, httpStatus) {
  if (code === PAIR_LIMIT) return 'retry';
  if (THROTTLE_CODES.has(code) || httpStatus === 429) return 'throttle';
  if (PAUSE_CODES.has(code)) return 'pause';
  return httpStatus >= 500 ? 'retry' : 'failed';
}

async function callApi(payload) {
  let res;
  try {
    res = await fetch(`${cfg.apiUrl}/${cfg.apiVersion}/${cfg.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(15000),
    });
  } catch (err) {
    if (NOT_CONNECTED.has(err.cause?.code)) throw sendError(`No connection to WhatsApp (${err.cause.code})`, 'retry');
    throw sendError('No answer from WhatsApp — may have been sent', 'uncertain');
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const e = json.error;
    const details = e?.error_data?.details ? ` — ${e.error_data.details}` : '';
    throw sendError(e ? `${e.code}: ${e.message}${details}` : `HTTP ${res.status}`, errorKind(Number(e?.code), res.status));
  }
  const id = json.messages?.[0]?.id;
  if (!id) throw sendError('No message id in the WhatsApp response — may have been sent', 'uncertain');
  return id;
}

// Why this template can't go to a number with this consent status, or null if it can
function consentError(template, consent) {
  if (template !== 'consent_request') return consent === 'opted_in' ? null : 'No consent';
  if (consent === 'opted_in') return 'Already agreed';
  if (consent === 'opted_out') return 'Declined';
  return null;
}

// Remembers that the number was asked, so bulk sends don't ask it again
async function markAsked(phone) {
  await pool.query(
    `INSERT INTO whatsapp_consents (phone, status, source, requested_at, updated_at)
     VALUES ($1, 'pending', 'whatsapp', NOW(), NOW())
     ON CONFLICT (phone) DO UPDATE SET requested_at = NOW(), updated_at = NOW()
     WHERE whatsapp_consents.status = 'pending'`,
    [phone]
  );
}

// Sends a message row that is in status 'sending' and saves Meta's answer. Throws a
// sendError if Meta didn't accept it; the row is then still 'sending'.
async function deliver(row) {
  const parameters = cfg.templates[row.template].map(name => ({ type: 'text', parameter_name: name, text: String(row.params?.[name] ?? '') }));
  const image = cfg.headerImages[row.template];
  const components = [
    ...(image ? [{ type: 'header', parameters: [{ type: 'image', image: { link: image } }] }] : []),
    ...(parameters.length ? [{ type: 'body', parameters }] : []),
  ];
  const waId = await callApi({
    messaging_product: 'whatsapp',
    to: row.phone,
    type: 'template',
    // Comes back in the status webhooks, so they can be matched even if waId wasn't saved
    biz_opaque_callback_data: row.id,
    template: {
      name: row.template,
      language: { code: cfg.languageCode },
      ...(components.length ? { components } : {}),
    },
  });
  // A status webhook can arrive before this update; keep its status
  const { rows } = await pool.query(
    `UPDATE whatsapp_messages
     SET wa_message_id = $2, sent_at = NOW(),
         status = CASE WHEN status = 'sending' THEN 'accepted' ELSE status END,
         error = CASE WHEN status = 'sending' THEN NULL ELSE error END,
         status_at = CASE WHEN status = 'sending' THEN NOW() ELSE status_at END
     WHERE id = $1
     RETURNING id, wa_message_id, phone, template, status, error`,
    [row.id, waId]
  );
  if (row.template === 'consent_request') await markAsked(row.phone);
  return rows[0];
}

// Final failure of a 'sending' row. A message that may have been sent counts towards the
// daily limit, and its number counts as asked.
async function markFailed(row, err) {
  const uncertain = err.kind === 'uncertain';
  const { rows } = await pool.query(
    `UPDATE whatsapp_messages
     SET status = 'failed', error = $2, status_at = NOW(), sent_at = CASE WHEN $3 THEN claimed_at ELSE sent_at END
     WHERE id = $1 AND status = 'sending'
     RETURNING id, wa_message_id, phone, template, status, error`,
    [row.id, err.message.slice(0, 1000), uncertain]
  );
  if (uncertain && row.template === 'consent_request') await markAsked(row.phone);
  if (rows[0]) return rows[0];
  // A status webhook was faster
  const { rows: current } = await pool.query('SELECT id, wa_message_id, phone, template, status, error FROM whatsapp_messages WHERE id = $1', [row.id]);
  return current[0];
}

// Sends an approved template right away. `values` holds the template's named parameters
// (see config/whatsapp.js). Returns the logged message row.
async function sendTemplate({ phone: rawPhone, template, values = {}, studentId, examId, sentBy }) {
  if (!cfg.templates[template]) throw new Error(`Unknown WhatsApp template: ${template}`);
  const base = { direction: 'out', template, student_id: studentId, exam_id: examId, sent_by: sentBy };

  const phone = toWhatsAppPhone(rawPhone);
  if (!phone) return logMessage(pool, { ...base, phone: rawPhone || '—', status: 'skipped', error: 'Invalid number' });

  const { rows } = await pool.query('SELECT status FROM whatsapp_consents WHERE phone = $1', [phone]);
  const blocked = consentError(template, rows[0]?.status);
  if (blocked) return logMessage(pool, { ...base, phone, status: 'skipped', error: blocked });

  if (!cfg.enabled) return logMessage(pool, { ...base, phone, status: 'not_sent', error: SENDING_OFF });
  if (!isConfigured()) return logMessage(pool, { ...base, phone, status: 'failed', error: NOT_CONFIGURED });

  // Saved before the API call, so the message is on record even if the server stops now
  const { rows: inserted } = await pool.query(
    `INSERT INTO whatsapp_messages (direction, phone, template, params, student_id, exam_id, status, claimed_at, attempts, sent_by)
     VALUES ('out', $1, $2, $3, $4, $5, 'sending', NOW(), 1, $6)
     RETURNING id, phone, template, params`,
    [phone, template, values, studentId || null, examId || null, sentBy || null]
  );
  try {
    return await deliver(inserted[0]);
  } catch (err) {
    if (!err.kind) throw err;
    logger.warn('WhatsApp send failed', { template, error: err.message });
    return markFailed(inserted[0], err);
  }
}

// Stops the queue. Without resumeAt an admin has to resume it. A pause that already
// waits for an admin is kept as it is.
async function pauseQueue(reason, resumeAt = null) {
  await pool.query(
    `UPDATE whatsapp_queue_state SET paused = true, reason = $1, resume_at = $2, updated_by = NULL, updated_at = NOW()
     WHERE NOT (paused AND resume_at IS NULL)`,
    [String(reason).slice(0, 1000), resumeAt]
  );
}

// ── Webhook ──

// X-Hub-Signature-256 = "sha256=" + HMAC-SHA256(app secret, raw request body)
function verifySignature(rawBody, header) {
  if (!cfg.appSecret || !Buffer.isBuffer(rawBody) || typeof header !== 'string') return false;
  const expected = Buffer.from(`sha256=${crypto.createHmac('sha256', cfg.appSecret).update(rawBody).digest('hex')}`);
  const given = Buffer.from(header);
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
  const { rowCount } = await pool.query(
    `UPDATE whatsapp_messages SET status = $2, error = COALESCE($3, error), status_at = $4
     WHERE wa_message_id = $1 AND direction = 'out' AND status = ANY($5)`,
    [st.id, st.status, error, at, PREVIOUS[st.status]]
  );
  // Meta's message id isn't saved (yet): find the row by the id we sent along
  if (!rowCount && UUID_RE.test(st.biz_opaque_callback_data || '')) {
    const { rows } = await pool.query(
      `UPDATE whatsapp_messages
       SET wa_message_id = $1, status = $2, error = $3, status_at = $4, sent_at = COALESCE(sent_at, claimed_at)
       WHERE id = $5 AND wa_message_id IS NULL AND direction = 'out' AND status IN ('queued', 'sending', 'failed')
       RETURNING phone, template`,
      [st.id, st.status, error, at, st.biz_opaque_callback_data]
    );
    if (rows[0]?.template === 'consent_request' && st.status !== 'failed') await markAsked(rows[0].phone);
  }
  if (st.status === 'failed' && PAUSE_CODES.has(Number(e?.code))) await pauseQueue(error);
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

module.exports = {
  DELIVERED_STATUSES, SENDING_OFF, NOT_CONFIGURED, toWhatsAppPhone, isConfigured, logMessage, consentError, sendTemplate,
  deliver, markFailed, markAsked, sendError, pauseQueue, verifySignature, handleWebhook,
};
