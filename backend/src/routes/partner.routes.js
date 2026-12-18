const router = require('express').Router();
const pool = require('../config/database');
const authenticate = require('../middleware/authenticate');
const authorize = require('../middleware/authorize');
const { getNextStudentNumber } = require('../services/studentNumber.service');
const { cleanNamePart, buildFullName, generateStudentEmail } = require('../services/studentEmail.service');
const { resolveExtraDetail } = require('../services/examExtraDetail.service');
const { removedRegistrationError } = require('../services/registrationRemoval.service');
const { dueAmountSql } = require('../services/coursePrice.service');
const { attendedSql } = require('../services/attendance.service');
const validate = require('../middleware/validate');
const { createRemovalApplicationSchema } = require('../validators/removalApplication.validator');
const removalApplicationsCtrl = require('../controllers/removalApplications.controller');

router.use(authenticate, authorize('partner'));

// ── My Students ──────────────────────────────────────────────────────────────

router.get('/students', async (req, res, next) => {
  try {
    const { search } = req.query;
    const params = [req.user.id];
    let query = `
      SELECT id, full_name, student_number, email, mobile_number,
             class_level, sector, language, created_at
      FROM students
      WHERE partner_id = $1 AND is_active = true
    `;
    if (search) {
      query += ` AND (full_name ILIKE $2 OR student_number ILIKE $2 OR email ILIKE $2 OR mobile_number ILIKE $2)`;
      params.push(`%${search}%`);
    }
    query += ' ORDER BY full_name';
    const { rows } = await pool.query(query, params);
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
});

// Preview of the number the next added student will get
router.get('/students/next-number', async (req, res, next) => {
  try {
    const student_number = await getNextStudentNumber(pool, req.user.id);
    res.json({ success: true, data: { student_number } });
  } catch (err) { next(err); }
});

// Preview of the email the next student with this name will get
router.get('/students/email-preview', async (req, res, next) => {
  try {
    const email = await generateStudentEmail(pool, req.query.first_name, req.query.last_name);
    res.json({ success: true, data: { email } });
  } catch (err) { next(err); }
});

// True when an active course student has this Name + Surname (father name is not compared):
// the course student's full name ("Name Surname [Father]") equals or starts with "Name Surname ",
// case-insensitive, extra spaces ignored. LV#65.
async function isCourseStudentName(db, firstName, lastName) {
  if (!cleanNamePart(firstName) || !cleanNamePart(lastName)) return false;
  const name = buildFullName(firstName, lastName);
  const { rowCount } = await db.query(
    `SELECT 1 FROM (
       SELECT lower(regexp_replace(btrim(full_name), '\\s+', ' ', 'g')) AS name
       FROM students
       WHERE is_course_student = true AND is_active = true
     ) s
     WHERE s.name = lower($1) OR left(s.name, length(lower($1)) + 1) = lower($1) || ' '
     LIMIT 1`,
    [name]
  );
  return rowCount > 0;
}

// Live check while the Add Student form is filled: is this Name + Surname a course student?
router.get('/students/course-match', async (req, res, next) => {
  try {
    const { first_name, last_name } = req.query;
    const tooLong = [first_name, last_name].some(v => cleanNamePart(v).length > 50);
    const is_course_student = !tooLong && await isCourseStudentName(pool, first_name, last_name);
    res.json({ success: true, data: { is_course_student } });
  } catch (err) { next(err); }
});

// Own active students whose full name contains every typed name part (2+ letters) — shown
// as information while the partner fills the Add Student form
router.get('/students/similar', async (req, res, next) => {
  try {
    const terms = [req.query.first_name, req.query.last_name]
      .map(cleanNamePart)
      .filter(v => v.length >= 2 && v.length <= 50);
    if (!terms.length) return res.json({ success: true, data: [] });
    const params = [req.user.id];
    const conditions = terms.map(term => {
      params.push(`%${term.replace(/[\\%_]/g, ch => `\\${ch}`)}%`);
      return `full_name ILIKE $${params.length}`;
    });
    const { rows } = await pool.query(
      `SELECT id, full_name, student_number, mobile_number
       FROM students
       WHERE partner_id = $1 AND is_active = true AND ${conditions.join(' AND ')}
       ORDER BY full_name
       LIMIT 5`,
      params
    );
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
});

// student_number, full_name and email are built by the server; any client-sent values are ignored.
// If the partner already has an active student with the same Name + Surname + Father name
// (case-insensitive, extra spaces ignored) the add is refused with DUPLICATE_STUDENT and the
// matches; the partner resends with confirm_duplicate: true to add the student anyway.
// A Name + Surname matching an active course student is always refused with COURSE_STUDENT.
router.post('/students', async (req, res, next) => {
  const { first_name, last_name, father_name, mobile_number, class_level, sector, language, confirm_duplicate } = req.body;
  if (!cleanNamePart(first_name) || !cleanNamePart(last_name)) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION', message: 'Name and surname are required' } });
  }
  if ([first_name, last_name, father_name].some(v => cleanNamePart(v).length > 50)) {
    return res.status(400).json({ success: false, error: { code: 'VALIDATION', message: 'Name parts must be at most 50 characters' } });
  }
  const full_name = buildFullName(first_name, last_name, father_name);
  const client = await pool.connect();
  let student_number;
  try {
    await client.query('BEGIN');
    // lock the partner row so concurrent adds get sequential numbers
    student_number = await getNextStudentNumber(client, req.user.id, { lock: true });
    // Course students are registered by reception, never by partners — no override
    if (await isCourseStudentName(client, first_name, last_name)) {
      await client.query('ROLLBACK');
      return res.status(409).json({
        success: false,
        error: { code: 'COURSE_STUDENT', message: "This student is course's own student, so ask Reception to add this student to the exam" },
      });
    }
    if (confirm_duplicate !== true) {
      const { rows: duplicates } = await client.query(
        `SELECT id, full_name, student_number, mobile_number
         FROM students
         WHERE partner_id = $1 AND is_active = true
           AND lower(regexp_replace(btrim(full_name), '\\s+', ' ', 'g')) = lower($2)
         ORDER BY created_at`,
        [req.user.id, full_name]
      );
      if (duplicates.length) {
        await client.query('ROLLBACK');
        return res.status(409).json({
          success: false,
          error: { code: 'DUPLICATE_STUDENT', message: 'This student already exists in your list', students: duplicates },
        });
      }
    }
    const email = await generateStudentEmail(client, first_name, last_name, { lock: true });
    const { rows } = await client.query(
      `INSERT INTO students (student_number, full_name, email, mobile_number, class_level, sector, language, partner_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING id, student_number, full_name, email, mobile_number, class_level, sector, language, created_at`,
      [student_number, full_name, email, mobile_number || null, class_level || null, sector || null, language || null, req.user.id]
    );
    await client.query('COMMIT');
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505' && String(err.constraint).includes('student_number')) {
      return res.status(409).json({ success: false, error: { code: 'DUPLICATE', message: `Student number ${student_number} is already used by another student. Ask admin to change your starting number.` } });
    }
    if (err.code === '23505') return res.status(409).json({ success: false, error: { code: 'DUPLICATE', message: 'Email already exists' } });
    next(err);
  } finally {
    client.release();
  }
});

