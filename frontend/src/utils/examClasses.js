// LV#103: an exam's type can limit which classes may register. An empty list means all classes.
export const CLASSES = Array.from({ length: 11 }, (_, i) => i + 1);

export const allowedClasses = exam =>
  (exam?.exam_type_class_levels?.length ? exam.exam_type_class_levels : CLASSES);

// With no exam or no student chosen yet there is nothing to compare, so it is allowed
export const isClassAllowed = (exam, student) =>
  !exam?.exam_type_class_levels?.length || !student || exam.exam_type_class_levels.includes(student.class_level);
