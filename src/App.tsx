import React, { Suspense, lazy, useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Analytics } from '@vercel/analytics/react';
import { SpeedInsights } from '@vercel/speed-insights/react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { ROLE_METADATA } from './shared/rbac';
import type { RoleCode } from './shared/types';
import { AuthProvider, useAuth } from './client/AuthContext';
import { LoadingRows } from './client/components/UiPrimitives';
import { PublicPortalPage } from './client/pages/PublicPortalPage';

const StudentDashboardPage = lazy(() =>
  import('./client/pages/StudentPortalPages').then((m) => ({ default: m.StudentDashboardPage }))
);
const StudentCoursesPage = lazy(() =>
  import('./client/pages/StudentPortalPages').then((m) => ({ default: m.StudentCoursesPage }))
);
const StudentCourseWorkspacePage = lazy(() =>
  import('./client/pages/StudentPortalPages').then((m) => ({ default: m.StudentCourseWorkspacePage }))
);
const StudentAssignmentsPage = lazy(() =>
  import('./client/pages/StudentPortalPages').then((m) => ({ default: m.StudentAssignmentsPage }))
);
const StudentAttendancePage = lazy(() =>
  import('./client/pages/StudentPortalPages').then((m) => ({ default: m.StudentAttendancePage }))
);
const StudentResultsPage = lazy(() =>
  import('./client/pages/StudentPortalPages').then((m) => ({ default: m.StudentResultsPage }))
);
const StudentFeesPage = lazy(() =>
  import('./client/pages/StudentPortalPages').then((m) => ({ default: m.StudentFeesPage }))
);
const StudentSupportPage = lazy(() =>
  import('./client/pages/StudentPortalPages').then((m) => ({ default: m.StudentSupportPage }))
);

const FacultyOverviewPage = lazy(() =>
  import('./client/pages/FacultyWorkspacePages').then((m) => ({ default: m.FacultyOverviewPage }))
);
const FacultyCourseBuilderPage = lazy(() =>
  import('./client/pages/FacultyWorkspacePages').then((m) => ({ default: m.FacultyCourseBuilderPage }))
);
const FacultyAttendancePage = lazy(() =>
  import('./client/pages/FacultyWorkspacePages').then((m) => ({ default: m.FacultyAttendancePage }))
);
const FacultyGradingPage = lazy(() =>
  import('./client/pages/FacultyWorkspacePages').then((m) => ({ default: m.FacultyGradingPage }))
);
const FacultyQuizzesPage = lazy(() =>
  import('./client/pages/FacultyWorkspacePages').then((m) => ({ default: m.FacultyQuizzesPage }))
);
const FacultyGradebookPage = lazy(() =>
  import('./client/pages/FacultyWorkspacePages').then((m) => ({ default: m.FacultyGradebookPage }))
);

const AcademicLeadershipPage = lazy(() =>
  import('./client/pages/GovernancePages').then((m) => ({ default: m.AcademicLeadershipPage }))
);
const ControllerExaminationsPage = lazy(() =>
  import('./client/pages/GovernancePages').then((m) => ({ default: m.ControllerExaminationsPage }))
);
const QecWorkspacePage = lazy(() =>
  import('./client/pages/GovernancePages').then((m) => ({ default: m.QecWorkspacePage }))
);

const FinanceWorkspacePage = lazy(() =>
  import('./client/pages/FinanceAdminExecutivePages').then((m) => ({ default: m.FinanceWorkspacePage }))
);
const SupportAdminPage = lazy(() =>
  import('./client/pages/FinanceAdminExecutivePages').then((m) => ({ default: m.SupportAdminPage }))
);
const VcExecutiveDashboardPage = lazy(() =>
  import('./client/pages/FinanceAdminExecutivePages').then((m) => ({ default: m.VcExecutiveDashboardPage }))
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 10_000,
    },
  },
});

const RouteFallback: React.FC = () => (
  <div className="min-h-screen bg-[#F5F7FA] p-4 sm:p-8" role="status" aria-label="Loading workspace">
    <div className="max-w-7xl mx-auto">
      <LoadingRows rows={6} />
    </div>
  </div>
);

const RoleGuard: React.FC<{ allowed: RoleCode[]; children: React.ReactNode }> = ({ allowed, children }) => {
  const { session } = useAuth();
  if (!session) {
    return <Navigate to="/" replace />;
  }
  if (!allowed.includes(session.activeAssignment.role)) {
    return <Navigate to={ROLE_METADATA[session.activeAssignment.role].workspacePath} replace />;
  }
  return <>{children}</>;
};

