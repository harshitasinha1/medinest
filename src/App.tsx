import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { AppErrorBoundary } from '@/components/common/ErrorBoundary';
import { Skeleton } from '@/components/ui/Primitives';
import { ToastProvider } from '@/components/ui/Toast';
import { AuthProvider } from '@/context/AuthContext';
import { ProtectedRoute } from '@/context/ProtectedRoute';
import { DashboardLayout } from '@/layouts/DashboardLayout';
import { PublicLayout } from '@/layouts/PublicLayout';
import { QueueLayout } from '@/layouts/QueueLayout';

// Lazy-loaded pages
const HomePage = lazy(() => import('@/pages/public/HomePage').then((m) => ({ default: m.HomePage })));
const AboutPage = lazy(() => import('@/pages/public/InfoPages').then((m) => ({ default: m.AboutPage })));
const ServicesPage = lazy(() => import('@/pages/public/InfoPages').then((m) => ({ default: m.ServicesPage })));
const TimingsPage = lazy(() => import('@/pages/public/InfoPages').then((m) => ({ default: m.TimingsPage })));
const ContactPage = lazy(() => import('@/pages/public/ContactPage').then((m) => ({ default: m.ContactPage })));
const BookAppointmentPage = lazy(() => import('@/pages/public/BookAppointmentPage').then((m) => ({ default: m.BookAppointmentPage })));

const LoginPage = lazy(() => import('@/pages/utility/LoginPage').then((m) => ({ default: m.LoginPage })));
const ForbiddenPage = lazy(() => import('@/pages/utility/ErrorPages').then((m) => ({ default: m.ForbiddenPage })));
const NotFoundPage = lazy(() => import('@/pages/utility/ErrorPages').then((m) => ({ default: m.NotFoundPage })));
const QueueDisplayPage = lazy(() => import('@/pages/utility/QueueDisplayPage').then((m) => ({ default: m.QueueDisplayPage })));

const PatientDashboardPage = lazy(() => import('@/pages/patient/PatientPortalPages').then((m) => ({ default: m.PatientDashboardPage })));
const PatientAppointmentsPage = lazy(() => import('@/pages/patient/PatientPortalPages').then((m) => ({ default: m.PatientAppointmentsPage })));
const PatientPrescriptionsPage = lazy(() => import('@/pages/patient/PatientPortalPages').then((m) => ({ default: m.PatientPrescriptionsPage })));
const PatientBillsPage = lazy(() => import('@/pages/patient/PatientPortalPages').then((m) => ({ default: m.PatientBillsPage })));
const PatientProfilePage = lazy(() => import('@/pages/patient/PatientPortalPages').then((m) => ({ default: m.PatientProfilePage })));

const DoctorDashboardPage = lazy(() => import('@/pages/doctor/DoctorDashboardPage').then((m) => ({ default: m.DoctorDashboardPage })));
const DoctorQueuePage = lazy(() => import('@/pages/doctor/DoctorQueuePage').then((m) => ({ default: m.DoctorQueuePage })));
const ConsultationPage = lazy(() => import('@/pages/doctor/ConsultationPage').then((m) => ({ default: m.ConsultationPage })));
const DoctorPatientsPage = lazy(() => import('@/pages/doctor/DoctorRecordsPages').then((m) => ({ default: m.DoctorPatientsPage })));
const DoctorPrescriptionsPage = lazy(() => import('@/pages/doctor/DoctorRecordsPages').then((m) => ({ default: m.DoctorPrescriptionsPage })));

const PharmacyQueuePage = lazy(() => import('@/pages/pharmacy/PharmacyPages').then((m) => ({ default: m.PharmacyQueuePage })));
const DispenseWorkbenchPage = lazy(() => import('@/pages/pharmacy/PharmacyPages').then((m) => ({ default: m.DispenseWorkbenchPage })));
const PharmacyInventoryPage = lazy(() => import('@/pages/pharmacy/PharmacyPages').then((m) => ({ default: m.PharmacyInventoryPage })));
const PharmacyAlertsPage = lazy(() => import('@/pages/pharmacy/PharmacyPages').then((m) => ({ default: m.PharmacyAlertsPage })));
const PharmacyBillsPage = lazy(() => import('@/pages/pharmacy/PharmacyPages').then((m) => ({ default: m.PharmacyBillsPage })));

