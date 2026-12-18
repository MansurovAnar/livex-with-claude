const pool = require('../config/database');
const { capitalizeName } = require('../services/studentEmail.service');

// LV#35: "Become Partner" applications from the public landing page form.

const NOT_FOUND = { success: false, error: { code: 'NOT_FOUND', message: 'Application not found or already contacted' } };

// Public: submit an application (no login)
exports.createPublic = async (req, res, next) => {
  try {
    const { address, mobile_number, contact_method, call_time, heard_from } = req.body;
    const [firstName, lastName, fatherName] = [req.body.first_name, req.body.last_name, req.body.father_name]
      .map(v => capitalizeName(v.replace(/\s+/g, ' ')));

    // Same person applying twice while the first application is still waiting
    const { rows: dup } = await pool.query(
      `SELECT 1 FROM partner_applications
       WHERE status = 'new' AND mobile_number = $1 AND lower(first_name) = lower($2) AND lower(last_name) = lower($3)`,
      [mobile_number, firstName, lastName]
    );
    if (dup[0]) {
      return res.status(409).json({ success: false, error: { code: 'DUPLICATE', message: 'You have already applied to become a partner' } });
    }

    await pool.query(
      `INSERT INTO partner_applications
         (first_name, last_name, father_name, address, mobile_number, contact_method, call_time, heard_from, whatsapp_consent_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())`,
      [firstName, lastName, fatherName, address.replace(/\s+/g, ' '), mobile_number, contact_method, call_time, heard_from]
    );
    res.status(201).json({ success: true });
  } catch (err) { next(err); }
};

// Admin: all applications, newest first (the page splits them by status)
exports.list = async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `SELECT a.id, a.first_name, a.last_name, a.father_name, a.address, a.mobile_number, a.contact_method,
              a.call_time, a.heard_from, a.status, a.created_at, a.contacted_at, u.full_name AS contacted_by_name
       FROM partner_applications a
       LEFT JOIN users u ON u.id = a.contacted_by
       ORDER BY a.created_at DESC`
    );
    res.json({ success: true, data: rows });
  } catch (err) { next(err); }
};

// Admin: number of new applications, for the sidebar badge
exports.countNew = async (req, res, next) => {
  try {
    const { rows } = await pool.query(`SELECT COUNT(*)::int AS count FROM partner_applications WHERE status = 'new'`);
    res.json({ success: true, data: rows[0] });
  } catch (err) { next(err); }
};

// Admin: "Contacted" moves the application to "Contacted Partner applications"
exports.markContacted = async (req, res, next) => {
  try {
    const { rows } = await pool.query(
      `WITH upd AS (
         UPDATE partner_applications SET status = 'contacted', contacted_at = NOW(), contacted_by = $2
         WHERE id = $1 AND status = 'new'
         RETURNING id, status, contacted_at, contacted_by
       )
       SELECT upd.id, upd.status, upd.contacted_at, u.full_name AS contacted_by_name
       FROM upd LEFT JOIN users u ON u.id = upd.contacted_by`,
      [req.params.id, req.user.id]
    );
    if (!rows[0]) return res.status(404).json(NOT_FOUND);
    res.json({ success: true, data: rows[0] });
  } catch (err) {
    if (err.code === '22P02') return res.status(404).json(NOT_FOUND); // not a UUID
    next(err);
  }
};
