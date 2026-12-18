import apiClient from './apiClient';

export const listRegistrations = (examId) => apiClient.get(`/exams/${examId}/registrations`);
export const registerStudent = (examId, data) => apiClient.post(`/exams/${examId}/registrations`, data);
export const deregisterStudent = (registrationId) => apiClient.delete(`/registrations/${registrationId}`);
export const updatePayment = (registrationId, amount_paid, payment_method) => apiClient.patch(`/registrations/${registrationId}/payment`, { amount_paid, payment_method });
export const updateAttendance = (registrationId, attended, payer) => apiClient.patch(`/registrations/${registrationId}/attendance`, { attended, payer });
export const updatePayer = (registrationId, payer) => apiClient.patch(`/registrations/${registrationId}/payer`, payer);
export const listRemovedRegistrations = (examId) => apiClient.get(`/exams/${examId}/registrations/removed`);
export const removeFromExam = (registrationId, reason) => apiClient.post(`/registrations/${registrationId}/remove`, { reason });
export const restoreToExam = (registrationId) => apiClient.post(`/registrations/${registrationId}/restore`);
