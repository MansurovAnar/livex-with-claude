// LV#114: WhatsApp webhook (public) and the admin endpoints (consent requests, log, consent list)
const pool = require('../config/database');
const logger = require('../utils/logger');
const cfg = require('../config/whatsapp');
const wa = require('../services/whatsapp.service');
const queue = require('../services/whatsappQueue.service');
const { attendedSql } = require('../services/attendance.service');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE_SIZES = [25, 50, 100];
const MESSAGE_STATUSES = ['queued', 'sending', 'cancelled', 'accepted', 'sent', 'delivered', 'read', 'failed', 'not_sent', 'skipped', 'received'];
const CONSENT_STATUSES = ['pending', 'opted_in', 'opted_out'];
const MAX_BATCH = 500;

function pageOf(query) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const requested = parseInt(query.limit, 10);
  const limit = PAGE_SIZES.includes(requested) ? requested : PAGE_SIZES[0];
  return { page, limit, offset: (page - 1) * limit };
}

// Search by name (textSql gets the placeholder) or by phone digits: 050 123 → matches 99450123…
function searchCondition(values, search, textSql, phoneCol) {
  values.push(`%${search}%`);
  const parts = [textSql(`$${values.length}`)];
  const digits = search.replace(/\D/g, '').replace(/^0/, '');
  if (digits.length >= 3) {
    values.push(`%${digits}%`);
    parts.push(`${phoneCol} LIKE $${values.length}`);
  }
  return `(${parts.join(' OR ')})`;
}

// ── Webhook (no login; Meta calls it) ──

// Subscription check: Meta sends the verify token we configured and expects the challenge back
exports.verifyWebhook = (req, res) => {
  const ok = req.query['hub.mode'] === 'subscribe' && cfg.verifyToken && req.query['hub.verify_token'] === cfg.verifyToken;
  if (!ok) return res.sendStatus(403);
  res.status(200).type('text/plain').send(String(req.query['hub.challenge'] || ''));
};

exports.receiveWebhook = async (req, res) => {
  if (!wa.verifySignature(req.body, req.get('X-Hub-Signature-256'))) return res.sendStatus(401);
  let body;
  try { body = JSON.parse(req.body.toString('utf8')); } catch { return res.sendStatus(400); }
  try {
    await wa.handleWebhook(body);
  } catch (err) {
    logger.error('WhatsApp webhook failed', { error: err.message });
  }
  // Always 200 once the signature is valid, otherwise Meta keeps retrying the same events
  res.sendStatus(200);
};

// ── Admin ──

exports.getStatus = (req, res) => {
  res.json({ success: true, data: { enabled: cfg.enabled, configured: wa.isConfigured() } });
};

// Asks for consent (template consent_request) for registrations of an exam.
// - Bulk button: adds the messages to the queue and answers at once (LV#116). Only students
//   who attended; several students can share a number, each number is asked once.
// - `resend: true` (the per-student button): one student, sent right away, attended or not.
exports.sendConsentRequests = async (req, res, next) => {
  try {
    const ids = Array.isArray(req.body.registration_ids) ? req.body.registration_ids.filter(id => UUID_RE.test(id)) : [];
    const resend = req.body.resend === true;
    const max = resend ? 1 : MAX_BATCH;
    if (!ids.length || ids.length > max) {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION', message: `Choose between 1 and ${max} students` } });
    }
    const { rows: regs } = await pool.query(
      `SELECT r.id, r.exam_id, e.title AS exam_title, s.id AS student_id, s.full_name, s.mobile_number,
              wa_phone(s.mobile_number) AS phone, wc.status AS consent, ${attendedSql('r')} AS is_attended
       FROM registrations r
       JOIN students s ON s.id = r.student_id
       JOIN exams e ON e.id = r.exam_id
       LEFT JOIN whatsapp_consents wc ON wc.phone = wa_phone(s.mobile_number)
       WHERE r.id = ANY($1::uuid[]) AND r.removed_at IS NULL
       ORDER BY r.registered_at, r.id`,
      [ids]
    );

    const results = [];
    const seen = new Set();
    for (const r of regs) {
      const skip = error => results.push({ registration_id: r.id, status: 'skipped', error });
      if (!resend) {
        // Checked first: if only one sibling attended, the message uses that student's name
        if (!r.is_attended) { skip('Did not attend'); continue; }
        if (r.phone && seen.has(r.phone)) { skip('Same number as another student'); continue; }
        if (r.phone) seen.add(r.phone);
        if (r.consent === 'pending') { skip('Already asked'); continue; }
      }
      const message = {
        phone: r.mobile_number,
        template: 'consent_request',
        values: { full_name: r.full_name, exam_name: r.exam_title },
        studentId: r.student_id,
        examId: r.exam_id,
        sentBy: req.user.id,
      };
      const msg = resend
        ? await wa.sendTemplate(message)
        : await queue.enqueue({ ...message, consent: r.consent, dedupeKey: `consent_request:${r.phone}` });
      results.push({ registration_id: r.id, status: msg.status, error: msg.error });
    }

    const counts = results.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] || 0) + 1 }), {});
    res.json({ success: true, data: { results, counts } });
  } catch (err) { next(err); }
};

// ── Queue (LV#116) ──

exports.getQueue = async (req, res, next) => {
  try {
    res.json({ success: true, data: await queue.getStatus() });
  } catch (err) { next(err); }
};

