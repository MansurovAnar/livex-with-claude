import apiClient from './apiClient';

// "Become Partner" applications from the landing page form (LV#35), admin only
export const listPartnerApplications = () => apiClient.get('/partner-applications');
export const countNewPartnerApplications = () => apiClient.get('/partner-applications/count');
export const markPartnerApplicationContacted = (id) => apiClient.patch(`/partner-applications/${id}/contacted`);
