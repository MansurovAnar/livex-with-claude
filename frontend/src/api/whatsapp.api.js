import apiClient from './apiClient';

// LV#114: WhatsApp consent and message log (admin only)
export const getWhatsAppStatus = () => apiClient.get('/whatsapp/status');
export const sendConsentRequests = (registrationIds, resend = false) =>
  apiClient.post('/whatsapp/consent-requests', { registration_ids: registrationIds, resend });
export const listWhatsAppMessages = (params) => apiClient.get('/whatsapp/messages', { params });
export const listWhatsAppConsents = (params) => apiClient.get('/whatsapp/consents', { params });
export const setWhatsAppConsent = (phone, status) => apiClient.put(`/whatsapp/consents/${encodeURIComponent(phone)}`, { status });