exports.pauseQueue = async (req, res, next) => {
  try {
    await queue.setPaused(true, req.user.id);
    res.json({ success: true, data: await queue.getStatus() });
  } catch (err) { next(err); }
};

exports.resumeQueue = async (req, res, next) => {
  try {
    await queue.setPaused(false, req.user.id);
    res.json({ success: true, data: await queue.getStatus() });
  } catch (err) { next(err); }
};

// Removes every waiting message from the queue
exports.cancelQueue = async (req, res, next) => {
  try {
    const cancelled = await queue.cancelAll();
    res.json({ success: true, data: { ...(await queue.getStatus()), cancelled } });
  } catch (err) { next(err); }
};

exports.listMessages = async (req, res, next) => {
  try {
    const { page, limit, offset } = pageOf(req.query);
    const conditions = [];
    const values = [];
    if (MESSAGE_STATUSES.includes(req.query.status)) {
      values.push(req.query.status);
      conditions.push(`m.status = $${values.length}`);
    }
    if (req.query.direction === 'in' || req.query.direction === 'out') {
      values.push(req.query.direction);
      conditions.push(`m.direction = $${values.length}`);
    }
    const search = String(req.query.search || '').trim();
    if (search) conditions.push(searchCondition(values, search, p => `s.full_name ILIKE ${p} OR e.title ILIKE ${p}`, 'm.phone'));
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const from = `FROM whatsapp_messages m
      LEFT JOIN students s ON s.id = m.student_id
      LEFT JOIN exams e ON e.id = m.exam_id
      LEFT JOIN users u ON u.id = m.sent_by`;

    const { rows } = await pool.query(
      `SELECT m.id, m.direction, m.phone, m.template, m.body, m.status, m.error, m.created_at, m.status_at,
              m.student_id, s.full_name AS student_name, s.student_number, e.title AS exam_title, u.full_name AS sent_by_name
       ${from} ${where}
       ORDER BY m.created_at DESC, m.id
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    );
    const { rows: countRows } = await pool.query(`SELECT COUNT(*) ${from} ${where}`, values);
    res.json({ success: true, data: rows, meta: { page, limit, total: parseInt(countRows[0].count, 10) } });
  } catch (err) { next(err); }
};

exports.listConsents = async (req, res, next) => {
  try {
    const { page, limit, offset } = pageOf(req.query);
    const conditions = [];
    const values = [];
    if (CONSENT_STATUSES.includes(req.query.status)) {
      values.push(req.query.status);
      conditions.push(`c.status = $${values.length}`);
    }
    const search = String(req.query.search || '').trim();
    if (search) {
      conditions.push(searchCondition(values, search, p => `EXISTS (SELECT 1 FROM students s WHERE s.is_active = true
        AND wa_phone(s.mobile_number) = c.phone AND s.full_name ILIKE ${p})`, 'c.phone'));
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const { rows } = await pool.query(
      `SELECT c.phone, c.status, c.source, c.requested_at, c.opted_in_at, c.opted_out_at, c.updated_at,
              u.full_name AS updated_by_name,
              (SELECT string_agg(s.full_name, ', ' ORDER BY s.full_name) FROM students s
               WHERE s.is_active = true AND wa_phone(s.mobile_number) = c.phone) AS students
       FROM whatsapp_consents c
       LEFT JOIN users u ON u.id = c.updated_by
       ${where}
       ORDER BY c.updated_at DESC, c.phone
       LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    );
    const { rows: countRows } = await pool.query(`SELECT COUNT(*) FROM whatsapp_consents c ${where}`, values);
    res.json({ success: true, data: rows, meta: { page, limit, total: parseInt(countRows[0].count, 10) } });
  } catch (err) { next(err); }
};

// Admin changes consent by hand (e.g. agreed on a phone call, or a delivery problem)
exports.setConsent = async (req, res, next) => {
  try {
    const phone = wa.toWhatsAppPhone(req.params.phone);
    if (!phone) return res.status(400).json({ success: false, error: { code: 'VALIDATION', message: 'Not a valid Azerbaijani mobile number' } });
    const { status } = req.body;
    if (status !== 'opted_in' && status !== 'opted_out') {
      return res.status(400).json({ success: false, error: { code: 'VALIDATION', message: "status must be 'opted_in' or 'opted_out'" } });
    }
    const { rows } = await pool.query(
      `INSERT INTO whatsapp_consents (phone, status, source, opted_in_at, opted_out_at, updated_by, updated_at)
       VALUES ($1, $2::varchar, 'admin', CASE WHEN $2::varchar = 'opted_in' THEN NOW() END,
               CASE WHEN $2::varchar = 'opted_out' THEN NOW() END, $3, NOW())
       ON CONFLICT (phone) DO UPDATE SET
         status = EXCLUDED.status, source = 'admin', updated_by = EXCLUDED.updated_by, updated_at = NOW(),
         opted_in_at = COALESCE(EXCLUDED.opted_in_at, whatsapp_consents.opted_in_at),
         opted_out_at = COALESCE(EXCLUDED.opted_out_at, whatsapp_consents.opted_out_at)
       RETURNING phone, status, source, requested_at, opted_in_at, opted_out_at, updated_at`,
      [phone, status, req.user.id]
    );
    res.json({ success: true, data: rows[0] });
  } catch (err) { next(err); }
};
