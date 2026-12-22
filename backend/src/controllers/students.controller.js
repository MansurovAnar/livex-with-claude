const pool = require('../config/database');
const { buildFullName, capitalizeName, generateStudentEmail } = require('../services/studentEmail.service');
const { dueAmountSql } = require('../services/coursePrice.service');
const { attendedSql } = require('../services/attendance.service');
const { STUDENT_NUMBER_RE, MAX_STUDENT_NUMBER } = require('../services/studentNumber.service');

const ALLOWED_PAGE_SIZES = [10, 25, 50];
const DEFAULT_PAGE_SIZE = 10;
const STUDENT_SECTORS = ['Azerbaijan', 'Rus'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STUDENT_COLS = 'id, student_number, full_name, email, mobile_number, class_level, sector, language, photo_url, created_at, '
  + 'is_course_student, discount_amount, is_free, discount_note';
// LV#114: consent status of the student's WhatsApp number (green tick for admin)
const WHATSAPP_CONSENT_SQL = '(SELECT wc.status FROM whatsapp_consents wc WHERE wc.phone = wa_phone(s.mobile_number)) AS whatsapp_consent';

// Paginated, searchable student list. `courseOnly` limits it to course students.
async function listStudents(req, res, next, { courseOnly = false } = {}) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const requestedLimit = parseInt(req.query.limit, 10);
    const limit = ALLOWED_PAGE_SIZES.includes(requestedLimit) ? requestedLimit : DEFAULT_PAGE_SIZE;
    const offset = (page - 1) * limit;

    const conditions = ['s.is_active = true'];
    const values = [];
    if (courseOnly) conditions.push('s.is_course_student = true');
    if (req.query.search) {
      values.push(`%${req.query.search}%`);
      const p = `$${values.length}`;
      conditions.push(`(s.full_name ILIKE ${p} OR s.student_number ILIKE ${p} OR s.email ILIKE ${p} OR s.mobile_number ILIKE ${p})`);
    }
    // LV#92 filters — all combine with AND. Invalid values are ignored.
    const classLevel = parseInt(req.query.class_level, 10);
    if (classLevel >= 1 && classLevel <= 11) {
      values.push(classLevel);
      conditions.push(`s.class_level = $${values.length}`);
    }
    if (STUDENT_SECTORS.includes(req.query.sector)) {
      values.push(req.query.sector);
      conditions.push(`s.sector = $${values.length}`);
    }
    // Attended any of the selected exams (comma-separated exam ids)
    const examIds = String(req.query.exam_ids || '').split(',').map(x => x.trim()).filter(x => UUID_RE.test(x));
    if (examIds.length) {
      values.push(examIds);
      conditions.push(`EXISTS (SELECT 1 FROM registrations r
        WHERE r.student_id = s.id AND r.exam_id = ANY($${values.length}::uuid[])
          AND r.removed_at IS NULL AND ${attendedSql('r')})`);
    }
    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    const { rows } = await pool.query(
      `SELECT ${STUDENT_COLS}, ${WHATSAPP_CONSENT_SQL} FROM students s ${whereClause}
       ORDER BY s.full_name LIMIT $${values.length + 1} OFFSET $${values.length + 2}`,
      [...values, limit, offset]
    );
    const { rows: countRows } = await pool.query(`SELECT COUNT(*) FROM students s ${whereClause}`, values);
    res.json({ success: true, data: rows, meta: { page, limit, total: parseInt(countRows[0].count, 10) } });
  } catch (err) { next(err); }
}

exports.list = (req, res, next) => listStudents(req, res, next);
exports.listCourse = (req, res, next) => listStudents(req, res, next, { courseOnly: true });

exports.get = async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT ${STUDENT_COLS} FROM students WHERE id = $1 AND is_active = true`,
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Student not found' } });
    res.json({ success: true, data: rows[0] });
  } catch (err) { next(err); }
};

// Every exam the student is registered for, newest exam first. Removed registrations
// are included (removed_at / removal_reason set) so the history is complete.
exports.listExams = async (req, res, next) => {
  try {
    const { rows: students } = await pool.query(
      'SELECT id FROM students WHERE id = $1 AND is_active = true',
      [req.params.id]
    );
    if (!students[0]) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Student not found' } });
    const { rows } = await pool.query(
      `SELECT r.id, r.amount_paid, r.payment_method, r.registered_at, r.removed_at, r.removal_reason,
              ${attendedSql('r')} AS is_attended,
              e.id AS exam_id, e.title, e.scheduled_at, e.exam_cost, e.status AS exam_status,
              ${dueAmountSql('e', 's')} AS due_amount
       FROM registrations r
       JOIN exams e ON e.id = r.exam_id
       JOIN students s ON s.id = r.student_id
       WHERE r.student_id = $1
       ORDER BY e.scheduled_at DESC, r.registered_at DESC`,
      [req.params.id]
    );
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};

// Latest student added by a reception user (LV#10) and the suggested next number
// (last + 1, keeping leading zeros). Both are null if reception hasn't added one yet.
exports.lastReceptionNumber = async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT s.student_number
       FROM students s
       JOIN users u ON u.id = s.created_by
       WHERE u.role = 'reception' AND s.is_active = true
       ORDER BY s.created_at DESC
       LIMIT 1`
    );
    const last = rows[0] ? rows[0].student_number : null;
    let nextNumber = null;
    if (last && STUDENT_NUMBER_RE.test(last)) {
      const n = Number(last) + 1;
      if (n <= MAX_STUDENT_NUMBER) nextNumber = String(n).padStart(last.length, '0');
    }
    res.json({ success: true, data: { student_number: last, next_student_number: nextNumber } });
  } catch (err) { next(err); }
};

