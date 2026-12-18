// Option lists shared by the telesales lead form, list and details modal
export const CLASSES = Array.from({ length: 11 }, (_, i) => i + 1);
export const SECTORS = ['Azerbaijan', 'Rus'];
export const LANGUAGES = ['English', 'Russian', 'German', 'French'];

// Sort orders of the lead list (LV#84); the values are the API's ?sort=. The first one is the default.
export const LEAD_SORTS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'called_first', label: 'Called first' },
  { value: 'not_called_first', label: 'Not called first' },
  { value: 'class_asc', label: 'Class: 1 to 11' },
  { value: 'class_desc', label: 'Class: 11 to 1' },
];
export const DEFAULT_LEAD_SORT = LEAD_SORTS[0].value;

// Extra-info checkboxes are managed by admins (LV#72) and loaded with useExtraInfoOptions().
// This built-in option opens the "class of the other student" picker.
export const ANOTHER_STUDENT_KEY = 'another_student_at_home';

// Label of an extra-info option in the selected UI language (AZ falls back to English)
export const extraInfoLabel = (option, lang) => (lang === 'az' && option.label_az) || option.label;

// Mobile operator prefixes of the phone dropdown (LV#50); the number itself is 7 digits
export const PHONE_PREFIXES = ['010', '050', '051', '055', '060', '070', '077', '099'];
