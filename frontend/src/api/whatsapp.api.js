import apiClient from './apiClient';

// LV#114: WhatsApp consent and message log (admin only)
export const getWhatsAppStatus = () => apiClient.get('/whatsapp/status');
export const sendConsentRequests = (registrationIds, resend = false) =>
  apiClient.post('/whatsapp/consent-requests', { registration_ids: registrationIds, resend });
// LV#95: adds the exam results message for these registrations to the queue
export const sendExamResults = (registrationIds) =>
  apiClient.post('/whatsapp/exam-results', { registration_ids: registrationIds });
// LV#125: marketing messages from the Students page. params: { template, …student list filters }
export const listMarketingRecipients = (params) => apiClient.get('/whatsapp/marketing/recipients', { params });
export const sendMarketing = (template, phones) => apiClient.post('/whatsapp/marketing', { template, phones });
// LV#116: queue of the bulk sends
export const getWhatsAppQueue = () => apiClient.get('/whatsapp/queue');
export const pauseWhatsAppQueue = () => apiClient.post('/whatsapp/queue/pause');
export const resumeWhatsAppQueue = () => apiClient.post('/whatsapp/queue/resume');
export const cancelWhatsAppQueue = () => apiClient.post('/whatsapp/queue/cancel');
export const listWhatsAppMessages = (params) => apiClient.get('/whatsapp/messages', { params });
export const listWhatsAppConsents = (params) => apiClient.get('/whatsapp/consents', { params });
export const setWhatsAppConsent = (phone, status) => apiClient.put(`/whatsapp/consents/${encodeURIComponent(phone)}`, { status });