// Preview of the email the next student with this name will get
exports.emailPreview = async (req, res, next) => {
  try {
    const email = await generateStudentEmail(pool, req.query.first_name, req.query.last_name);
    res.json({ success: true, data: { email } });
  } catch (err) { next(err); }
};

// full_name and email are built by the server; any client-sent values are ignored
exports.create = async (req, res, next) => {
  const { student_number, first_name, last_name, father_name, mobile_number, class_level, sector, language, photo_url } = req.body;
  const full_name = buildFullName(first_name, last_name, father_name);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const email = await generateStudentEmail(client, first_name, last_name, { lock: true });
    const { rows } = await client.query(
      `INSERT INTO students (student_number, full_name, email, mobile_number, class_level, sector, language, photo_url, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING ${STUDENT_COLS}`,
      [student_number, full_name, email, mobile_number || null, class_level || null, sector || null, language || null, photo_url || null,
        req.user.id]
    );
    await client.query('COMMIT');
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') return res.status(409).json({ success: false, error: { code: 'DUPLICATE', message: 'Student number or email already exists' } });
    next(err);
  } finally {
    client.release();
  }
};

exports.update = async (req, res, next) => {
  try {
    const allowed = ['student_number', 'full_name', 'email', 'mobile_number', 'class_level', 'sector', 'language', 'photo_url'];
    const fields = [];
    const values = [];
    let i = 1;
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        fields.push(`${key} = $${i++}`);
        values.push(key === 'full_name' ? capitalizeName(req.body[key]) : req.body[key]);
      }
    }
    if (!fields.length) return res.status(400).json({ success: false, error: { code: 'NO_FIELDS', message: 'No fields to update' } });
    fields.push('updated_at = NOW()');
    values.push(req.params.id);
    const { rows } = await pool.query(
      `UPDATE students SET ${fields.join(', ')} WHERE id = $${i} AND is_active = true RETURNING ${STUDENT_COLS}`,
      values
    );
    if (!rows[0]) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Student not found' } });
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    if (err.code === '23505' && String(err.constraint).includes('student_number')) {
      return res.status(409).json({ success: false, error: { code: 'DUPLICATE', message: 'Student number already in use' } });
    }
    if (err.code === '23505') return res.status(409).json({ success: false, error: { code: 'DUPLICATE', message: 'Email already in use' } });
    next(err);
  }
};

// FREE overrides the discount amount, so store 0 to keep the two consistent
const normalizeDiscount = (body) => (body.is_free === true ? { ...body, discount_amount: 0 } : body);

// Like create: full_name and email are built by the server from the name parts
exports.createCourse = async (req, res, next) => {
  const { student_number, first_name, last_name, father_name, mobile_number, class_level, sector, language, photo_url,
    discount_amount, is_free, discount_note } = normalizeDiscount(req.body);
  const full_name = buildFullName(first_name, last_name, father_name);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const email = await generateStudentEmail(client, first_name, last_name, { lock: true });
    const { rows } = await client.query(
      `INSERT INTO students (student_number, full_name, email, mobile_number, class_level, sector, language, photo_url,
                             is_course_student, discount_amount, is_free, discount_note, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, true, $9, $10, $11, $12) RETURNING ${STUDENT_COLS}`,
      [student_number, full_name, email, mobile_number || null, class_level || null, sector || null, language || null,
        photo_url || null, discount_amount, is_free, discount_note || null, req.user.id]
    );
    await client.query('COMMIT');
    res.status(201).json({ success: true, data: rows[0] });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505') return res.status(409).json({ success: false, error: { code: 'DUPLICATE', message: 'Student number or email already exists' } });
    next(err);
  } finally {
    client.release();
  }
};

exports.updateCourse = async (req, res, next) => {
  try {
    const body = normalizeDiscount(req.body);
    if (body.discount_note !== undefined) body.discount_note = body.discount_note || null;
    if (body.full_name !== undefined) body.full_name = capitalizeName(body.full_name);
    const allowed = ['student_number', 'full_name', 'email', 'mobile_number', 'class_level', 'sector', 'language', 'photo_url',
      'discount_amount', 'is_free', 'discount_note'];
    const fields = [];
    const values = [];
    let i = 1;
    for (const key of allowed) {
      if (body[key] !== undefined) { fields.push(`${key} = $${i++}`); values.push(body[key]); }
    }
    if (!fields.length) return res.status(400).json({ success: false, error: { code: 'NO_FIELDS', message: 'No fields to update' } });
    fields.push('updated_at = NOW()');
    values.push(req.params.id);
    const { rows } = await pool.query(
      `UPDATE students SET ${fields.join(', ')}
       WHERE id = $${i} AND is_active = true AND is_course_student = true RETURNING ${STUDENT_COLS}`,
      values
    );
    if (!rows[0]) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Course student not found' } });
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    if (err.code === '23505' && String(err.constraint).includes('student_number')) {
      return res.status(409).json({ success: false, error: { code: 'DUPLICATE', message: 'Student number already in use' } });
    }
    if (err.code === '23505') return res.status(409).json({ success: false, error: { code: 'DUPLICATE', message: 'Email already in use' } });
    next(err);
  }
};

exports.remove = async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `UPDATE students SET
         is_active      = false,
         full_name      = 'deleted_student',
         email          = 'deleted_' || id || '@deleted.local',
         student_number = 'DELETED_' || id,
         mobile_number  = '--',
         photo_url      = NULL,
         class_level    = NULL,
         sector         = '--',
         language       = '--',
         partner_id     = NULL,
         deleted_at     = NOW(),
         updated_at     = NOW()
       WHERE id = $1 AND is_active = true
       RETURNING id`,
      [req.params.id]
    );
    if (!rows[0]) return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'Student not found' } });
    res.json({ success: true });
  } catch (err) { next(err); }
};
