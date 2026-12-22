// LV#114: WhatsApp Business Cloud API settings. Secrets come from the environment only.
// Template names and their body parameters must match the templates approved in
// WhatsApp Manager; change them here if a template is edited there.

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
  languageCode: process.env.WHATSAPP_TEMPLATE_LANGUAGE || 'az',

  // Named body parameters ({{full_name}} …) of each approved template. consent_request has
  // a "Bəli" quick-reply button; exam_results ({{full_name}}, {{student_id}}, {{web_site}})
  // is approved too but not used yet.
  templates: {
    consent_request: ['full_name', 'exam_name'],
  },
};