const PUBLIC_TITLE = 'Karakoram International University (KIU) — Unified Digital Campus | Gilgit-Baltistan';
const PUBLIC_CANONICAL = 'https://kiu.edu.pk/';

const ROUTE_TITLES: Array<{ prefix: string; title: string }> = [
  { prefix: '/student/courses/', title: 'Course Workspace | Student LMS — KIU' },
  { prefix: '/student/courses', title: 'My Courses | Student LMS — KIU' },
  { prefix: '/student/assignments', title: 'Assignments | Student LMS — KIU' },
  { prefix: '/student/attendance', title: 'Attendance & Timetable | Student LMS — KIU' },
  { prefix: '/student/results', title: 'Exams & Results | Student LMS — KIU' },
  { prefix: '/student/fees', title: 'Fees & Challans | Student LMS — KIU' },
  { prefix: '/student/support', title: 'Support Desk | Student LMS — KIU' },
  { prefix: '/student', title: 'Student Dashboard | Student LMS — KIU' },
  { prefix: '/faculty/builder', title: 'Course Builder | Faculty Portal — KIU' },
  { prefix: '/faculty/attendance', title: 'Attendance Roster | Faculty Portal — KIU' },
  { prefix: '/faculty/grading', title: 'Assignments & Grading | Faculty Portal — KIU' },
  { prefix: '/faculty/quizzes', title: 'Quizzes | Faculty Portal — KIU' },
  { prefix: '/faculty/gradebook', title: 'Gradebook Submission | Faculty Portal — KIU' },
  { prefix: '/faculty', title: 'Faculty Overview | Faculty Portal — KIU' },
  { prefix: '/academic-leadership', title: 'Academic Leadership | KIU ERP' },
  { prefix: '/examinations', title: 'Controller of Examinations | KIU ERP' },
  { prefix: '/qec', title: 'Quality Enhancement Cell | KIU ERP' },
  { prefix: '/finance', title: 'Finance & Registrar | KIU ERP' },
  { prefix: '/support-admin', title: 'IT Support & Admin | KIU ERP' },
  { prefix: '/executive', title: 'Vice Chancellor Dashboard | KIU ERP' },
];

const RouteMetaManager: React.FC = () => {
  const { pathname } = useLocation();

  useEffect(() => {
    const isPublic = pathname === '/';
    const matched = ROUTE_TITLES.find((r) => pathname.startsWith(r.prefix));
    document.title = isPublic ? PUBLIC_TITLE : matched ? matched.title : 'KIU Unified Digital Campus';

    let robotsMeta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.name = 'robots';
      document.head.appendChild(robotsMeta);
    }
    robotsMeta.content = isPublic
      ? 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
      : 'noindex, nofollow';

    let canonicalLink = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonicalLink) {
      canonicalLink = document.createElement('link');
      canonicalLink.rel = 'canonical';
      document.head.appendChild(canonicalLink);
    }
    const isKiuHost = typeof window !== 'undefined' && /(^|\.)kiu\.edu\.pk$/i.test(window.location.hostname);
    canonicalLink.href = isPublic
      ? PUBLIC_CANONICAL
      : isKiuHost
        ? `https://kiu.edu.pk${pathname}`
        : `${window.location.origin}${pathname}`;
  }, [pathname]);

  return null;
};

