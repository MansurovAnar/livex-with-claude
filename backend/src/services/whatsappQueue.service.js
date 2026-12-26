// LV#116: queue for bulk WhatsApp messages. Waiting messages are rows of whatsapp_messages
// with status 'queued'; one worker in this process sends them one at a time, within the
// daily limit and the sending hours (config/whatsapp.js).
const pool = require('../config/database');
const logger = require('../utils/logger');
const cfg = require('../config/whatsapp');
const wa = require('./whatsapp.service');
const { attendedSql } = require('./attendance.service');
const { freeStudentSql } = require('./coursePrice.service');

const MAX_ATTEMPTS = 5;
const MAX_SLOWDOWN_MIN = 60;
const ERROR_WAIT_MS = 60000;

// Adds one message to the queue. The caller passes the number's consent status and a
// dedupeKey: the same key can't wait in the queue twice. delaySec: not sent before that.
// Returns { status, error }.
async function enqueue({ phone: rawPhone, template, values, studentId, examId, sentBy, consent, dedupeKey, delaySec = 0 }) {
  const base = { direction: 'out', template, student_id: studentId, exam_id: examId, sent_by: sentBy };
  const phone = wa.toWhatsAppPhone(rawPhone);
  if (!phone) return wa.logMessage(pool, { ...base, phone: rawPhone || '—', status: 'skipped', error: 'Invalid number' });
  const blocked = wa.consentError(template, consent);
  if (blocked) return wa.logMessage(pool, { ...base, phone, status: 'skipped', error: blocked });
  // Never leave messages waiting on a server that doesn't send: they'd go out if it's turned on later
  if (!cfg.enabled) return wa.logMessage(pool, { ...base, phone, status: 'not_sent', error: wa.SENDING_OFF });
  if (!wa.isConfigured()) return wa.logMessage(pool, { ...base, phone, status: 'failed', error: wa.NOT_CONFIGURED });

  const { rows } = await pool.query(
    `INSERT INTO whatsapp_messages (direction, phone, template, params, student_id, exam_id, status, next_attempt_at, dedupe_key, sent_by)
     VALUES ('out', $1, $2, $3, $4, $5, 'queued', NOW() + $8::int * INTERVAL '1 second', $6, $7)
     ON CONFLICT (dedupe_key) WHERE status IN ('queued', 'sending') DO NOTHING
     RETURNING status, error`,
    [phone, template, values, studentId, examId, dedupeKey, sentBy, delaySec]
  );
  return rows[0] || { status: 'skipped', error: 'Already in the queue' };
}

// ── State ──

const bakuHour = () => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Baku', hour: '2-digit', hourCycle: 'h23' }).format(new Date()));
function withinSendHours() {
  const hour = bakuHour();
  return hour >= cfg.sendHours.from && hour < cfg.sendHours.to;
}

// Different numbers messaged in the last 24 hours, one-by-one sends included
async function numbersLast24h() {
  const { rows } = await pool.query(
    `SELECT COUNT(DISTINCT phone)::int AS n FROM whatsapp_messages
     WHERE direction = 'out' AND sent_at > NOW() - INTERVAL '24 hours'`
  );
  return rows[0].n;
}

async function getPause() {
  const { rows } = await pool.query(
    `SELECT q.paused AND (q.resume_at IS NULL OR q.resume_at > NOW()) AS paused, q.reason, q.resume_at, u.full_name AS paused_by_name
     FROM whatsapp_queue_state q LEFT JOIN users u ON u.id = q.updated_by`
  );
  return rows[0];
}

async function getStatus() {
  const [pause, sent24h, { rows }] = await Promise.all([
    getPause(),
    numbersLast24h(),
    pool.query(`SELECT COUNT(*)::int AS waiting FROM whatsapp_messages WHERE status = 'queued'`),
  ]);
  return {
    enabled: cfg.enabled && wa.isConfigured(),
    waiting: rows[0].waiting,
    paused: pause.paused,
    reason: pause.paused ? pause.reason : null,
    resume_at: pause.paused ? pause.resume_at : null,
    paused_by_name: pause.paused ? pause.paused_by_name : null,
    sent_24h: sent24h,
    daily_limit: cfg.dailyLimit,
    send_hours: cfg.sendHours,
    within_send_hours: withinSendHours(),
    interval_ms: cfg.sendIntervalMs,
  };
}

async function setPaused(paused, userId) {
  await pool.query(
    'UPDATE whatsapp_queue_state SET paused = $1, reason = NULL, resume_at = NULL, updated_by = $2, updated_at = NOW()',
    [paused, userId]
  );
}

async function cancelAll() {
  const { rowCount } = await pool.query(`UPDATE whatsapp_messages SET status = 'cancelled', status_at = NOW() WHERE status = 'queued'`);
  return rowCount;
}

// ── Worker ──

// Rows left in 'sending' by a crash or restart. We can't know if Meta got them, so they
// are never sent again automatically.
async function failInterrupted() {
  const { rows } = await pool.query(
    `SELECT id, phone, template FROM whatsapp_messages
     WHERE status = 'sending' AND claimed_at < NOW() - INTERVAL '2 minutes'`
  );
  for (const row of rows) await wa.markFailed(row, wa.sendError('Interrupted while sending — may have been sent', 'uncertain'));
}

// Takes the next message. Committed at once, so no lock is held during the API call.
async function claimNext() {
  const { rows } = await pool.query(
    `UPDATE whatsapp_messages SET status = 'sending', claimed_at = NOW(), status_at = NOW(), attempts = attempts + 1
     WHERE id = (SELECT id FROM whatsapp_messages
                 WHERE status = 'queued' AND next_attempt_at <= NOW()
                 ORDER BY next_attempt_at, created_at, id
                 LIMIT 1 FOR UPDATE SKIP LOCKED)
     RETURNING id, phone, template, params, attempts, student_id, exam_id`
  );
  return rows[0];
}

