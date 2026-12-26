// "Class: 5 • Sector: Azerbaijan" for student search results (LV#104); missing values are left out
export const classSectorText = (student, t) => [
  student.class_level && `${t('Class')}: ${student.class_level}`,
  student.sector && `${t('Sector')}: ${t(student.sector)}`,
].filter(Boolean).join(' • ');