// ── Exams (available for registration) ───────────────────────────────────────

router.get('/exams', async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT e.*, et.name AS exam_type_name, et.extra_details AS exam_type_extra_details
       FROM exams e
       JOIN partner_profiles pp ON pp.user_id = $1
       LEFT JOIN exam_types et ON et.id = e.exam_type_id
       WHERE e.status IN ('scheduled','ongoing') AND e.is_active = true
         AND (e.exam_location = pp.school OR e.exam_location = 'General')
       ORDER BY e.scheduled_at`,
      [req.user.id]
    );
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
});

// ── Register own student to exam ──────────────────────────────────────────────

router.post('/exams/:examId/register', async (req, res, next) => {
  try {
    const { student_id, seat_number, room_number, extra_detail } = req.body;
    // Verify student belongs to this partner
    const { rows: owned } = await pool.query(
      'SELECT id FROM students WHERE id = $1 AND partner_id = $2 AND is_active = true',
      [student_id, req.user.id]
    );
    if (!owned.length) {
      return res.status(403).json({ success: false, error: { code: 'FORBIDDEN', message: 'Student does not belong to your school' } });
    }
    // Only exams the partner can see (own school or 'General', active) — same filter as GET /exams.
    // Partners can only register to scheduled exams; registration closes once an exam is ongoing
    const { rows: examRows } = await pool.query(
      `SELECT e.status
       FROM exams e
       JOIN partner_profiles pp ON pp.user_id = $2
       WHERE e.id = $1 AND e.is_active = true
         AND (e.exam_location = pp.school OR e.exam_location = 'General')`,
      [req.params.examId, req.user.id]
    );
    if (!examRows[0]) {
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Exam not found' } });
    }
    if (examRows[0].status !== 'scheduled') {
      return res.status(409).json({ success: false, error: { code: 'REGISTRATION_CLOSED', message: `Registration is closed — exam is ${examRows[0].status}` } });
    }
    const removed = await removedRegistrationError(pool, req.params.examId, student_id, { canRestore: false });
    if (removed) return res.status(409).json(removed);
    const extra = await resolveExtraDetail(pool, req.params.examId, extra_detail);
    if (extra.error) {
      return res.status(extra.status).json({ success: false, error: { code: extra.status === 404 ? 'NOT_FOUND' : 'VALIDATION', message: extra.error } });
    }
    const { rows } = await pool.query(
      `INSERT INTO registrations (exam_id, student_id, seat_number, room_number, extra_detail, registered_by)
       VALUES ($1,$2,$3,$4,$5,$6)
       RETURNING *`,
      [req.params.examId, student_id, seat_number || null, room_number || null, extra.value, req.user.id]
    );
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ success: false, error: { code: 'DUPLICATE', message: 'Student already registered for this exam' } });
    next(err);
  }
});

// ── Students registered to a specific exam (partner's own students only) ──────

router.get('/exams/:examId/students', async (req, res, next) => {
  try {
    const { rows } = await pool.query(`
      SELECT r.id, r.seat_number, r.room_number, r.registered_at, r.extra_detail,
             s.full_name, s.student_number, s.email, s.class_level, s.sector, s.language,
             e.title AS exam_title, e.scheduled_at, e.exam_location, e.status AS exam_status,
             (r.amount_paid > 0) AS has_payment, ra.status AS removal_status,
             et.extra_details AS exam_type_extra_details
      FROM registrations r
      JOIN students s ON s.id = r.student_id
      JOIN exams e ON e.id = r.exam_id
      LEFT JOIN exam_types et ON et.id = e.exam_type_id
      -- Latest removal application (LV#102)
      LEFT JOIN LATERAL (
        SELECT a.status FROM removal_applications a
        WHERE a.registration_id = r.id ORDER BY a.created_at DESC LIMIT 1
      ) ra ON true
      WHERE s.partner_id = $1 AND r.exam_id = $2 AND r.removed_at IS NULL
      ORDER BY s.full_name
    `, [req.user.id, req.params.examId]);
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
});

// Apply for an own student's removal from the exam { reason }; an admin approves it (LV#102)
router.post('/registrations/:id/removal-application', validate(createRemovalApplicationSchema), removalApplicationsCtrl.createByPartner);

// ── Payments: own students' registrations ─────────────────────────────────────

router.get('/payments', async (req, res, next) => {
  try {
    const [paymentsResult, profileResult] = await Promise.all([
      pool.query(`
        SELECT r.id, r.amount_paid, r.registered_at, r.seat_number, r.room_number,
               ${attendedSql('r')} AS is_attended,
               s.full_name, s.student_number,
               e.title AS exam_title, e.scheduled_at, e.exam_cost, e.exam_location, e.status AS exam_status
        FROM registrations r
        JOIN students s ON s.id = r.student_id
        JOIN exams e ON e.id = r.exam_id
        WHERE s.partner_id = $1 AND r.removed_at IS NULL
        ORDER BY r.registered_at DESC
      `, [req.user.id]),
      pool.query(
        'SELECT bonus_balance FROM partner_profiles WHERE user_id = $1',
        [req.user.id]
      ),
    ]);
    res.json({
      success: true,
      data: paymentsResult.rows,
      meta: { bonus_balance: Number(profileResult.rows[0]?.bonus_balance ?? 0) },
    });
  } catch (err) { next(err); }
});

// ── Leaderboard (LV#38): all active partners ranked by paid registrations ─────
// Counts registrations of each partner's students in completed exams that are
// actually and fully paid (amount_paid > 0 and >= the price owed). Removed
// registrations and inactive exams don't count. Partners with 0 are left out.
// Only names and counts are exposed.

const DUE = dueAmountSql('e', 's');

router.get('/leaderboard', async (req, res, next) => {
  try {
    const { rows } = await pool.query(`
      SELECT u.full_name, (u.id = $1) AS is_me,
             COUNT(e.id)::int AS paid_registrations
      FROM users u
      LEFT JOIN students s ON s.partner_id = u.id
      LEFT JOIN registrations r ON r.student_id = s.id AND r.removed_at IS NULL
      LEFT JOIN exams e ON e.id = r.exam_id AND e.status = 'completed' AND e.is_active = true
                       AND r.amount_paid > 0 AND r.amount_paid >= ${DUE}
      WHERE u.role = 'partner' AND u.is_active = true
      GROUP BY u.id
      HAVING COUNT(e.id) > 0
      ORDER BY paid_registrations DESC, u.full_name
    `, [req.user.id]);
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
});

// ── Bonuses: own totals + bonus payouts received from admin ───────────────────

router.get('/bonus', async (req, res, next) => {
  try {
    const [profileRes, paymentsRes] = await Promise.all([
      pool.query('SELECT bonus_balance FROM partner_profiles WHERE user_id = $1', [req.user.id]),
      pool.query(`
        SELECT id, amount, note, paid_at
        FROM partner_bonus_payments
        WHERE partner_id = $1
        ORDER BY paid_at DESC
      `, [req.user.id]),
    ]);
    const remaining = Number(profileRes.rows[0]?.bonus_balance ?? 0);
    const payments = paymentsRes.rows;
    const total_received = payments.reduce((s, p) => s + Number(p.amount), 0);
    res.json({
      success: true,
      data: { total_earned: remaining + total_received, total_received, remaining, payments },
    });
  } catch (err) { next(err); }
});

module.exports = router;
