// LV#114: WhatsApp Business Cloud API settings. Secrets come from the environment only.
// Template names and their body parameters must match the templates approved in
// WhatsApp Manager; change them here if a template is edited there.

// Positive whole number from the environment, else the default
const positiveInt = (raw, fallback) => (/^[1-9]\d*$/.test(raw || '') ? Number(raw) : fallback);

// "8-23" → sending allowed from 08:00 until 23:00
function parseHours(raw) {
  const m = /^(\d{1,2})-(\d{1,2})$/.exec(raw || '');
  const from = Number(m?.[1]);
  const to = Number(m?.[2]);
  return m && from < to && to <= 24 ? { from, to } : { from: 8, to: 23 };
}

module.exports = {
  // Off unless WHATSAPP_ENABLED=true, so local and test servers never message real parents.
  // When off, messages are only written to the log as "not_sent".
  enabled: process.env.WHATSAPP_ENABLED === 'true',
  token: process.env.WHATSAPP_TOKEN || '',
  phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
  wabaId: process.env.WHATSAPP_WABA_ID || '',
  verifyToken: process.env.WHATSAPP_VERIFY_TOKEN || '',
  appSecret: process.env.WHATSAPP_APP_SECRET || '',
  apiVersion: process.env.WHATSAPP_API_VERSION || 'v21.0',
  // Only changed in tests, to point at a fake Meta server
  apiUrl: process.env.WHATSAPP_API_URL || 'https://graph.facebook.com',
  languageCode: process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'az',

  // Queue for bulk sends (LV#116). dailyLimit = different numbers per moving 24 hours, kept
  // below Meta's own limit; one-by-one sends count towards it but are never blocked by it.
  dailyLimit: positiveInt(process.env.WHATSAPP_DAILY_LIMIT, 500),
  sendIntervalMs: positiveInt(process.env.WHATSAPP_SEND_INTERVAL_MS, 5000),
  sendHours: parseHours(process.env.WHATSAPP_SEND_HOURS), // Baku time

  // Named body parameters ({{full_name}} …) of each approved template. consent_request has
  // a "Bəli" quick-reply button. In exam_results (LV#95) student_id is the student number
  // and web_site is where the parent looks up the results.
  templates: {
    consent_request: ['full_name', 'exam_name'],
    exam_results: ['exam_name', 'full_name', 'student_id', 'web_site'],
    new_year_congrat: [],
  },
  // Templates with a picture header: Meta downloads it from this public address for every
  // message. The files are in frontend/public/whatsapp.
  headerImages: {
    new_year_congrat: 'https://livex.hedefbalaken.com/whatsapp/new_year_congrat.png',
  },
  // Sent from "Marketing over WP" on the Students page (LV#125): once per number, no exam
  marketingTemplates: ['new_year_congrat'],
  resultsSite: 'imtahanim.net',
};