const AdminOverviewPage = lazy(() => import('@/pages/admin/AdminPages').then((m) => ({ default: m.AdminOverviewPage })));
const AdminPatientsPage = lazy(() => import('@/pages/admin/AdminPages').then((m) => ({ default: m.AdminPatientsPage })));
const AdminAppointmentsPage = lazy(() => import('@/pages/admin/AdminPages').then((m) => ({ default: m.AdminAppointmentsPage })));
const AdminStaffPage = lazy(() => import('@/pages/admin/AdminPages').then((m) => ({ default: m.AdminStaffPage })));
const AdminReportsPage = lazy(() => import('@/pages/admin/AdminPages').then((m) => ({ default: m.AdminReportsPage })));
const AdminAuditPage = lazy(() => import('@/pages/admin/AdminPages').then((m) => ({ default: m.AdminAuditPage })));
const AdminSettingsPage = lazy(() => import('@/pages/admin/AdminPages').then((m) => ({ default: m.AdminSettingsPage })));

const RouteFallback = () => (
  <div className="mx-auto max-w-content space-y-4 p-6">
    <Skeleton className="h-8 w-56" />
    <Skeleton className="h-40 w-full" />
  </div>
);

export const App: React.FC = () => (
  <AppErrorBoundary>
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter>
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              {/* Public */}
              <Route element={<PublicLayout />}>
                <Route path="/" element={<HomePage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/services" element={<ServicesPage />} />
                <Route path="/timings" element={<TimingsPage />} />
                <Route path="/contact" element={<ContactPage />} />
                <Route path="/book" element={<BookAppointmentPage />} />
              </Route>

              {/* Queue Display */}
              <Route element={<QueueLayout />}>
                <Route path="/queue-display" element={<QueueDisplayPage />} />
              </Route>

              {/* Patient */}
              <Route
                path="/patient"
                element={
                  <ProtectedRoute allowedRoles={['patient']}>
                    <DashboardLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<PatientDashboardPage />} />
                <Route path="appointments" element={<PatientAppointmentsPage />} />
                <Route path="prescriptions" element={<PatientPrescriptionsPage />} />
                <Route path="bills" element={<PatientBillsPage />} />
                <Route path="profile" element={<PatientProfilePage />} />
              </Route>

              {/* Doctor */}
              <Route
                path="/doctor"
                element={
                  <ProtectedRoute allowedRoles={['doctor']}>
                    <DashboardLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<DoctorDashboardPage />} />
                <Route path="queue" element={<DoctorQueuePage />} />
                <Route path="patients" element={<DoctorPatientsPage />} />
                <Route path="consultation/:encounterId" element={<ConsultationPage />} />
                <Route path="prescriptions" element={<DoctorPrescriptionsPage />} />
              </Route>

              {/* Pharmacy */}
              <Route
                path="/pharmacy"
                element={
                  <ProtectedRoute allowedRoles={['pharmacy']}>
                    <DashboardLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<PharmacyQueuePage />} />
                <Route path="dispense/:prescriptionId" element={<DispenseWorkbenchPage />} />
                <Route path="inventory" element={<PharmacyInventoryPage />} />
                <Route path="alerts" element={<PharmacyAlertsPage />} />
                <Route path="bills" element={<PharmacyBillsPage />} />
              </Route>

              {/* Admin */}
              <Route
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <DashboardLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<AdminOverviewPage />} />
                <Route path="patients" element={<AdminPatientsPage />} />
                <Route path="appointments" element={<AdminAppointmentsPage />} />
                <Route path="staff" element={<AdminStaffPage />} />
                <Route path="reports" element={<AdminReportsPage />} />
                <Route path="audit" element={<AdminAuditPage />} />
                <Route path="settings" element={<AdminSettingsPage />} />
              </Route>

              {/* Utility */}
              <Route path="/login" element={<LoginPage />} />
              <Route path="/403" element={<ForbiddenPage />} />
              <Route path="/404" element={<NotFoundPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  </AppErrorBoundary>
);

export default App;
