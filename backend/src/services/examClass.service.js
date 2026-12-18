// LV#103: an exam type can limit which classes may register. An empty list means all classes.
const isClassAllowed = (classLevels, classLevel) =>
  !classLevels?.length || classLevels.includes(classLevel);

const CLASS_NOT_ALLOWED = {
  success: false,
  error: { code: 'CLASS_NOT_ALLOWED', message: 'This class cannot register for this exam' },
};

const CLASS_MISSING = {
  success: false,
  error: { code: 'CLASS_MISSING', message: 'This exam is only for specific classes, and the student has no class set' },
};

// Error body when the student's class can't register for the exam, otherwise null.
// An unknown exam or student returns null; the caller handles those.
async function studentClassError(db, examId, studentId) {
  const { rows } = await db.query(
    `SELECT et.class_levels, s.class_level
     FROM exams e
     JOIN students s ON s.id = $2
     LEFT JOIN exam_types et ON et.id = e.exam_type_id
     WHERE e.id = $1`,
    [examId, studentId]
  );
  if (!rows[0] || isClassAllowed(rows[0].class_levels, rows[0].class_level)) return null;
  return rows[0].class_level == null ? CLASS_MISSING : CLASS_NOT_ALLOWED;
}

module.exports = { isClassAllowed, studentClassError, CLASS_NOT_ALLOWED };
