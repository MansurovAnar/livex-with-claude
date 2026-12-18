import apiClient from './apiClient';

// Partners' applications to remove a student from an exam (LV#102)
export const applyForRemoval = (registrationId, reason) => apiClient.post(`/partner/registrations/${registrationId}/removal-application`, { reason });
// Admin only
export const listRemovalApplications = () => apiClient.get('/removal-applications');
export const countPendingRemovalApplications = () => apiClient.get('/removal-applications/count');
export const approveRemovalApplication = (id) => apiClient.post(`/removal-applications/${id}/approve`);
export const rejectRemovalApplication = (id) => apiClient.post(`/removal-applications/${id}/reject`);
