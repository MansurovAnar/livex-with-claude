import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useLanguage } from '../i18n/LanguageContext';

import LoginPage from '../pages/auth/LoginPage';
import LandingPage from '../pages/public/LandingPage';
import PrivacyPolicyPage from '../pages/public/PrivacyPolicyPage';

import AdminLayout from '../components/layout/AdminLayout';
import DashboardPage from '../pages/admin/DashboardPage';
import ExamsPage from '../pages/admin/ExamsPage';
import NewExamPage from '../pages/admin/NewExamPage';
import ExamTypesPage from '../pages/admin/ExamTypesPage';
import ExamReportsPage from '../pages/admin/ExamReportsPage';
import StudentsPage from '../pages/admin/StudentsPage';
import UsersPage from '../pages/admin/UsersPage';
import SchoolsPage from '../pages/admin/SchoolsPage';
import VillagesPage from '../pages/admin/VillagesPage';
import ExtraInfoOptionsPage from '../pages/admin/ExtraInfoOptionsPage';
import TelesalesReportsPage from '../pages/admin/TelesalesReportsPage';
import PartnerApplicationsPage from '../pages/admin/PartnerApplicationsPage';
import WhatsAppPage from '../pages/admin/WhatsAppPage';

import SecurityLayout from '../components/layout/SecurityLayout';
import ExamSelectorPage from '../pages/security/ExamSelectorPage';
import EntryCheckPage from '../pages/security/EntryCheckPage';

import ReceptionLayout from '../components/layout/ReceptionLayout';
import AddStudentPage from '../pages/reception/AddStudentPage';
import StudentSearchPage from '../pages/reception/StudentSearchPage';
import RegisterToExamPage from '../pages/reception/RegisterToExamPage';
import ReceptionExamsPage from '../pages/reception/ReceptionExamsPage';
import ExamApplicationsPage from '../pages/reception/ExamApplicationsPage';

import ExamStudentsPage from '../pages/shared/ExamStudentsPage';
import PartnersPage from '../pages/shared/PartnersPage';
import CourseStudentsPage from '../pages/shared/CourseStudentsPage';
import OngoingExamsPage from '../pages/shared/OngoingExamsPage';
import MonitorPage from '../pages/monitor/MonitorPage';

import PartnerLayout from '../components/layout/PartnerLayout';
import MyStudentsPage from '../pages/partner/MyStudentsPage';
import PartnerRegisterPage from '../pages/partner/PartnerRegisterPage';
import PartnerPaymentsPage from '../pages/partner/PartnerPaymentsPage';
import PartnerBonusesPage from '../pages/partner/PartnerBonusesPage';
import PartnerExamsPage from '../pages/shared/PartnerExamsPage';
import PartnerExamStudentsPage from '../pages/shared/PartnerExamStudentsPage';
import PartnerMyExamStudentsPage from '../pages/partner/PartnerMyExamStudentsPage';

import TelesalesLayout from '../components/layout/TelesalesLayout';
import LeadsPage from '../pages/telesales/LeadsPage';
import LeadFormPage from '../pages/telesales/LeadFormPage';
import CallbacksPage from '../pages/telesales/CallbacksPage';

function RoleRedirect() {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace />;
  // A shared leads link (LV#101) opened by an admin: same list and filters under /admin
  if (user.role === 'admin' && location.pathname === '/telesales') {
    return <Navigate to={`/admin/telesales/leads${location.search}`} replace />;
  }
  if (user.role === 'admin') return <Navigate to="/admin" replace />;
  if (user.role === 'security') return <Navigate to="/security" replace />;
  if (user.role === 'reception') return <Navigate to="/reception" replace />;
  if (user.role === 'partner') return <Navigate to="/partner" replace />;
  if (user.role === 'telesales') return <Navigate to="/telesales" replace />;
  return <Navigate to="/monitor" replace />;
}

function RequireAuth({ roles, children }) {
  const { user, loading } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();
  if (loading) return <div>{t('Loading...')}</div>;
  // LoginPage reads `from` to open a shared leads link after signing in (LV#101)
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  if (roles && !roles.includes(user.role)) return <RoleRedirect />;
  return children;
}

