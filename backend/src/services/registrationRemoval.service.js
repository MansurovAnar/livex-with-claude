// If the student was removed from the exam, returns the 409 error body that refuses
// registering them again (they must be restored instead); otherwise null.
async function removedRegistrationError(db, examId, studentId, { canRestore }) {
  const { rows } = await db.query(
    `SELECT e.id AS exam_id, e.title AS exam_title
     FROM registrations r
     JOIN exams e ON e.id = r.exam_id
     WHERE r.exam_id = $1 AND r.student_id = $2 AND r.removed_at IS NOT NULL`,
    [examId, studentId]
  );
  if (!rows[0]) return null;
  const { exam_id, exam_title } = rows[0];
  const restoreHint = canRestore
    ? ' You can restore this student from the exam\'s "Removed students" list.'
    : ' Contact reception to restore this student.';
  return {
    success: false,
    error: {
      code: 'REMOVED_FROM_EXAM',
      message: `This student is removed from ${exam_title} exam.${restoreHint}`,
      details: { exam_id, exam_title },
    },
  };
}

// Soft-removes a student from an exam: only unpaid registrations; the seat and room are
// freed so they can be given to someone else. A pending removal application of the
// registration (LV#102) is closed as approved in the same statement.
// Returns { data } or { status, error }.
async function removeRegistration(db, registrationId, userId, reason) {
  const { rows } = await db.query(
    `WITH removed AS (
       UPDATE registrations
       SET removed_at = NOW(), removed_by = $2, removal_reason = $3, seat_number = NULL, room_number = NULL
       WHERE id = $1 AND removed_at IS NULL AND amount_paid = 0
       RETURNING id, removed_at, removal_reason
     ), closed AS (
       UPDATE removal_applications a
       SET status = 'approved', decided_at = NOW(), decided_by = $2
       FROM removed
       WHERE a.registration_id = removed.id AND a.status = 'pending'
     )
     SELECT * FROM removed`,
    [registrationId, userId, reason]
  );
  if (rows[0]) return { data: rows[0] };

  const { rows: existing } = await db.query('SELECT removed_at FROM registrations WHERE id = $1', [registrationId]);
  if (!existing[0]) return { status: 404, error: { code: 'NOT_FOUND', message: 'Registration not found' } };
  if (existing[0].removed_at) return { status: 409, error: { code: 'ALREADY_REMOVED', message: 'Student is already removed from this exam' } };
  return { status: 409, error: { code: 'HAS_PAYMENT', message: 'Students with a recorded payment cannot be removed from the exam' } };
}

module.exports = { removedRegistrationError, removeRegistration };