const VercelTelemetry: React.FC = () => {
  if (typeof window === 'undefined' || !import.meta.env.PROD) return null;
  const enabledByEnv = import.meta.env.VITE_ENABLE_VERCEL_ANALYTICS === 'true';
  const isSupportedHost = /\.vercel\.app$|(^|\.)kiu\.edu\.pk$/i.test(window.location.hostname);
  if (!enabledByEnv && !isSupportedHost) return null;
  return (
    <>
      <Analytics />
      <SpeedInsights />
    </>
  );
};

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <RouteMetaManager />
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<PublicPortalPage />} />

              {/* Student Portal */}
              <Route path="/student" element={<RoleGuard allowed={['STUDENT']}><StudentDashboardPage /></RoleGuard>} />
              <Route path="/student/courses" element={<RoleGuard allowed={['STUDENT']}><StudentCoursesPage /></RoleGuard>} />
              <Route path="/student/courses/:offeringId" element={<RoleGuard allowed={['STUDENT']}><StudentCourseWorkspacePage /></RoleGuard>} />
              <Route path="/student/assignments" element={<RoleGuard allowed={['STUDENT']}><StudentAssignmentsPage /></RoleGuard>} />
              <Route path="/student/attendance" element={<RoleGuard allowed={['STUDENT']}><StudentAttendancePage /></RoleGuard>} />
              <Route path="/student/results" element={<RoleGuard allowed={['STUDENT']}><StudentResultsPage /></RoleGuard>} />
              <Route path="/student/fees" element={<RoleGuard allowed={['STUDENT']}><StudentFeesPage /></RoleGuard>} />
              <Route path="/student/support" element={<RoleGuard allowed={['STUDENT']}><StudentSupportPage /></RoleGuard>} />

              {/* Faculty Workspace */}
              <Route path="/faculty" element={<RoleGuard allowed={['FACULTY']}><FacultyOverviewPage /></RoleGuard>} />
              <Route path="/faculty/builder" element={<RoleGuard allowed={['FACULTY']}><FacultyCourseBuilderPage /></RoleGuard>} />
              <Route path="/faculty/attendance" element={<RoleGuard allowed={['FACULTY']}><FacultyAttendancePage /></RoleGuard>} />
              <Route path="/faculty/grading" element={<RoleGuard allowed={['FACULTY']}><FacultyGradingPage /></RoleGuard>} />
              <Route path="/faculty/quizzes" element={<RoleGuard allowed={['FACULTY']}><FacultyQuizzesPage /></RoleGuard>} />
              <Route path="/faculty/gradebook" element={<RoleGuard allowed={['FACULTY']}><FacultyGradebookPage /></RoleGuard>} />

              {/* HOD & Dean Workspace */}
              <Route path="/academic-leadership" element={<RoleGuard allowed={['HOD', 'DEAN']}><AcademicLeadershipPage initialView="overview" /></RoleGuard>} />
              <Route path="/academic-leadership/approvals" element={<RoleGuard allowed={['HOD', 'DEAN']}><AcademicLeadershipPage initialView="approvals" /></RoleGuard>} />
              <Route path="/academic-leadership/workload" element={<RoleGuard allowed={['HOD', 'DEAN']}><AcademicLeadershipPage initialView="workload" /></RoleGuard>} />

              {/* Controller of Examinations Workspace */}
              <Route path="/examinations" element={<RoleGuard allowed={['CONTROLLER']}><ControllerExaminationsPage initialView="calendar" /></RoleGuard>} />
              <Route path="/examinations/results" element={<RoleGuard allowed={['CONTROLLER']}><ControllerExaminationsPage initialView="results" /></RoleGuard>} />

              {/* QEC Workspace */}
              <Route path="/qec" element={<RoleGuard allowed={['QEC']}><QecWorkspacePage initialView="surveys" /></RoleGuard>} />
              <Route path="/qec/reviews" element={<RoleGuard allowed={['QEC']}><QecWorkspacePage initialView="reviews" /></RoleGuard>} />

              {/* Finance & Registrar Workspace */}
              <Route path="/finance" element={<RoleGuard allowed={['FINANCE', 'REGISTRAR']}><FinanceWorkspacePage initialView="challans" /></RoleGuard>} />
              <Route path="/finance/reconciliation" element={<RoleGuard allowed={['FINANCE', 'REGISTRAR']}><FinanceWorkspacePage initialView="reconciliation" /></RoleGuard>} />
              <Route path="/finance/lifecycle" element={<RoleGuard allowed={['FINANCE', 'REGISTRAR']}><FinanceWorkspacePage initialView="lifecycle" /></RoleGuard>} />

              {/* IT Support & System Admin Workspace */}
              <Route path="/support-admin" element={<RoleGuard allowed={['IT_SUPPORT', 'SYSTEM_ADMIN']}><SupportAdminPage initialView="tickets" /></RoleGuard>} />
              <Route path="/support-admin/users" element={<RoleGuard allowed={['IT_SUPPORT', 'SYSTEM_ADMIN']}><SupportAdminPage initialView="users" /></RoleGuard>} />
              <Route path="/support-admin/audit" element={<RoleGuard allowed={['IT_SUPPORT', 'SYSTEM_ADMIN']}><SupportAdminPage initialView="audit" /></RoleGuard>} />

              {/* Vice Chancellor Executive Dashboard */}
              <Route path="/executive" element={<RoleGuard allowed={['VC']}><VcExecutiveDashboardPage initialView="overview" /></RoleGuard>} />
              <Route path="/executive/academics" element={<RoleGuard allowed={['VC']}><VcExecutiveDashboardPage initialView="academics" /></RoleGuard>} />
              <Route path="/executive/operations" element={<RoleGuard allowed={['VC']}><VcExecutiveDashboardPage initialView="operations" /></RoleGuard>} />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
      <VercelTelemetry />
    </QueryClientProvider>
  );
}