export default function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<LandingPage key="home" />} />
        <Route path="/become_partner" element={<LandingPage key="partner" page="partner" />} />
        <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />

        <Route path="/admin" element={<RequireAuth roles={['admin']}><AdminLayout /></RequireAuth>}>
          <Route index element={<DashboardPage />} />
          <Route path="exams" element={<ExamsPage />} />
          <Route path="exams/new" element={<NewExamPage />} />
          <Route path="exams/types" element={<ExamTypesPage />} />
          <Route path="exams/reports" element={<ExamReportsPage />} />
          <Route path="exams/ongoing" element={<OngoingExamsPage />} />
          <Route path="exams/:id/students" element={<ExamStudentsPage />} />
          <Route path="students" element={<StudentsPage />} />
          <Route path="course-students" element={<CourseStudentsPage />} />
          <Route path="users" element={<UsersPage />} />
          <Route path="partners" element={<PartnersPage />} />
          <Route path="partner-applications" element={<PartnerApplicationsPage />} />
          <Route path="partners/:partnerId/exams" element={<PartnerExamsPage />} />
          <Route path="partners/:partnerId/exams/:examId/students" element={<PartnerExamStudentsPage />} />
          <Route path="schools" element={<SchoolsPage />} />
          <Route path="whatsapp" element={<WhatsAppPage />} />
          <Route path="telesales/villages" element={<VillagesPage />} />
          <Route path="telesales/extra-info-options" element={<ExtraInfoOptionsPage />} />
          <Route path="telesales/leads" element={<LeadsPage />} />
          <Route path="telesales/leads/new" element={<LeadFormPage />} />
          <Route path="telesales/leads/:id/edit" element={<LeadFormPage />} />
          <Route path="telesales/callbacks" element={<CallbacksPage />} />
          <Route path="telesales/reporting" element={<TelesalesReportsPage />} />
        </Route>

        <Route path="/security" element={<RequireAuth roles={['security', 'admin']}><SecurityLayout /></RequireAuth>}>
          <Route index element={<ExamSelectorPage />} />
          <Route path="exam/:id" element={<EntryCheckPage />} />
        </Route>

        <Route path="/reception" element={<RequireAuth roles={['reception', 'admin']}><ReceptionLayout /></RequireAuth>}>
          <Route index element={<StudentSearchPage />} />
          <Route path="add" element={<AddStudentPage />} />
          <Route path="course-students" element={<CourseStudentsPage />} />
          <Route path="register" element={<RegisterToExamPage />} />
          <Route path="applications" element={<ExamApplicationsPage />} />
          <Route path="exams" element={<ReceptionExamsPage />} />
          <Route path="exams/ongoing" element={<OngoingExamsPage />} />
          <Route path="exams/:id/students" element={<ExamStudentsPage />} />
          <Route path="partners" element={<PartnersPage />} />
          <Route path="partners/:partnerId/exams" element={<PartnerExamsPage />} />
          <Route path="partners/:partnerId/exams/:examId/students" element={<PartnerExamStudentsPage />} />
        </Route>

        <Route path="/partner" element={<RequireAuth roles={['partner']}><PartnerLayout /></RequireAuth>}>
          <Route index element={<Navigate to="register" replace />} />
          <Route path="register" element={<PartnerRegisterPage />} />
          <Route path="students" element={<MyStudentsPage />} />
          <Route path="exams/:examId/students" element={<PartnerMyExamStudentsPage />} />
          <Route path="payments" element={<PartnerPaymentsPage />} />
          <Route path="bonuses" element={<PartnerBonusesPage />} />
        </Route>

        <Route path="/telesales" element={<RequireAuth roles={['telesales']}><TelesalesLayout /></RequireAuth>}>
          <Route index element={<LeadsPage />} />
          <Route path="leads/new" element={<LeadFormPage />} />
          <Route path="leads/:id/edit" element={<LeadFormPage />} />
          <Route path="callbacks" element={<CallbacksPage />} />
        </Route>

        <Route path="/monitor/:examId" element={<RequireAuth roles={['admin', 'viewer', 'reception']}><MonitorPage /></RequireAuth>} />
      </Routes>
    </BrowserRouter>
  );
}
