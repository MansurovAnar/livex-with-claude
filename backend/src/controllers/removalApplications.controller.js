const pool = require('../config/database');
const { removeRegistration } = require('../services/registrationRemoval.service');

// LV#102: partners apply for a student's removal from an exam; an admin approves or rejects.

const errorBody = (code, message) => ({ success: false, error: { code, message } });
const NOT_FOUND = errorBody('NOT_FOUND', 'Application not found or already decided');

// Partner: apply for the removal of an own student from a scheduled or ongoing exam
exports.createByPartner = async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT r.amount_paid, e.status
       FROM registrations r
       JOIN students s ON s.id = r.student_id
       JOIN exams e ON e.id = r.exam_id
       WHERE r.id = $1 AND s.partner_id = $2 AND r.removed_at IS NULL AND e.is_active = true`,
      [req.params.id, req.user.id]
    );
    if (!rows[0]) return res.status(404).json(errorBody('NOT_FOUND', 'Registration not found'));
    if (!['scheduled', 'ongoing'].includes(rows[0].status)) {
      return res.status(409).json(errorBody('EXAM_CLOSED', 'Removal can only be requested for scheduled or ongoing exams'));
    }
    if (Number(rows[0].amount_paid) > 0) {
      return res.status(409).json(errorBody('HAS_PAYMENT', 'Students with a recorded payment cannot be removed from the exam'));
    }
    const { rows: created } = await pool.query(
      `INSERT INTO removal_applications (registration_id, requested_by, reason)
       VALUES ($1, $2, $3) RETURNING id, status, reason, created_at`,
      [req.params.id, req.user.id, req.body.reason]
    );
    res.status(201).json({ success: true, data: created[0] });
  } catch (err) {
    if (err.code === '23505') return res.status(409).json(errorBody('DUPLICATE', 'Removal of this student is already requested'));
    if (err.code === '22P02') return res.status(404).json(errorBody('NOT_FOUND', 'Registration not found')); // not a UUID
    next(err);
  }
};

// Admin: all applications, newest first (the page splits them by status)
exports.list = async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT a.id, a.reason, a.status, a.created_at, a.decided_at,
              s.full_name, s.student_number,
              e.title AS exam_title, e.scheduled_at,
              (r.amount_paid > 0) AS has_payment,
              p.full_name AS partner_name, d.full_name AS decided_by_name
       FROM removal_applications a
       JOIN registrations r ON r.id = a.registration_id
       JOIN students s ON s.id = r.student_id
       JOIN exams e ON e.id = r.exam_id
       LEFT JOIN users p ON p.id = a.requested_by
       LEFT JOIN users d ON d.id = a.decided_by
       WHERE e.is_active = true
       ORDER BY a.created_at DESC`
    );
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};

// Admin: number of pending applications, for the red dot in the menu
exports.countPending = async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT COUNT(*)::int AS count
       FROM removal_applications a
       JOIN registrations r ON r.id = a.registration_id
       JOIN exams e ON e.id = r.exam_id
       WHERE a.status = 'pending' AND e.is_active = true`
    );
    res.json({ success: true, data: rows[0] });
  } catch (err) { next(err); }
};

// Admin: approve — removes the student from the exam with the partner's reason
exports.approve = async (req, res, next) => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT registration_id, reason FROM removal_applications WHERE id = $1 AND status = 'pending' FOR UPDATE`,
      [req.params.id]
    );
    if (!rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json(NOT_FOUND);
    }
    // Also marks the application as approved
    const result = await removeRegistration(client, rows[0].registration_id, req.user.id, rows[0].reason);
    if (result.error) {
      await client.query('ROLLBACK');
      return res.status(result.status).json({ success: false, error: result.error });
    }
    await client.query('COMMIT');
    res.json({ success: true, data: { id: req.params.id, status: 'approved' } });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '22P02') return res.status(404).json(NOT_FOUND); // not a UUID
    next(err);
  } finally {
    client.release();
  }
};

// Admin: reject — the student stays in the exam
exports.reject = async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `UPDATE removal_applications SET status = 'rejected', decided_at = NOW(), decided_by = $2
       WHERE id = $1 AND status = 'pending'
       RETURNING id, status`,
      [req.params.id, req.user.id]
    );
    if (!rows[0]) return res.status(404).json(NOT_FOUND);
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    if (err.code === '22P02') return res.status(404).json(NOT_FOUND); // not a UUID
    next(err);
  }
};
