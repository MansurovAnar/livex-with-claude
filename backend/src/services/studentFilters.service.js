// Search and filters of the Students pages (LV#92), shared by the student list and the
// marketing recipients (LV#125). Adds to `conditions` and `values` for a query where
// students is aliased as `s`. All filters combine with AND, invalid values are ignored.
const { attendedSql } = require('./attendance.service');

const STUDENT_SECTORS = ['Azerbaijan', 'Rus'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function addStudentFilters(conditions, values, query) {
  if (query.search) {
    values.push(`%${query.search}%`);
    const p = `$${values.length}`;
    conditions.push(`(s.full_name ILIKE ${p} OR s.student_number ILIKE ${p} OR s.email ILIKE ${p} OR s.mobile_number ILIKE ${p})`);
  }
  const classLevel = parseInt(query.class_level, 10);
  if (classLevel >= 1 && classLevel <= 11) {
    values.push(classLevel);
    conditions.push(`s.class_level = $${values.length}`);
  }
  if (STUDENT_SECTORS.includes(query.sector)) {
    values.push(query.sector);
    conditions.push(`s.sector = $${values.length}`);
  }
  // Attended any of the selected exams (comma-separated exam ids)
  const examIds = String(query.exam_ids || '').split(',').map(x => x.trim()).filter(x => UUID_RE.test(x));
  if (examIds.length) {
    values.push(examIds);
    conditions.push(`EXISTS (SELECT 1 FROM registrations r
      WHERE r.student_id = s.id AND r.exam_id = ANY($${values.length}::uuid[])
        AND r.removed_at IS NULL AND ${attendedSql('r')})`);
  }
}

module.exports = { addStudentFilters };