// Marketing messages (LV#125) have no exam: the number must still agree, belong to a
// student, and not have got this message yet
async function marketingSkipReason(row) {
  const { rows } = await pool.query(
    `SELECT (SELECT status FROM whatsapp_consents WHERE phone = $1) AS consent,
            EXISTS (SELECT 1 FROM students s WHERE s.is_active = true AND wa_phone(s.mobile_number) = $1) AS has_student,
            EXISTS (SELECT 1 FROM whatsapp_messages m
                    WHERE m.phone = $1 AND m.template = $2 AND m.id <> $3 AND m.status = ANY($4)) AS already_sent`,
    [row.phone, row.template, row.id, wa.DELIVERED_STATUSES]
  );
  const { consent, has_student, already_sent } = rows[0];
  if (!has_student) return 'No student with this number any more';
  if (already_sent) return 'Already sent';
  return wa.consentError(row.template, consent);
}

// Things can change while a message waits: STOP from the parent, student removed, tagged
// FREE or attendance unticked, asked one by one meanwhile. Returns why not to send, or null.
async function skipReason(row) {
  if (cfg.marketingTemplates.includes(row.template)) return marketingSkipReason(row);
  const { rows } = await pool.query(
    `SELECT (SELECT status FROM whatsapp_consents WHERE phone = $1) AS consent,
            (SELECT ${attendedSql('r')} FROM registrations r
             WHERE r.student_id = $2 AND r.exam_id = $3 AND r.removed_at IS NULL LIMIT 1) AS attended,
            (SELECT ${freeStudentSql('s')} FROM students s WHERE s.id = $2) AS is_free,
            EXISTS (SELECT 1 FROM whatsapp_messages m
                    WHERE m.exam_id = $3 AND m.template = 'exam_results' AND m.student_id = $2 AND m.id <> $4
                      AND m.status = ANY($5)) AS results_sent`,
    [row.phone, row.student_id, row.exam_id, row.id, wa.DELIVERED_STATUSES]
  );
  const { consent, attended, is_free, results_sent } = rows[0];
  if (attended === null) return 'Not registered to the exam any more';
  if (!attended) return 'Did not attend';
  if (row.template === 'exam_results' && is_free) return 'FREE student';
  if (row.template === 'exam_results' && results_sent) return 'Already sent';
  if (row.template === 'consent_request' && consent === 'pending') return 'Already asked';
  return wa.consentError(row.template, consent);
}

async function requeue(row, { error, delayMin = 0, countAttempt = true }) {
  await pool.query(
    `UPDATE whatsapp_messages
     SET status = 'queued', error = $2, status_at = NOW(), attempts = attempts - $4::int,
         next_attempt_at = CASE WHEN $3::int > 0 THEN NOW() + $3::int * INTERVAL '1 minute' ELSE next_attempt_at END
     WHERE id = $1 AND status = 'sending'`,
    [row.id, error.slice(0, 1000), delayMin, countAttempt ? 0 : 1]
  );
}

async function handleSendError(row, err) {
  logger.warn('WhatsApp queue send failed', { template: row.template, kind: err.kind, attempt: row.attempts, error: err.message });
  if (err.kind === 'pause') {
    await wa.pauseQueue(err.message);
    await requeue(row, { error: err.message, countAttempt: false });
  } else if (err.kind === 'throttle') {
    // Slow down the whole queue: 2, 4, 8 … 60 minutes. The row keeps its place, so it's
    // tried first again and its attempts keep growing until Meta accepts it.
    const minutes = Math.min(2 ** row.attempts, MAX_SLOWDOWN_MIN);
    await wa.pauseQueue(err.message, new Date(Date.now() + minutes * 60000));
    await requeue(row, { error: err.message });
  } else if (err.kind === 'retry' && row.attempts < MAX_ATTEMPTS) {
    await requeue(row, { error: err.message, delayMin: 2 ** (row.attempts - 1) });
  } else {
    await wa.markFailed(row, err);
  }
}

// One step of the worker. Returns how long to wait before the next one.
async function tick() {
  await failInterrupted();
  if ((await getPause()).paused || !withinSendHours() || (await numbersLast24h()) >= cfg.dailyLimit) return cfg.sendIntervalMs;
  const row = await claimNext();
  if (!row) return cfg.sendIntervalMs;

  const reason = await skipReason(row);
  if (reason) {
    await pool.query(`UPDATE whatsapp_messages SET status = 'skipped', error = $2, status_at = NOW() WHERE id = $1`, [row.id, reason]);
    return 0;
  }
  try {
    await wa.deliver(row);
  } catch (err) {
    if (!err.kind) throw err;
    await handleSendError(row, err);
  }
  return cfg.sendIntervalMs;
}

let timer = null;
let running = null; // promise of the current tick
let stopped = true;

function schedule(ms) {
  if (stopped) return;
  timer = setTimeout(() => {
    running = tick()
      .catch(err => {
        logger.error('WhatsApp queue error', { error: err.message });
        return ERROR_WAIT_MS;
      })
      .then(schedule);
  }, ms);
}

function start() {
  if (!cfg.enabled || !wa.isConfigured() || !stopped) return;
  stopped = false;
  schedule(cfg.sendIntervalMs);
}

// Waits for the message that is being sent right now
async function stop() {
  stopped = true;
  clearTimeout(timer);
  await running;
}

module.exports = { enqueue, getStatus, setPaused, cancelAll, start, stop };
