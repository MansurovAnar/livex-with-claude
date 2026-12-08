const pool = require('../config/database');
const bcrypt = require('bcryptjs');
const { isValidStudentNumber } = require('../services/studentNumber.service');
const { revokeUserSessions } = require('../services/auth.service');

const ROLES = ['admin', 'security', 'viewer', 'reception', 'partner', 'telesales'];
const MIN_PASSWORD_LENGTH = 8;

const badRequest = (res, message) => res.status(400).json({ success: false, error: { code: 'VALIDATION', message } });
// An admin must not lock themselves out (deactivate or demote their own account)
const selfLockout = res => res.status(400).json({
  success: false,
  error: { code: 'SELF_LOCKOUT', message: 'You cannot deactivate your own account or change your own role' },
});

const INITIAL_NUMBER_CONSTRAINT = 'partner_profiles_initial_student_number_key';

const invalidInitialNumber = res => res.status(400).json({
  success: false,
  error: { code: 'VALIDATION', message: 'Starting student number must be 1-7 digits' },
});
const invalidPartnerDetails = res => res.status(400).json({
  success: false,
  error: { code: 'VALIDATION', message: 'School, school address and a non-negative number of students are required' },
});
const initialNumberTaken = res => res.status(409).json({
  success: false,
  error: { code: 'DUPLICATE', message: 'Starting student number already used by another partner' },
});

exports.list = async (req, res, next) => {
  try {
    const { rows } = await pool.query(`
      SELECT u.id, u.full_name, u.email, u.role, u.is_active, u.created_at,
             pp.school, pp.school_address, pp.number_of_students, pp.initial_student_number
      FROM users u
      LEFT JOIN partner_profiles pp ON pp.user_id = u.id
      ORDER BY u.full_name
    `);
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};

exports.create = async (req, res, next) => {
  const { full_name, email, password, role, school, school_address, number_of_students } = req.body;
  if (typeof full_name !== 'string' || !full_name.trim()) return badRequest(res, 'Full name is required');
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return badRequest(res, 'A valid email is required');
  if (!ROLES.includes(role)) return badRequest(res, 'Invalid role');
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    return badRequest(res, `Password must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
  const initial_student_number = req.body.initial_student_number != null ? String(req.body.initial_student_number).trim() : '';
  if (role === 'partner' && !isValidStudentNumber(initial_student_number)) return invalidInitialNumber(res);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const hash = await bcrypt.hash(password, 12);
    const { rows } = await client.query(
      'INSERT INTO users (full_name, email, password_hash, role) VALUES ($1,$2,$3,$4) RETURNING id, full_name, email, role, created_at',
      [full_name, email, hash, role]
    );
    const user = rows[0];

    if (role === 'partner') {
      await client.query(
        'INSERT INTO partner_profiles (user_id, school, school_address, number_of_students, initial_student_number) VALUES ($1,$2,$3,$4,$5)',
        [user.id, school, school_address, Number(number_of_students) || 0, initial_student_number]
      );
      user.school = school;
      user.school_address = school_address;
      user.number_of_students = Number(number_of_students) || 0;
      user.initial_student_number = initial_student_number;
    }

    await client.query('COMMIT');
    res.status(201).json({ success: true, data: user });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505' && err.constraint === INITIAL_NUMBER_CONSTRAINT) return initialNumberTaken(res);
    if (err.code === '23505') return res.status(409).json({ success: false, error: { code: 'DUPLICATE', message: 'Email already in use' } });
    next(err);
  } finally {
    client.release();
  }
};

exports.update = async (req, res, next) => {
  const { full_name, email, role, is_active } = req.body;
  if (role != null && !ROLES.includes(role)) return badRequest(res, 'Invalid role');
  if (is_active != null && typeof is_active !== 'boolean') return badRequest(res, 'is_active must be true or false');
  if (req.params.id === req.user.id && (is_active === false || (role != null && role !== req.user.role))) return selfLockout(res);
  const hasInitial = req.body.initial_student_number !== undefined;
  const initial_student_number = hasInitial ? String(req.body.initial_student_number ?? '').trim() : null;
  if (hasInitial && !isValidStudentNumber(initial_student_number)) return invalidInitialNumber(res);

  // Partner profile fields: only the ones sent are updated
  const profile = {};
  if (hasInitial) profile.initial_student_number = initial_student_number;
  if (req.body.school !== undefined) profile.school = String(req.body.school ?? '').trim();
  if (req.body.school_address !== undefined) profile.school_address = String(req.body.school_address ?? '').trim();
  if (req.body.number_of_students !== undefined) {
    const raw = req.body.number_of_students;
    profile.number_of_students = raw === '' || raw === null ? NaN : Number(raw);
  }
  if (profile.school === '' || profile.school_address === ''
      || (profile.number_of_students !== undefined && !(Number.isInteger(profile.number_of_students) && profile.number_of_students >= 0))) {
    return invalidPartnerDetails(res);
  }
  const profileCols = Object.keys(profile);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: before } = await client.query('SELECT role, is_active FROM users WHERE id = $1 FOR UPDATE', [req.params.id]);
    const { rows } = await client.query(
      `UPDATE users SET
        full_name = COALESCE($1, full_name),
        email = COALESCE($2, email),
        role = COALESCE($3, role),
        is_active = COALESCE($4, is_active),
        updated_at = NOW()
       WHERE id = $5 RETURNING id, full_name, email, role, is_active`,
      [full_name, email, role, is_active, req.params.id]
    );
    if (!rows[0]) {
      await client.query('ROLLBACK');
      return res.status(404).json({ success: false, error: { code: 'NOT_FOUND', message: 'User not found' } });
    }
    const user = rows[0];
    // Deactivation or a role change ends the user's sessions (refresh tokens), so they cannot
    // keep using the old role; an access token already issued still expires within its short TTL.
    if (user.role !== before[0].role || (before[0].is_active && !user.is_active)) {
      await revokeUserSessions(client, user.id);
    }

    if (profileCols.length) {
      const sets = profileCols.map((col, i) => `${col} = $${i + 1}`).join(', ');
      const { rows: prof } = await client.query(
        `UPDATE partner_profiles SET ${sets}, updated_at = NOW()
         WHERE user_id = $${profileCols.length + 1}
         RETURNING school, school_address, number_of_students, initial_student_number`,
        [...profileCols.map(col => profile[col]), req.params.id]
      );
      if (!prof[0]) {
        await client.query('ROLLBACK');
        return res.status(400).json({ success: false, error: { code: 'NOT_PARTNER', message: 'User has no partner profile' } });
      }
      Object.assign(user, prof[0]);
    }

    await client.query('COMMIT');
    res.json({ success: true, data: user });
  } catch (err) {
    await client.query('ROLLBACK');
    if (err.code === '23505' && err.constraint === INITIAL_NUMBER_CONSTRAINT) return initialNumberTaken(res);
    if (err.code === '23505') return res.status(409).json({ success: false, error: { code: 'DUPLICATE', message: 'Email already in use' } });
    next(err);
  } finally {
    client.release();
  }
};

exports.remove = async (req, res, next) => {
  if (req.params.id === req.user.id) return selfLockout(res);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('UPDATE users SET is_active = false, updated_at = NOW() WHERE id = $1', [req.params.id]);
    await revokeUserSessions(client, req.params.id);
    await client.query('COMMIT');
    res.json({ success: true });
  } catch (err) {
    await client.query('ROLLBACK');
    next(err);
  } finally {
    client.release();
  }
};
