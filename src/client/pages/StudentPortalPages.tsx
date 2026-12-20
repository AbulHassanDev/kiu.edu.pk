import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudOff,
  Download,
  Eye,
  FileText,
  Pause,
  Play,
  PlayCircle,
  Printer,
  RefreshCw,
  Search,
  Send,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatPkrFromPaisa } from '../../shared/calculations';
import type {
  Assignment,
  AttendanceRecord,
  AttendanceSession,
  Challan,
  Course,
  CourseMaterial,
  CourseOffering,
  DiscussionPost,
  Enrollment,
  Exam,
  FeeAccount,
  LectureItem,
  Quiz,
  QuizAttempt,
  ResultRecord,
  Rubric,
  Submission,
  SupportTicket,
  TranscriptRequest,
} from '../../shared/types';
import { ApiClientError, apiRequest } from '../apiClient';
import { useAuth } from '../AuthContext';
import { AppShell } from '../components/AppShell';
import {
  ChallanVoucherModal,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  KpiCard,
  LoadingRows,
  ReportSimulatedPaymentModal,
  StatusLabel,
  SuccessBanner,
  SyncStatusBadge,
} from '../components/UiPrimitives';
import { useDebouncedValue } from '../hooks/useDebouncedValue';
import { resolveCampusInfo, resolveDepartmentName, resolveProgramInfo } from '../utils/voucherPrint';
import {
  type AssignmentDraft,
  type QuizDraft,
  clearAssignmentDraft,
  clearQuizDraft,
  listQueuedDrafts,
  listQueuedQuizDrafts,
  loadAssignmentDraft,
  loadQuizDraft,
  loadReadOnlyCache,
  saveAssignmentDraft,
  saveQuizDraft,
  saveReadOnlyCache,
  syncQueuedDraft,
  syncQueuedQuizDraft,
} from '../offlineSync';

interface PortalSummaryResponse {
  courses: Array<{
    enrollment: Enrollment;
    offering: CourseOffering;
    course: Course;
    attendancePct: number;
    sessionsCount: number;
  }>;
  upcomingAssignments: Array<{
    assignment: Assignment;
    courseCode: string;
    submission: Submission | null;
  }>;
  publishedQuizzes?: Array<{
    quiz: {
      id: string;
      offeringId: string;
      title: string;
      cloCode?: string;
      dueAt?: string;
      timeLimitMinutes: number;
      totalMarks: number;
      maxAttempts: number;
      isLowStakes: boolean;
      questionCount: number;
    };
    courseCode: string;
    attemptsCount: number;
    bestScore: number | null;
    lastSubmittedAt: string | null;
    pendingManualReview: boolean;
  }>;
  publishedResults: Array<{
    result: ResultRecord;
    courseCode: string;
    courseTitle: string;
    termCode: string;
  }>;
  computedGpa: number;
  feeAccount: FeeAccount | null;
  challans: Challan[];
  exams: Array<{
    exam: Exam;
    attendancePct: number;
    feeCleared: boolean;
    eligible: boolean;
  }>;
  transcriptRequests: TranscriptRequest[];
}

export const StudentDashboardPage: React.FC = () => {
  const { session, effectiveOnline } = useAuth();
  const queryClient = useQueryClient();
  const [queuedDrafts, setQueuedDrafts] = useState<AssignmentDraft[]>([]);
  const [queuedQuizzes, setQueuedQuizzes] = useState<QuizDraft[]>([]);
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncBanner, setSyncBanner] = useState<string | null>(null);
  const [syncErr, setSyncErr] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['student-summary', session?.user.id],
    queryFn: async () => {
      try {
        const res = await apiRequest<PortalSummaryResponse>('/student/portal-summary');
        saveReadOnlyCache(`student-summary:${session?.user.id}`, res);
        return res;
      } catch (err) {
        const cached = loadReadOnlyCache<PortalSummaryResponse>(`student-summary:${session?.user.id}`);
        if (cached) return cached.data;
        throw err;
      }
    },
    enabled: Boolean(session),
  });

  const cachedMeta = loadReadOnlyCache<PortalSummaryResponse>(`student-summary:${session?.user.id}`);

  useEffect(() => {
    if (session?.user.id) {
      setQueuedDrafts(listQueuedDrafts(session.user.id));
      setQueuedQuizzes(listQueuedQuizDrafts(session.user.id));
    }
  }, [session?.user.id]);

  const totalQueued = queuedDrafts.length + queuedQuizzes.length;

  const handleSyncQueued = async () => {
    if (!session?.user.id || !effectiveOnline) return;
    setSyncingAll(true);
    setSyncBanner(null);
    setSyncErr(null);
    let syncedCount = 0;
    let failedCount = 0;
    for (const draft of queuedDrafts) {
      const result = await syncQueuedDraft(draft);
      if (result.syncState === 'Submitted') syncedCount += 1;
      else failedCount += 1;
    }
    for (const qDraft of queuedQuizzes) {
      const result = await syncQueuedQuizDraft(qDraft);
      if (result.syncState === 'Submitted') syncedCount += 1;
      else failedCount += 1;
    }
    setQueuedDrafts(listQueuedDrafts(session.user.id));
    setQueuedQuizzes(listQueuedQuizDrafts(session.user.id));
    setSyncingAll(false);
    if (syncedCount > 0) {
      setSyncBanner(`${syncedCount} queued offline item(s) confirmed by KIU servers.`);
      queryClient.invalidateQueries({ queryKey: ['student-summary'] });
      queryClient.invalidateQueries({ queryKey: ['course-workspace'] });
    }
    if (failedCount > 0) {
      setSyncErr(`${failedCount} queued item(s) require attention or retry. Open the course workspace to inspect details.`);
    }
  };

  const avgAttendance =
    data && data.courses.length > 0
      ? Math.round((data.courses.reduce((s, c) => s + c.attendancePct, 0) / data.courses.length) * 10) / 10
      : 100;

  return (
    <AppShell
      title="Student Portal"
      subtitle={`lms.kiu.edu.pk · ${session?.studentProfile?.studentNumber || ''} · ${session?.studentProfile?.status || 'Active'}`}
    >
      {syncBanner && <SuccessBanner message={syncBanner} onDismiss={() => setSyncBanner(null)} />}
      {syncErr && <ErrorBanner message={syncErr} onRetry={effectiveOnline ? handleSyncQueued : undefined} />}

      {isLoading ? (
        <LoadingRows rows={5} />
      ) : error ? (
        <ErrorBanner message={error instanceof Error ? error.message : 'Unable to load dashboard.'} onRetry={() => refetch()} />
      ) : data ? (
        <>
          {!effectiveOnline && cachedMeta && (
            <div className="bg-white border border-[#92400E]/40 rounded-lg p-3 text-xs text-[#172B3A]">
              Showing read-only cached timetable & course summary synced at{' '}
              <span className="font-mono whitespace-nowrap">{new Date(cachedMeta.cachedAt).toLocaleString()}</span>.
            </div>
          )}

          {totalQueued > 0 && (
            <div className="bg-white border border-[#D5A441] rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-[#16324F]">
                    {totalQueued} offline item(s) waiting for server confirmation
                  </p>
                  <p className="text-xs text-[#475569] mt-0.5">
                    Offline items are never counted as submitted until KIU servers issue a receipt ID.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!effectiveOnline || syncingAll}
                  onClick={handleSyncQueued}
                  className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md disabled:opacity-50 whitespace-nowrap"
                >
                  <RefreshCw className={`w-4 h-4 ${syncingAll ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>{effectiveOnline ? 'Sync / Retry Queued Items' : 'Waiting for Connection'}</span>
                </button>
              </div>
              <div className="divide-y divide-[#E2E8F0] pt-1">
                {queuedDrafts.map((qd) => (
                  <div key={qd.assignmentId} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-[#16324F] whitespace-nowrap">
                      {qd.assignmentId} · {qd.fileName}
                    </span>
                    <SyncStatusBadge state={qd.syncState} />
                  </div>
                ))}
                {queuedQuizzes.map((qq) => (
                  <div key={qq.quizId} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-[#16324F] whitespace-nowrap">
                      Quiz {qq.quizId} ({Object.keys(qq.answers).length} answers)
                    </span>
                    <SyncStatusBadge state={qq.syncState} />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard label="Enrolled Courses" value={data.courses.filter((c) => c.enrollment.status === 'Enrolled').length} detail="Fall 2026 Active" />
            <KpiCard label="Average Attendance" value={`${avgAttendance}%`} detail="Minimum 75% required for finals" />
            <KpiCard label="Published Term GPA" value={data.computedGpa.toFixed(2)} detail={`${data.publishedResults.length} published record(s)`} />
            <KpiCard
              label="Fee Clearance (Demo)"
              value={data.feeAccount ? formatPkrFromPaisa(data.feeAccount.balancePaisa) : 'PKR 0'}
              detail={data.feeAccount?.clearanceStatus || 'Cleared'}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="bg-white border border-[#E2E8F0] rounded-lg p-5">
              <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
                <h2 className="text-base font-bold text-[#16324F]">Active Courses & Timetable</h2>
                <Link to="/student/courses" className="text-xs font-medium text-[#1D5B70] hover:underline whitespace-nowrap">
                  View all courses
                </Link>
              </div>
              <div className="mt-3 divide-y divide-[#E2E8F0]">
                {data.courses
                  .filter((c) => c.enrollment.status === 'Enrolled')
                  .map((item) => (
                    <div key={item.offering.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <Link
                          to={`/student/courses/${item.offering.id}`}
                          className="text-sm font-semibold text-[#16324F] hover:text-[#256D85]"
                        >
                          {item.course.courseCode}: {item.course.title}
                        </Link>
                        <p className="text-xs text-[#475569] mt-0.5">
                          {item.offering.scheduleSlot} · {item.offering.room}
                        </p>
                      </div>
                      <span className="text-xs font-mono tabular-nums text-[#172B3A] whitespace-nowrap">
                        Att: {item.attendancePct}%
                      </span>
                    </div>
                  ))}
              </div>
            </section>

            <section className="bg-white border border-[#E2E8F0] rounded-lg p-5">
              <div className="flex items-center justify-between pb-3 border-b border-[#E2E8F0]">
                <h2 className="text-base font-bold text-[#16324F]">Assignments & Deadlines</h2>
                <Link to="/student/assignments" className="text-xs font-medium text-[#1D5B70] hover:underline whitespace-nowrap">
                  Open submission center
                </Link>
              </div>
              <div className="mt-3 divide-y divide-[#E2E8F0]">
                {data.upcomingAssignments.map((item) => (
                  <div key={item.assignment.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#16324F] break-words">
                        <span className="font-mono whitespace-nowrap">{item.courseCode}</span> · {item.assignment.title}
                      </p>
                      <p className="text-xs text-[#475569] font-mono tabular-nums mt-0.5 whitespace-nowrap">
                        Due {new Date(item.assignment.dueAt).toLocaleDateString()} · Max {item.assignment.maxMarks} marks
                      </p>
                    </div>
                    {item.submission ? (
                      <StatusLabel label={`${item.submission.status} (${item.submission.receiptId})`} tone="success" />
                    ) : (
                      <Link
                        to={`/student/courses/${item.assignment.offeringId}?tab=Assignments`}
                        className="text-xs font-medium text-[#1D5B70] hover:underline whitespace-nowrap"
                      >
                        Submit Assignment
                      </Link>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Published Course Quizzes */}
          <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
              <h2 className="text-base font-bold text-[#16324F]">Published Course Quizzes</h2>
              <span className="text-xs text-[#475569]">Auto-saved locally on low bandwidth</span>
            </div>
            {(data.publishedQuizzes || []).length === 0 ? (
              <EmptyState
                title="No active quizzes published"
                description="Timed MCQ, True/False, and Short Answer quizzes published by instructors will appear here."
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {(data.publishedQuizzes || []).map((qItem) => (
                  <div
                    key={qItem.quiz.id}
                    className="border border-[#E2E8F0] rounded-lg p-4 flex flex-col justify-between gap-3 bg-[#F5F7FA]/50"
                  >
                    <div className="space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="font-mono text-xs font-semibold text-[#1D5B70] whitespace-nowrap">
                          {qItem.courseCode}
                          {qItem.quiz.cloCode ? ` · ${qItem.quiz.cloCode}` : ''}
                        </span>
                        {qItem.attemptsCount > 0 ? (
                          <StatusLabel
                            label={
                              qItem.pendingManualReview
                                ? `Auto ${qItem.bestScore}/${qItem.quiz.totalMarks} (Review Pending)`
                                : `Best ${qItem.bestScore}/${qItem.quiz.totalMarks}`
                            }
                            tone={qItem.pendingManualReview ? 'warning' : 'success'}
                          />
                        ) : (
                          <StatusLabel label="Open for Attempt" tone="info" />
                        )}
                      </div>
                      <h3 className="text-sm font-bold text-[#16324F]">{qItem.quiz.title}</h3>
                      <p className="text-xs text-[#475569] font-mono tabular-nums">
                        {qItem.quiz.questionCount} questions · {qItem.quiz.timeLimitMinutes} min · {qItem.quiz.totalMarks} marks · Attempts: {qItem.attemptsCount}/{qItem.quiz.maxAttempts}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0] text-xs">
                      <span className="font-mono text-[#475569] whitespace-nowrap">
                        {qItem.quiz.dueAt ? `Due ${new Date(qItem.quiz.dueAt).toLocaleDateString()}` : 'Self-paced'}
                      </span>
                      <Link
                        to={`/student/courses/${qItem.quiz.offeringId}?tab=Quizzes`}
                        className="font-semibold text-[#1D5B70] hover:underline whitespace-nowrap"
                      >
                        {qItem.attemptsCount >= qItem.quiz.maxAttempts ? 'Review Attempts' : qItem.attemptsCount > 0 ? 'Retake / Review' : 'Take Quiz'}
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      ) : null}
    </AppShell>
  );
};

export const StudentCoursesPage: React.FC = () => {
  const { session } = useAuth();
  const [courseSearch, setCourseSearch] = useState('');
  const [enrollmentFilter, setEnrollmentFilter] = useState<'All' | 'Enrolled' | 'Completed'>('All');
  const debouncedCourseSearch = useDebouncedValue(courseSearch, 200);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['student-summary', session?.user.id],
    queryFn: () => apiRequest<PortalSummaryResponse>('/student/portal-summary'),
  });

  const filteredCourses = useMemo(() => {
    const list = data?.courses || [];
    const term = debouncedCourseSearch.trim().toLowerCase();
    return list.filter((item) => {
      if (enrollmentFilter !== 'All' && item.enrollment.status !== enrollmentFilter) return false;
      if (!term) return true;
      return (
        item.course.courseCode.toLowerCase().includes(term) ||
        item.course.title.toLowerCase().includes(term) ||
        item.offering.room.toLowerCase().includes(term)
      );
    });
  }, [data?.courses, debouncedCourseSearch, enrollmentFilter]);

  return (
    <AppShell title="My Courses" subtitle="Enrolled Fall 2026 & Completed Spring 2026 offerings">
      {isLoading ? (
        <LoadingRows rows={4} />
      ) : error ? (
        <ErrorBanner message="Failed to load courses." onRetry={() => refetch()} />
      ) : data && data.courses.length === 0 ? (
        <EmptyState title="No enrolled courses" description="Contact your department advisor to complete course registration." />
      ) : data ? (
        <div className="space-y-5">
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={courseSearch}
                onChange={(e) => setCourseSearch(e.target.value)}
                aria-label="Search enrolled courses"
                placeholder="Search course code, title, or room..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-[#CBD5E1] rounded-md"
              />
            </div>
            <div className="inline-flex border border-[#CBD5E1] rounded-md overflow-hidden" role="group" aria-label="Filter courses by status">
              {(['All', 'Enrolled', 'Completed'] as const).map((status) => (
                <button
                  key={status}
                  type="button"
                  aria-pressed={enrollmentFilter === status}
                  onClick={() => setEnrollmentFilter(status)}
                  className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    enrollmentFilter === status
                      ? 'bg-[#16324F] text-white'
                      : 'bg-white text-[#172B3A] hover:bg-[#F5F7FA]'
                  }`}
                >
                  {status}
                </button>
              ))}
            </div>
          </div>

          {filteredCourses.length === 0 ? (
            <EmptyState
              title="No matching courses"
              description="Clear or adjust your course search or enrollment status filter."
              actionLabel="Reset Course Filters"
              onAction={() => {
                setCourseSearch('');
                setEnrollmentFilter('All');
              }}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {filteredCourses.map((item) => (
                <div key={item.offering.id} className="bg-white border border-[#E2E8F0] rounded-lg p-5 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-[#475569]">
                      <span className="font-mono font-semibold text-[#1D5B70] whitespace-nowrap">
                        {item.course.courseCode} · Sec {item.offering.section}
                      </span>
                      <StatusLabel
                        label={item.enrollment.status}
                        tone={item.enrollment.status === 'Enrolled' ? 'info' : 'success'}
                      />
                    </div>
                    <h2 className="mt-1.5 text-lg font-bold text-[#16324F]">{item.course.title}</h2>
                    <p className="mt-1 text-sm text-[#475569]">{item.course.description}</p>
                    <div className="mt-4 pt-3 border-t border-[#E2E8F0] space-y-2 text-xs text-[#172B3A]">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span>{item.offering.scheduleSlot} · {item.offering.room}</span>
                        <span className="font-mono tabular-nums whitespace-nowrap">{item.course.creditHours} Cr. Hrs</span>
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#475569]">Attendance ({item.sessionsCount} sessions)</span>
                          <span className={`font-mono tabular-nums font-semibold whitespace-nowrap ${item.attendancePct >= 75 ? 'text-[#14724E]' : 'text-[#C0392B]'}`}>
                            {item.attendancePct}%
                          </span>
                        </div>
                        <div className="w-full h-1.5 bg-[#E2E8F0] rounded overflow-hidden">
                          <div
                            className={`h-full ${item.attendancePct >= 75 ? 'bg-[#14724E]' : 'bg-[#C0392B]'}`}
                            style={{ width: `${Math.min(100, Math.max(0, item.attendancePct))}%` }}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0]">
                    <Link
                      to={`/student/courses/${item.offering.id}`}
                      className="inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md transition-colors whitespace-nowrap"
                    >
                      Open Course Workspace
                    </Link>
                    <div className="flex items-center gap-3 text-xs font-medium text-[#1D5B70]">
                      <Link to={`/student/courses/${item.offering.id}?tab=Materials`} className="hover:underline whitespace-nowrap">
                        Materials
                      </Link>
                      <span aria-hidden="true">·</span>
                      <Link to={`/student/courses/${item.offering.id}?tab=Quizzes`} className="hover:underline whitespace-nowrap">
                        Quizzes
                      </Link>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : null}
    </AppShell>
  );
};

interface CourseWorkspaceResponse {
  offering: CourseOffering;
  course: Course;
  instructors: Array<{ id: string; displayName: string; email: string }>;
  materials: CourseMaterial[];
  lectures: LectureItem[];
  discussions: DiscussionPost[];
  assignments: Assignment[];
  rubrics: Rubric[];
  submissions: Submission[];
  quizzes: Array<
    Omit<Quiz, 'questions'> & {
      questions: Array<{
        id: string;
        type?: 'MCQ' | 'TRUE_FALSE' | 'SHORT_ANSWER';
        prompt: string;
        options: string[];
        explanation?: string;
        points: number;
      }>;
    }
  >;
  quizAttempts: QuizAttempt[];
  attendanceSessions: AttendanceSession[];
  attendanceRecords: AttendanceRecord[];
  publishedResults: ResultRecord[];
}

type WorkspaceTab = 'Overview' | 'Materials' | 'Lectures' | 'Assignments' | 'Quizzes' | 'Attendance' | 'Grades' | 'Discussion';

const VALID_WORKSPACE_TABS: WorkspaceTab[] = [
  'Overview',
  'Materials',
  'Lectures',
  'Assignments',
  'Quizzes',
  'Attendance',
  'Grades',
  'Discussion',
];

export const StudentCourseWorkspacePage: React.FC = () => {
  const { offeringId } = useParams<{ offeringId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { session, effectiveOnline } = useAuth();
  const queryClient = useQueryClient();

  const urlTab = searchParams.get('tab') as WorkspaceTab | null;
  const initialTab: WorkspaceTab = urlTab && VALID_WORKSPACE_TABS.includes(urlTab) ? urlTab : 'Overview';
  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const [discTitle, setDiscTitle] = useState('');
  const [discBody, setDiscBody] = useState('');
  const [discNotice, setDiscNotice] = useState<string | null>(null);
  const [expandedLectureId, setExpandedLectureId] = useState<string | null>(null);
  const [lectureQuality, setLectureQuality] = useState<Record<string, 'Audio' | '360p' | '720p'>>({});
  const [playingLectureId, setPlayingLectureId] = useState<string | null>(null);
  const [lectureProgressSec, setLectureProgressSec] = useState<Record<string, number>>({});
  const [previewMaterial, setPreviewMaterial] = useState<CourseMaterial | null>(null);

  useEffect(() => {
    const paramTab = searchParams.get('tab') as WorkspaceTab | null;
    if (paramTab && VALID_WORKSPACE_TABS.includes(paramTab) && paramTab !== activeTab) {
      setActiveTab(paramTab);
    }
  }, [searchParams, activeTab]);

  useEffect(() => {
    if (!playingLectureId) return;
    const timer = window.setInterval(() => {
      setLectureProgressSec((prev) => ({
        ...prev,
        [playingLectureId]: (prev[playingLectureId] || 0) + 1,
      }));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [playingLectureId]);

  useEffect(() => {
    if (!previewMaterial) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewMaterial(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewMaterial]);

  const selectTab = (tab: WorkspaceTab) => {
    setActiveTab(tab);
    setSearchParams(tab === 'Overview' ? {} : { tab }, { replace: true });
  };

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['course-workspace', offeringId, session?.user.id],
    queryFn: async () => {
      try {
        const res = await apiRequest<CourseWorkspaceResponse>(`/offerings/${offeringId}/workspace`);
        saveReadOnlyCache(`workspace:${session?.user.id}:${offeringId}`, res);
        return res;
      } catch (err) {
        const cached = loadReadOnlyCache<CourseWorkspaceResponse>(`workspace:${session?.user.id}:${offeringId}`);
        if (cached && !effectiveOnline) return cached.data;
        throw err;
      }
    },
    enabled: Boolean(offeringId && session),
  });

  const postDiscussion = useMutation({
    mutationFn: () =>
      apiRequest(`/offerings/${offeringId}/discussions`, {
        method: 'POST',
        body: { title: discTitle, body: discBody },
      }),
    onSuccess: () => {
      setDiscTitle('');
      setDiscBody('');
      setDiscNotice('Message posted to course discussion.');
      queryClient.invalidateQueries({ queryKey: ['course-workspace', offeringId] });
    },
  });

  const tabs = VALID_WORKSPACE_TABS;

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx: number | null = null;
    if (e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % tabs.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + tabs.length) % tabs.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = tabs.length - 1;
    }
    if (nextIdx !== null) {
      e.preventDefault();
      selectTab(tabs[nextIdx]);
      tabRefs.current[nextIdx]?.focus();
    }
  };

  return (
    <AppShell
      title={data ? `${data.course.courseCode}: ${data.course.title}` : 'Course Workspace'}
      subtitle={data ? `${data.offering.scheduleSlot} · ${data.offering.room}` : 'Loading course details'}
    >
      <div className="flex items-center justify-between gap-4">
        <Link to="/student/courses" className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1D5B70] hover:underline">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Back to My Courses</span>
        </Link>
      </div>

      {isLoading ? (
        <LoadingRows rows={5} />
      ) : error ? (
        <ErrorBanner message={error instanceof Error ? error.message : 'Unable to load workspace.'} onRetry={() => refetch()} />
      ) : data ? (
        <div className="space-y-5">
          {/* 8-Tab Course Navigation with Arrow Key + Focus Support */}
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-1.5 flex items-center gap-1 overflow-x-auto" role="tablist" aria-label="Course workspace sections">
            {tabs.map((tab, idx) => (
              <button
                key={tab}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                role="tab"
                id={`tab-${tab}`}
                aria-controls={`panel-${tab}`}
                aria-selected={activeTab === tab}
                tabIndex={activeTab === tab ? 0 : -1}
                type="button"
                onClick={() => selectTab(tab)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`px-3.5 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#256D85] ${
                  activeTab === tab
                    ? 'bg-[#16324F] text-white'
                    : 'text-[#475569] hover:text-[#16324F] hover:bg-[#F5F7FA]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          {activeTab === 'Overview' && (
            <div role="tabpanel" id="panel-Overview" aria-labelledby="tab-Overview" className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
                <h2 className="text-lg font-bold text-[#16324F]">Weekly Study Plan</h2>
                <div className="divide-y divide-[#E2E8F0]">
                  {data.offering.weeklyModules.map((m) => (
                    <div key={m.weekNumber} className="py-3.5">
                      <p className="text-xs font-mono font-semibold text-[#1D5B70]">
                        Week {m.weekNumber} · Mapped: {m.closMapped.join(', ')}
                      </p>
                      <h3 className="mt-1 text-base font-semibold text-[#16324F]">{m.title}</h3>
                      <p className="mt-1 text-sm text-[#172B3A]">{m.summary}</p>
                    </div>
                  ))}
                </div>
              </div>
              <div className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
                <h2 className="text-lg font-bold text-[#16324F]">Course Learning Outcomes</h2>
                <div className="space-y-3">
                  {data.offering.clos.map((c) => (
                    <div key={c.code} className="pb-3 border-b border-[#E2E8F0] last:border-0">
                      <p className="text-xs font-mono font-semibold text-[#16324F]">
                        {c.code} → {c.ploCode}
                      </p>
                      <p className="text-sm text-[#172B3A] mt-1">{c.statement}</p>
                    </div>
                  ))}
                </div>
                <div className="pt-3 border-t border-[#E2E8F0]">
                  <p className="text-xs font-semibold text-[#475569]">Instructors</p>
                  {data.instructors.map((inst) => (
                    <p key={inst.id} className="text-sm font-medium text-[#16324F] mt-1">
                      {inst.displayName}
                    </p>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'Materials' && (
            <div role="tabpanel" id="panel-Materials" aria-labelledby="tab-Materials" className="bg-white border border-[#E2E8F0] rounded-lg p-6">
              <h2 className="text-lg font-bold text-[#16324F] pb-3 border-b border-[#E2E8F0]">
                Low-Bandwidth Course Documents
              </h2>
              {data.materials.length === 0 ? (
                <div className="pt-4">
                  <EmptyState title="No materials uploaded yet" description="Instructor slides and reading PDFs will appear here once published." />
                </div>
              ) : (
                <div className="divide-y divide-[#E2E8F0]">
                  {data.materials.map((mat) => (
                    <div key={mat.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-start gap-3">
                        <FileText className="w-5 h-5 text-[#1D5B70] shrink-0 mt-0.5" aria-hidden="true" />
                        <div>
                          <p className="text-sm font-semibold text-[#16324F]">{mat.title}</p>
                          <p className="text-xs text-[#475569]">
                            Week {mat.weekNumber} · {mat.type} · <span className="font-mono tabular-nums whitespace-nowrap">{mat.fileSizeKb} KB</span>
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPreviewMaterial(mat)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#16324F] bg-white border border-[#CBD5E1] rounded hover:bg-[#F5F7FA] whitespace-nowrap"
                        >
                          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Preview Notes</span>
                        </button>
                        <a
                          href={`data:text/plain;charset=utf-8,${encodeURIComponent(`KIU Demo Resource: ${mat.title}\nWeek: ${mat.weekNumber}\nType: ${mat.type}\nPath: ${mat.objectStoragePath}`)}`}
                          download={`${mat.id}.txt`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#16324F] rounded hover:bg-[#256D85] whitespace-nowrap"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Download ({mat.fileSizeKb} KB)</span>
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'Lectures' && (
            <div role="tabpanel" id="panel-Lectures" aria-labelledby="tab-Lectures" className="bg-white border border-[#E2E8F0] rounded-lg p-6">
              <h2 className="text-lg font-bold text-[#16324F] pb-3 border-b border-[#E2E8F0]">
                Recorded Lectures (Selectable Low-Data Quality)
              </h2>
              {data.lectures.length === 0 ? (
                <div className="pt-4">
                  <EmptyState title="No recorded lectures yet" description="Low-bandwidth lecture packs and transcripts will appear once uploaded." />
                </div>
              ) : (
                <div className="divide-y divide-[#E2E8F0]">
                  {data.lectures.map((lec) => {
                    const selectedQuality = lectureQuality[lec.id] || 'Audio';
                    const isExpanded = expandedLectureId === lec.id;
                    const isPlaying = playingLectureId === lec.id;
                    const totalSec = Math.max(60, lec.durationMinutes * 60);
                    const elapsedSec = Math.min(totalSec, lectureProgressSec[lec.id] || 0);
                    const progressPct = Math.round((elapsedSec / totalSec) * 100);
                    const fmtTime = (sec: number) =>
                      `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
                    const chapters = [
                      { label: '00:00 Objectives & Context', sec: 0 },
                      { label: `${fmtTime(Math.round(totalSec * 0.35))} Core Theory`, sec: Math.round(totalSec * 0.35) },
                      { label: `${fmtTime(Math.round(totalSec * 0.7))} Worked Example`, sec: Math.round(totalSec * 0.7) },
                    ];
                    const transcriptText = [
                      `KIU Low-Data Lecture Summary — ${data.course.courseCode}`,
                      `Lecture: Week ${lec.weekNumber} · ${lec.title}`,
                      `Duration: ${lec.durationMinutes} min · Selected Quality: ${selectedQuality}`,
                      `Published: ${new Date(lec.publishedAt).toLocaleDateString()}`,
                      '',
                      'Key Takeaways (Low-Bandwidth Transcript Preview):',
                      `1. Core concepts covered in "${lec.title}" align with ${data.offering.clos[0]?.code || 'course outcomes'}.`,
                      '2. Review weekly reading pack under the Materials tab before attempting the formative quiz.',
                    ].join('\n');
                    return (
                      <div key={lec.id} className="py-4 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <div className="flex items-start gap-3">
                            <PlayCircle className="w-5 h-5 text-[#16324F] shrink-0 mt-0.5" aria-hidden="true" />
                            <div>
                              <p className="text-sm font-semibold text-[#16324F]">{lec.title}</p>
                              <p className="text-xs text-[#475569] mt-0.5">
                                Week {lec.weekNumber} · <span className="font-mono tabular-nums whitespace-nowrap">{lec.durationMinutes} min</span> · Low-Data Pack:{' '}
                                <span className="font-mono tabular-nums whitespace-nowrap">{lec.lowBandwidthSizeMb} MB</span>
                                {lec.transcriptAvailable ? ' · Transcript Ready' : ''}
                              </p>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              aria-label={`Stream quality for ${lec.title}`}
                              value={selectedQuality}
                              onChange={(e) =>
                                setLectureQuality((prev) => ({
                                  ...prev,
                                  [lec.id]: e.target.value as 'Audio' | '360p' | '720p',
                                }))
                              }
                              className="px-2.5 py-1.5 text-xs font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded"
                            >
                              <option value="Audio">Audio Only ({Math.max(4, Math.round(lec.lowBandwidthSizeMb * 0.4))} MB)</option>
                              <option value="360p">360p Low Data ({lec.lowBandwidthSizeMb} MB)</option>
                              {lec.hdAvailable && <option value="720p">720p Campus Wi-Fi</option>}
                            </select>
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              onClick={() => setExpandedLectureId(isExpanded ? null : lec.id)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded whitespace-nowrap"
                            >
                              <span>{isExpanded ? 'Hide Player' : 'Open Player / Transcript'}</span>
                              {isExpanded ? <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" /> : <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />}
                            </button>
                          </div>
                        </div>
                        {isExpanded && (
                          <div className="bg-[#F5F7FA] border border-[#E2E8F0] rounded-md p-4 space-y-3 text-xs text-[#172B3A]">
                            <div className="bg-[#16324F] text-white rounded-md p-3.5 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2.5">
                                  <button
                                    type="button"
                                    onClick={() => setPlayingLectureId(isPlaying ? null : lec.id)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#16324F] bg-[#D5A441] hover:bg-[#C69532] rounded whitespace-nowrap"
                                  >
                                    {isPlaying ? <Pause className="w-3.5 h-3.5" aria-hidden="true" /> : <Play className="w-3.5 h-3.5" aria-hidden="true" />}
                                    <span>{isPlaying ? 'Pause' : 'Play Lecture'}</span>
                                  </button>
                                  <span className="font-mono tabular-nums text-xs text-slate-200 whitespace-nowrap">
                                    {fmtTime(elapsedSec)} / {fmtTime(totalSec)}
                                  </span>
                                </div>
                                <span className="font-mono text-[11px] text-[#F6D37A] whitespace-nowrap">
                                  Stream: {selectedQuality}
                                </span>
                              </div>
                              <div className="w-full h-1.5 bg-white/20 rounded-full overflow-hidden">
                                <div
                                  className="h-full bg-[#D5A441] transition-all"
                                  style={{ width: `${progressPct}%` }}
                                />
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                                {chapters.map((ch) => (
                                  <button
                                    key={ch.label}
                                    type="button"
                                    onClick={() => {
                                      setLectureProgressSec((prev) => ({ ...prev, [lec.id]: ch.sec }));
                                      setPlayingLectureId(lec.id);
                                    }}
                                    className="px-2 py-1 text-[11px] bg-white/10 hover:bg-white/20 text-slate-100 rounded whitespace-nowrap"
                                  >
                                    {ch.label}
                                  </button>
                                ))}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-[#16324F]">
                                Transcript Excerpt (Week {lec.weekNumber})
                              </span>
                              <a
                                href={`data:text/plain;charset=utf-8,${encodeURIComponent(transcriptText)}`}
                                download={`${lec.id}-transcript.txt`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 font-medium text-[#16324F] bg-white border border-[#CBD5E1] rounded hover:bg-slate-100 whitespace-nowrap"
                              >
                                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Download Transcript (.txt)</span>
                              </a>
                            </div>
                            <p className="leading-relaxed bg-white border border-[#E2E8F0] rounded p-3">
                              Audio-first playback and compressed 360p chapters reduce mobile data consumption across Gilgit-Baltistan networks. Review{' '}
                              <strong>{data.offering.clos[0]?.code || 'CLO-1'}</strong> objectives before completing Week {lec.weekNumber} assessments.
                            </p>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {activeTab === 'Assignments' && (
            <div role="tabpanel" id="panel-Assignments" aria-labelledby="tab-Assignments" className="space-y-5">
              {data.assignments.length === 0 ? (
                <EmptyState title="No assignments published" description="Course assignments and rubrics will appear here." />
              ) : (
                data.assignments.map((asn) => {
                  const sub = data.submissions.find((s) => s.assignmentId === asn.id);
                  const rubric = data.rubrics.find((r) => r.id === asn.rubricId);
                  return (
                    <AssignmentSubmissionCard
                      key={asn.id}
                      assignment={asn}
                      existingSubmission={sub || null}
                      rubric={rubric || null}
                      onSubmitted={() => {
                        queryClient.invalidateQueries({ queryKey: ['course-workspace', offeringId] });
                        queryClient.invalidateQueries({ queryKey: ['student-summary'] });
                      }}
                    />
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'Quizzes' && (
            <div role="tabpanel" id="panel-Quizzes" aria-labelledby="tab-Quizzes" className="space-y-5">
              {data.quizzes.length === 0 ? (
                <EmptyState title="No quizzes scheduled" description="Low-stakes quizzes will appear here once published by your instructor." />
              ) : (
                data.quizzes.map((quiz) => {
                  const attemptsForQuiz = data.quizAttempts.filter((a) => a.quizId === quiz.id);
                  return (
                    <QuizAttemptCard
                      key={quiz.id}
                      quiz={quiz}
                      offeringId={data.offering.id}
                      attempts={attemptsForQuiz}
                      onSubmitted={() => {
                        queryClient.invalidateQueries({ queryKey: ['course-workspace', offeringId] });
                        queryClient.invalidateQueries({ queryKey: ['student-summary'] });
                      }}
                    />
                  );
                })
              )}
            </div>
          )}

          {activeTab === 'Attendance' && (
            <div role="tabpanel" id="panel-Attendance" aria-labelledby="tab-Attendance" className="bg-white border border-[#E2E8F0] rounded-lg p-6">
              <h2 className="text-lg font-bold text-[#16324F] pb-3 border-b border-[#E2E8F0]">
                Session Attendance History
              </h2>
              {data.attendanceRecords.length === 0 ? (
                <div className="pt-4">
                  <EmptyState title="No attendance sessions yet" description="Class attendance records appear here once your instructor submits a session." />
                </div>
              ) : (
                <>
                  <div className="md:hidden divide-y divide-[#E2E8F0] mt-2">
                    {data.attendanceRecords.map((rec) => {
                      const ses = data.attendanceSessions.find((s) => s.id === rec.sessionId);
                      return (
                        <div key={rec.id} className="py-3 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono text-xs text-[#475569] whitespace-nowrap">
                              {ses ? new Date(ses.sessionAt).toLocaleDateString() : '-'}
                            </span>
                            <StatusLabel
                              label={rec.status}
                              tone={rec.status === 'Present' || rec.status === 'Excused' ? 'success' : rec.status === 'Late' ? 'warning' : 'error'}
                            />
                          </div>
                          <p className="text-sm font-medium text-[#16324F]">{ses?.topic || rec.sessionId}</p>
                          <p className="text-xs text-[#475569]">Original entry: {rec.originalStatus}</p>
                        </div>
                      );
                    })}
                  </div>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-sm mt-3">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] text-xs text-[#475569]">
                          <th className="py-2 pr-4">Date</th>
                          <th className="py-2 pr-4">Session Topic</th>
                          <th className="py-2 pr-4">Status</th>
                          <th className="py-2">Original Record</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {data.attendanceRecords.map((rec) => {
                          const ses = data.attendanceSessions.find((s) => s.id === rec.sessionId);
                          return (
                            <tr key={rec.id}>
                              <td className="py-2.5 pr-4 font-mono tabular-nums text-xs whitespace-nowrap">
                                {ses ? new Date(ses.sessionAt).toLocaleDateString() : '-'}
                              </td>
                              <td className="py-2.5 pr-4">{ses?.topic || rec.sessionId}</td>
                              <td className="py-2.5 pr-4">
                                <StatusLabel
                                  label={rec.status}
                                  tone={rec.status === 'Present' || rec.status === 'Excused' ? 'success' : rec.status === 'Late' ? 'warning' : 'error'}
                                />
                              </td>
                              <td className="py-2.5 text-xs text-[#475569] whitespace-nowrap">{rec.originalStatus}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {activeTab === 'Grades' && (
            <div role="tabpanel" id="panel-Grades" aria-labelledby="tab-Grades" className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-5">
              <div>
                <h2 className="text-lg font-bold text-[#16324F]">Course Feedback & Published Results</h2>
                <p className="text-xs text-[#475569] mt-0.5">
                  Policy Guardrail: Draft and unverified term grade sheets remain hidden until authorized publication by the Controller of Examinations.
                </p>
              </div>

              {data.quizAttempts.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#16324F]">Quiz Attempt Scores</h3>
                  <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-md">
                    {data.quizAttempts.map((qa) => {
                      const qObj = data.quizzes.find((q) => q.id === qa.quizId);
                      return (
                        <div key={qa.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div>
                            <p className="font-semibold text-[#16324F]">{qObj?.title || qa.quizId}</p>
                            <p className="font-mono text-[#475569]">
                              Receipt {qa.receiptId} · {new Date(qa.submittedAt).toLocaleString()}
                            </p>
                          </div>
                          <StatusLabel
                            label={`${qa.score}/${qa.maxScore} (${qa.gradingState || 'Auto-Graded'})`}
                            tone={qa.gradingState === 'Pending Manual Review' ? 'warning' : 'success'}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {data.submissions.filter((s) => s.status === 'Feedback released').length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-sm font-semibold text-[#16324F]">Graded Assignment Feedback</h3>
                  {data.submissions
                    .filter((s) => s.status === 'Feedback released')
                    .map((s) => (
                      <div key={s.id} className="p-3 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-sm">
                        <p className="font-semibold">
                          Score: <span className="font-mono tabular-nums whitespace-nowrap">{s.score}</span> · Receipt{' '}
                          <span className="font-mono whitespace-nowrap">{s.receiptId}</span>
                        </p>
                        <p className="text-xs text-[#475569] mt-1">Instructor Feedback: {s.feedback}</p>
                      </div>
                    ))}
                </div>
              )}
              {data.publishedResults.length === 0 ? (
                <EmptyState
                  title="Official final result not yet published"
                  description="Final course grades appear here only after HOD verification and Controller of Examinations publication."
                />
              ) : (
                <div className="space-y-2">
                  {data.publishedResults.map((r) => (
                    <div key={r.id} className="p-4 border border-[#E2E8F0] rounded flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#16324F]">Official Grade: {r.letterGrade}</p>
                        <p className="text-xs text-[#475569] font-mono tabular-nums whitespace-nowrap">
                          Total Marks: {r.totalMarks}/100 · GP: {r.gradePoints.toFixed(2)}
                        </p>
                      </div>
                      <StatusLabel label="Controller Published" tone="success" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'Discussion' && (
            <div role="tabpanel" id="panel-Discussion" aria-labelledby="tab-Discussion" className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-5">
              <h2 className="text-lg font-bold text-[#16324F]">Course Announcements & Q&A</h2>
              {discNotice && <SuccessBanner message={discNotice} onDismiss={() => setDiscNotice(null)} />}
              {postDiscussion.error && (
                <ErrorBanner message={postDiscussion.error instanceof Error ? postDiscussion.error.message : 'Unable to post message.'} />
              )}
              <div className="space-y-3 pb-4 border-b border-[#E2E8F0]">
                <input
                  type="text"
                  value={discTitle}
                  onChange={(e) => setDiscTitle(e.target.value)}
                  placeholder="Question or topic title (min 3 chars)"
                  aria-label="Discussion topic title"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
                />
                <textarea
                  value={discBody}
                  onChange={(e) => setDiscBody(e.target.value)}
                  rows={2}
                  placeholder="Write a concise question for your instructor or classmates (min 3 chars)..."
                  aria-label="Discussion message"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
                />
                <button
                  type="button"
                  disabled={!effectiveOnline || discTitle.trim().length < 3 || discBody.trim().length < 3 || postDiscussion.isPending}
                  onClick={() => postDiscussion.mutate()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md disabled:opacity-50"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                  <span>{postDiscussion.isPending ? 'Posting...' : 'Post to Discussion'}</span>
                </button>
              </div>
              {data.discussions.length === 0 ? (
                <EmptyState title="No discussion posts yet" description="Ask a question or read announcements from your instructor here." />
              ) : (
                <div className="divide-y divide-[#E2E8F0]">
                  {data.discussions.map((d) => (
                    <div key={d.id} className="py-3.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-[#475569]">
                        <span className="font-semibold text-[#16324F]">{d.authorDisplayName}</span>
                        <span>·</span>
                        <span>{d.isAnnouncement ? 'Official Announcement' : d.authorRoleLabel}</span>
                        <span>·</span>
                        <span className="font-mono whitespace-nowrap">{new Date(d.createdAt).toLocaleDateString()}</span>
                      </div>
                      <h3 className="mt-1 text-sm font-semibold text-[#16324F]">{d.title}</h3>
                      <p className="mt-1 text-sm text-[#172B3A]">{d.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}

      {previewMaterial && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-label={`Preview of ${previewMaterial.title}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewMaterial(null);
          }}
        >
          <div className="w-full max-w-lg bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
              <div>
                <p className="text-xs font-mono text-[#1D5B70]">
                  Week {previewMaterial.weekNumber} · {previewMaterial.type} · {previewMaterial.fileSizeKb} KB
                </p>
                <h3 className="text-lg font-bold text-[#16324F] mt-0.5">{previewMaterial.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewMaterial(null)}
                aria-label="Close material preview"
                className="p-1.5 text-[#475569] hover:text-[#16324F] rounded"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
            <div className="bg-[#F5F7FA] border border-[#E2E8F0] rounded-md p-4 space-y-2 text-xs text-[#172B3A]">
              <p className="font-semibold text-[#16324F]">Compressed Study Summary ({data?.course.courseCode})</p>
              <p className="leading-relaxed">
                This low-bandwidth packet summarizes Week {previewMaterial.weekNumber} concepts aligned with{' '}
                <strong>{data?.offering.clos[0]?.code || 'CLO-1'}</strong> ({data?.offering.clos[0]?.statement || 'course learning outcome'}).
              </p>
              <p className="font-mono text-[#475569] break-all">Source Object: {previewMaterial.objectStoragePath}</p>
            </div>
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
              <button
                type="button"
                onClick={() => setPreviewMaterial(null)}
                className="px-3.5 py-2 text-xs font-medium text-[#16324F] bg-white border border-[#CBD5E1] rounded-md"
              >
                Close
              </button>
              <a
                href={`data:text/plain;charset=utf-8,${encodeURIComponent(`KIU Demo Resource: ${previewMaterial.title}\nWeek: ${previewMaterial.weekNumber}\nType: ${previewMaterial.type}\nPath: ${previewMaterial.objectStoragePath}`)}`}
                download={`${previewMaterial.id}.txt`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download Full Pack ({previewMaterial.fileSizeKb} KB)</span>
              </a>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
};

const QuizAttemptCard: React.FC<{
  quiz: CourseWorkspaceResponse['quizzes'][number];
  offeringId: string;
  attempts: QuizAttempt[];
  onSubmitted: () => void;
}> = ({ quiz, offeringId, attempts, onSubmitted }) => {
  const { session, effectiveOnline } = useAuth();
  const userId = session?.user.id || 'anon';
  const saved = loadQuizDraft(userId, quiz.id);
  const hasSavedDraft = Boolean(
    saved &&
      saved.syncState !== 'Submitted' &&
      (Object.keys(saved.answers || {}).length > 0 || Object.keys(saved.textAnswers || {}).length > 0)
  );

  const [answers, setAnswers] = useState<Record<string, number>>(saved?.answers || {});
  const [textAnswers, setTextAnswers] = useState<Record<string, string>>(saved?.textAnswers || {});
  const [draftState, setDraftState] = useState<QuizDraft | null>(saved);
  const [started, setStarted] = useState<boolean>(hasSavedDraft);
  const [remainingSec, setRemainingSec] = useState<number>(quiz.timeLimitMinutes * 60);
  const [showReview, setShowReview] = useState<boolean>(attempts.length > 0);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(saved?.errorMessage || null);

  const latestAttempt = attempts[0] || null;
  const attemptsUsed = attempts.length;
  const limitReached = attemptsUsed >= quiz.maxAttempts;

  useEffect(() => {
    if (!started || limitReached) return;
    const timer = window.setInterval(() => {
      setRemainingSec((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [started, limitReached]);

  const persistLocalDraft = (nextAnswers: Record<string, number>, nextText: Record<string, string>) => {
    const nextDraft: QuizDraft = {
      quizId: quiz.id,
      offeringId,
      studentUserId: userId,
      answers: nextAnswers,
      textAnswers: nextText,
      syncState: 'Saved on this device',
      idempotencyKey:
        draftState && draftState.syncState !== 'Submitted'
          ? draftState.idempotencyKey
          : `quiz-idem-${userId}-${quiz.id}-${Date.now()}`,
      updatedAt: new Date().toISOString(),
    };
    saveQuizDraft(nextDraft);
    setDraftState(nextDraft);
  };

  const handleSelectAnswer = (questionId: string, optionIdx: number) => {
    const nextAnswers = { ...answers, [questionId]: optionIdx };
    setAnswers(nextAnswers);
    persistLocalDraft(nextAnswers, textAnswers);
  };

  const handleTextAnswer = (questionId: string, val: string) => {
    const nextText = { ...textAnswers, [questionId]: val };
    setTextAnswers(nextText);
    persistLocalDraft(answers, nextText);
  };

  const handleSubmitOrQueue = async () => {
    if (limitReached) return;
    setErrorMsg(null);
    setNotice(null);
    const key =
      draftState && draftState.syncState !== 'Submitted'
        ? draftState.idempotencyKey
        : `quiz-idem-${userId}-${quiz.id}-${Date.now()}`;
    const queued: QuizDraft = {
      quizId: quiz.id,
      offeringId,
      studentUserId: userId,
      answers,
      textAnswers,
      syncState: effectiveOnline ? 'Syncing' : 'Pending sync',
      idempotencyKey: key,
      updatedAt: new Date().toISOString(),
    };
    saveQuizDraft(queued);
    setDraftState(queued);

    if (!effectiveOnline) {
      return;
    }

    const synced = await syncQueuedQuizDraft(queued);
    setDraftState(synced);
    if (synced.syncState === 'Submitted') {
      setAnswers({});
      setTextAnswers({});
      clearQuizDraft(userId, quiz.id);
      setStarted(false);
      setShowReview(true);
      setNotice(`Quiz submitted (${synced.score}/${synced.maxScore}) · Receipt ${synced.receiptId}`);
      onSubmitted();
    } else {
      setErrorMsg(synced.errorMessage || 'Unable to sync quiz attempt.');
    }
  };

  const handleDiscardDraft = () => {
    clearQuizDraft(userId, quiz.id);
    setAnswers({});
    setTextAnswers({});
    setDraftState(null);
    setErrorMsg(null);
  };

  const isFailedOrConflict = draftState?.syncState === 'Needs attention' || draftState?.syncState === 'Sync failed';
  const answeredCount = quiz.questions.filter((q) => {
    const qType = q.type || 'MCQ';
    if (qType === 'SHORT_ANSWER') return Boolean(textAnswers[q.id]?.trim());
    return answers[q.id] !== undefined;
  }).length;
  const computedTotal = quiz.totalMarks ?? quiz.questions.reduce((sum, q) => sum + q.points, 0);
  const timerMins = String(Math.floor(remainingSec / 60)).padStart(2, '0');
  const timerSecs = String(remainingSec % 60).padStart(2, '0');
  const progressPct = quiz.questions.length > 0 ? Math.round((answeredCount / quiz.questions.length) * 100) : 0;

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
        <div className="space-y-1 min-w-0">
          <h2 className="text-lg font-bold text-[#16324F]">{quiz.title}</h2>
          <p className="text-xs text-[#475569]">
            {quiz.isLowStakes ? 'Formative Quiz' : 'Graded Quiz'}
            {quiz.cloCode ? ` · ${quiz.cloCode}` : ''}
            {' · '}
            <span className="font-mono whitespace-nowrap">{quiz.timeLimitMinutes} min</span>
            {' · '}
            <span className="font-mono tabular-nums whitespace-nowrap">{computedTotal} marks</span>
            {quiz.passingMarks !== undefined ? ` (Pass: ${quiz.passingMarks})` : ''}
            {' · Attempts: '}
            <span className="font-mono tabular-nums whitespace-nowrap">
              {attemptsUsed}/{quiz.maxAttempts}
            </span>
            {quiz.dueAt && (
              <>
                {' · Due: '}
                <span className="font-mono whitespace-nowrap">{new Date(quiz.dueAt).toLocaleDateString()}</span>
              </>
            )}
          </p>
          {quiz.instructions && <p className="text-xs text-[#172B3A] pt-1">{quiz.instructions}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {started && !limitReached && (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono font-semibold border rounded whitespace-nowrap ${
                remainingSec <= 120
                  ? 'bg-amber-50 text-[#92400E] border-[#92400E]/40'
                  : 'bg-[#F5F7FA] text-[#16324F] border-[#CBD5E1]'
              }`}
            >
              <Clock className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{timerMins}:{timerSecs}</span>
            </span>
          )}
          {draftState && draftState.syncState !== 'Submitted' ? (
            <SyncStatusBadge state={draftState.syncState} receiptId={draftState.receiptId} />
          ) : latestAttempt ? (
            <StatusLabel
              label={
                latestAttempt.gradingState === 'Pending Manual Review'
                  ? `Auto: ${latestAttempt.score}/${latestAttempt.maxScore} (Pending Short-Answer Review)`
                  : `Scored ${latestAttempt.score}/${latestAttempt.maxScore} · ${latestAttempt.receiptId}`
              }
              tone={latestAttempt.gradingState === 'Pending Manual Review' ? 'warning' : 'success'}
            />
          ) : null}
        </div>
      </div>

      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}
      {errorMsg && (
        <ErrorBanner
          message={errorMsg}
          onRetry={effectiveOnline && !limitReached ? handleSubmitOrQueue : undefined}
          retryLabel="Retry Quiz Sync"
        />
      )}

      {isFailedOrConflict && (
        <div className="bg-[#F5F7FA] border border-[#92400E]/40 rounded-md p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[#172B3A]">Local quiz draft requires attention or can be discarded.</span>
          <button
            type="button"
            onClick={handleDiscardDraft}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#C0392B] bg-white border border-[#CBD5E1] rounded"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Discard Draft</span>
          </button>
        </div>
      )}

      {/* Pre-Start Gate OR Active Timed Player */}
      {!started && !limitReached ? (
        <div className="bg-[#F5F7FA] border border-[#E2E8F0] rounded-md p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs space-y-1 text-[#172B3A]">
            <p className="font-semibold text-[#16324F]">
              {attemptsUsed > 0 ? 'Ready for Next Attempt' : 'Ready to Begin Timed Quiz'}
            </p>
            <p className="text-[#475569]">
              {quiz.questions.length} question(s) · {quiz.timeLimitMinutes} minutes · Progress saves automatically on this device.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setRemainingSec(quiz.timeLimitMinutes * 60);
              setStarted(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-[#16324F] hover:bg-[#256D85] rounded-md whitespace-nowrap"
          >
            <Play className="w-4 h-4" aria-hidden="true" />
            <span>{attemptsUsed > 0 ? 'Start Retake Attempt' : 'Start Timed Quiz'}</span>
          </button>
        </div>
      ) : !limitReached ? (
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-[#475569]">
              <span>Completion Progress</span>
              <span className="font-mono tabular-nums">
                {answeredCount}/{quiz.questions.length} answered ({progressPct}%)
              </span>
            </div>
            <div className="w-full h-1.5 bg-[#E2E8F0] rounded-full overflow-hidden">
              <div className="h-full bg-[#256D85] transition-all" style={{ width: `${progressPct}%` }} />
            </div>
          </div>

          {quiz.questions.map((q, idx) => {
            const qType = q.type || 'MCQ';
            const displayOptions = qType === 'TRUE_FALSE' && q.options.length === 0 ? ['True', 'False'] : q.options;
            return (
              <fieldset key={q.id} className="space-y-2 pb-3 border-b border-[#E2E8F0] last:border-0">
                <legend className="text-sm font-semibold text-[#16324F]">
                  {idx + 1}. {q.prompt}{' '}
                  <span className="font-mono text-xs text-[#475569] whitespace-nowrap">
                    ({q.points} pts · {qType === 'TRUE_FALSE' ? 'True/False' : qType === 'SHORT_ANSWER' ? 'Short Answer' : 'MCQ'})
                  </span>
                </legend>
                {qType === 'SHORT_ANSWER' ? (
                  <textarea
                    rows={3}
                    value={textAnswers[q.id] ?? ''}
                    onChange={(e) => handleTextAnswer(q.id, e.target.value)}
                    aria-label={`Short answer for question ${idx + 1}`}
                    placeholder="Write a concise short answer (auto-saved locally; reviewed by instructor)..."
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
                  />
                ) : (
                  <div className="space-y-1.5 pt-1">
                    {displayOptions.map((opt, oIdx) => (
                      <label key={oIdx} className="flex items-center gap-2.5 text-sm text-[#172B3A] cursor-pointer">
                        <input
                          type="radio"
                          name={`quiz-${quiz.id}-${q.id}`}
                          checked={answers[q.id] === oIdx}
                          onChange={() => handleSelectAnswer(q.id, oIdx)}
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                )}
              </fieldset>
            );
          })}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={answeredCount === 0 || draftState?.syncState === 'Syncing'}
                onClick={handleSubmitOrQueue}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md disabled:opacity-50 whitespace-nowrap"
              >
                {effectiveOnline ? <Upload className="w-4 h-4" aria-hidden="true" /> : <CloudOff className="w-4 h-4" aria-hidden="true" />}
                <span>
                  {effectiveOnline
                    ? isFailedOrConflict
                      ? 'Retry Quiz Sync'
                      : 'Submit Quiz Attempt'
                    : 'Queue Quiz Offline (Pending Sync)'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setStarted(false)}
                className="px-3 py-2 text-xs font-medium text-[#475569] hover:text-[#16324F] border border-[#CBD5E1] rounded-md"
              >
                Pause & Collapse
              </button>
            </div>
            <span className="text-xs text-[#475569]">
              {answeredCount}/{quiz.questions.length} answered · Auto-saved on this device
            </span>
          </div>
        </div>
      ) : null}

      {/* Attempt History & Post-Attempt Explanations */}
      {attempts.length > 0 && (
        <div className="pt-3 border-t border-[#E2E8F0] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-bold text-[#16324F]">
              Submitted Attempts ({attempts.length})
            </h3>
            <button
              type="button"
              onClick={() => setShowReview(!showReview)}
              className="text-xs font-medium text-[#1D5B70] hover:underline whitespace-nowrap"
            >
              {showReview ? 'Hide Attempt Review' : 'Show Attempt Review'}
            </button>
          </div>
          {showReview && (
            <div className="space-y-3">
              <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-md">
                {attempts.map((att, i) => (
                  <div key={att.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div>
                      <span className="font-semibold text-[#16324F]">Attempt #{attempts.length - i}</span>
                      <span className="mx-1.5 text-[#475569]">·</span>
                      <span className="font-mono text-[#475569]">{att.receiptId}</span>
                      <span className="mx-1.5 text-[#475569]">·</span>
                      <span className="font-mono text-[#475569]">{new Date(att.submittedAt).toLocaleString()}</span>
                    </div>
                    <StatusLabel
                      label={`${att.score}/${att.maxScore} (${att.gradingState || 'Auto-Graded'})`}
                      tone={att.gradingState === 'Pending Manual Review' ? 'warning' : 'success'}
                    />
                  </div>
                ))}
              </div>

              {latestAttempt && (
                <div className="bg-[#F5F7FA] border border-[#E2E8F0] rounded-md p-3.5 space-y-2 text-xs">
                  <p className="font-semibold text-[#16324F]">Latest Submission Breakdown</p>
                  {quiz.questions.map((q, idx) => {
                    const qType = q.type || 'MCQ';
                    const displayOptions = qType === 'TRUE_FALSE' && q.options.length === 0 ? ['True', 'False'] : q.options;
                    const chosenIdx = latestAttempt.answers[q.id];
                    const chosenText =
                      qType === 'SHORT_ANSWER'
                        ? latestAttempt.textAnswers?.[q.id] || 'No answer provided'
                        : chosenIdx !== undefined && displayOptions[chosenIdx]
                          ? displayOptions[chosenIdx]
                          : 'Not answered';
                    return (
                      <div key={q.id} className="bg-white border border-[#E2E8F0] rounded p-2.5 space-y-1">
                        <p className="font-medium text-[#16324F]">
                          {idx + 1}. {q.prompt}
                        </p>
                        <p className="text-[#475569]">
                          Your Answer: <strong className="text-[#172B3A]">{chosenText}</strong>
                        </p>
                        {q.explanation && (
                          <p className="text-[#1D5B70]">
                            <strong>Explanation:</strong> {q.explanation}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const AssignmentSubmissionCard: React.FC<{
  assignment: Assignment;
  existingSubmission: Submission | null;
  rubric: Rubric | null;
  onSubmitted: () => void;
}> = ({ assignment, existingSubmission, rubric, onSubmitted }) => {
  const { session, effectiveOnline } = useAuth();
  const userId = session?.user.id || 'anon';
  const saved = loadAssignmentDraft(userId, assignment.id);

  const [textResponse, setTextResponse] = useState(saved?.textResponse || existingSubmission?.textResponse || '');
  const [fileName, setFileName] = useState(saved?.fileName || existingSubmission?.fileName || 'solution_draft.pdf');
  const [fileSizeKb, setFileSizeKb] = useState(saved?.fileSizeKb || existingSubmission?.fileSizeKb || 240);
  const [draftState, setDraftState] = useState<AssignmentDraft | null>(saved);
  const [serverError, setServerError] = useState<string | null>(saved?.errorMessage || null);

  const handleSaveLocalDraft = (nextText: string, nextFile: string, nextSize: number) => {
    const nextDraft: AssignmentDraft = {
      assignmentId: assignment.id,
      studentUserId: userId,
      textResponse: nextText,
      fileName: nextFile,
      fileSizeKb: nextSize,
      syncState: 'Saved on this device',
      idempotencyKey: draftState?.idempotencyKey || `idem-${userId}-${assignment.id}-${Date.now()}`,
      updatedAt: new Date().toISOString(),
    };
    saveAssignmentDraft(nextDraft);
    setDraftState(nextDraft);
  };

  const handleSubmitOrQueue = async () => {
    setServerError(null);
    const key = draftState?.idempotencyKey || `idem-${userId}-${assignment.id}-${Date.now()}`;
    const baseDraft: AssignmentDraft = {
      assignmentId: assignment.id,
      studentUserId: userId,
      textResponse,
      fileName,
      fileSizeKb,
      syncState: effectiveOnline ? 'Syncing' : 'Pending sync',
      idempotencyKey: key,
      updatedAt: new Date().toISOString(),
    };
    saveAssignmentDraft(baseDraft);
    setDraftState(baseDraft);

    if (!effectiveOnline) {
      return;
    }

    const synced = await syncQueuedDraft(baseDraft);
    setDraftState(synced);
    if (synced.syncState === 'Needs attention' || synced.syncState === 'Sync failed') {
      setServerError(synced.errorMessage || 'Server validation or network sync failed.');
    } else if (synced.syncState === 'Submitted') {
      onSubmitted();
    }
  };

  const handleDiscardDraft = () => {
    clearAssignmentDraft(userId, assignment.id);
    setDraftState(null);
    setServerError(null);
  };

  const isFailedOrConflict = draftState?.syncState === 'Needs attention' || draftState?.syncState === 'Sync failed';

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
        <div>
          <h3 className="text-lg font-bold text-[#16324F]">{assignment.title}</h3>
          <p className="text-xs text-[#475569] mt-1 font-mono tabular-nums">
            Due: {new Date(assignment.dueAt).toLocaleString()} · Max Marks: {assignment.maxMarks} · Allowed: {assignment.allowedFileTypes.join(', ')} (≤ {assignment.maxSizeMb} MB)
          </p>
        </div>
        {existingSubmission && !isFailedOrConflict ? (
          <SyncStatusBadge state="Submitted" receiptId={existingSubmission.receiptId} />
        ) : draftState ? (
          <SyncStatusBadge state={draftState.syncState} receiptId={draftState.receiptId} />
        ) : null}
      </div>

      <p className="text-sm text-[#172B3A]">{assignment.instructions}</p>

      {rubric && (
        <div className="bg-[#F5F7FA] border border-[#E2E8F0] rounded-md p-3.5">
          <p className="text-xs font-semibold text-[#16324F] mb-2">{rubric.title}</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            {rubric.criteria.map((c) => (
              <div key={c.id}>
                <p className="font-semibold text-[#172B3A]">
                  {c.title} ({c.maxPoints} pts)
                </p>
                <p className="text-[#475569]">{c.description}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {serverError && (
        <ErrorBanner
          message={serverError}
          onRetry={effectiveOnline ? handleSubmitOrQueue : undefined}
          retryLabel="Retry Upload"
        />
      )}

      {isFailedOrConflict && (
        <div className="bg-[#F5F7FA] border border-[#92400E]/40 rounded-md p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[#172B3A]">
            Edit the fields below (e.g., valid file extension or size) and retry, or discard the conflicted local draft.
          </span>
          <button
            type="button"
            onClick={handleDiscardDraft}
            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#C0392B] bg-white border border-[#CBD5E1] rounded"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Discard Local Draft</span>
          </button>
        </div>
      )}

      <div className="space-y-3 pt-2">
        <div>
          <label htmlFor={`resp-${assignment.id}`} className="block text-sm font-medium text-[#172B3A] mb-1">
            Written Summary / Notes
          </label>
          <textarea
            id={`resp-${assignment.id}`}
            rows={3}
            value={textResponse}
            onChange={(e) => {
              setTextResponse(e.target.value);
              handleSaveLocalDraft(e.target.value, fileName, fileSizeKb);
            }}
            placeholder="Write your submission notes (auto-saved locally on this device)..."
            className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
          />
          {textResponse.trim().length > 0 && textResponse.trim().length < 5 && (
            <p className="mt-1 text-xs text-[#92400E]">Summary must be at least 5 characters.</p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor={`file-${assignment.id}`} className="block text-xs font-medium text-[#475569] mb-1">
              Attachment Filename (validated by server allowlist)
            </label>
            <input
              id={`file-${assignment.id}`}
              type="text"
              value={fileName}
              onChange={(e) => {
                setFileName(e.target.value);
                handleSaveLocalDraft(textResponse, e.target.value, fileSizeKb);
              }}
              className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-md"
            />
          </div>
          <div>
            <label htmlFor={`size-${assignment.id}`} className="block text-xs font-medium text-[#475569] mb-1">
              Payload Size (KB, max {assignment.maxSizeMb * 1024} KB)
            </label>
            <input
              id={`size-${assignment.id}`}
              type="number"
              value={fileSizeKb}
              onChange={(e) => {
                const v = Number(e.target.value) || 0;
                setFileSizeKb(v);
                handleSaveLocalDraft(textResponse, fileName, v);
              }}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#CBD5E1] rounded-md"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleSubmitOrQueue}
            disabled={textResponse.trim().length < 5 || draftState?.syncState === 'Syncing'}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md disabled:opacity-50"
          >
            {effectiveOnline ? <Upload className="w-4 h-4" aria-hidden="true" /> : <CloudOff className="w-4 h-4" aria-hidden="true" />}
            <span>
              {effectiveOnline
                ? isFailedOrConflict
                  ? 'Retry Submission Sync'
                  : 'Submit for Server Receipt'
                : 'Queue Offline (Pending Sync)'}
            </span>
          </button>
          <span className="text-xs text-[#475569]">
            {effectiveOnline
              ? 'Server verifies enrollment, file extension, and size before issuing receipt.'
              : 'Offline: Draft will remain Pending sync until connection returns.'}
          </span>
        </div>
      </div>
    </div>
  );
};

export const StudentAssignmentsPage: React.FC = () => {
  const { session } = useAuth();
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'Pending' | 'Submitted'>('All');
  const debouncedSearch = useDebouncedValue(searchTerm, 200);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['student-summary', session?.user.id],
    queryFn: () => apiRequest<PortalSummaryResponse>('/student/portal-summary'),
  });

  const filteredAssignments = useMemo(() => {
    const list = data?.upcomingAssignments || [];
    const term = debouncedSearch.trim().toLowerCase();
    return list.filter((item) => {
      if (statusFilter === 'Pending' && item.submission) return false;
      if (statusFilter === 'Submitted' && !item.submission) return false;
      if (!term) return true;
      return (
        item.courseCode.toLowerCase().includes(term) ||
        item.assignment.title.toLowerCase().includes(term) ||
        (item.submission?.receiptId || '').toLowerCase().includes(term)
      );
    });
  }, [data?.upcomingAssignments, debouncedSearch, statusFilter]);

  return (
    <AppShell title="Assignments & Offline Submission Queue" subtitle="Compose offline safely and receive server-verified receipts">
      {isLoading ? (
        <LoadingRows rows={4} />
      ) : error ? (
        <ErrorBanner message="Unable to load assignments." onRetry={() => refetch()} />
      ) : data && data.upcomingAssignments.length === 0 ? (
        <EmptyState title="No active assignments" description="Assignments published by your course instructors will appear here." />
      ) : data ? (
        <div className="space-y-4">
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                aria-label="Search assignments or receipt IDs"
                placeholder="Search course, title, or receipt ID..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-[#CBD5E1] rounded-md"
              />
            </div>
            <div className="inline-flex border border-[#CBD5E1] rounded-md overflow-hidden" role="group" aria-label="Filter assignments">
              {(['All', 'Pending', 'Submitted'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={statusFilter === f}
                  onClick={() => setStatusFilter(f)}
                  className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    statusFilter === f ? 'bg-[#16324F] text-white' : 'bg-white text-[#172B3A] hover:bg-[#F5F7FA]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {filteredAssignments.length === 0 ? (
            <EmptyState
              title="No matching assignments"
              description="Clear your assignment search or status filter to view all course submissions."
              actionLabel="Reset Assignment Filters"
              onAction={() => {
                setSearchTerm('');
                setStatusFilter('All');
              }}
            />
          ) : (
            <>
              <div className="md:hidden space-y-3">
                {filteredAssignments.map((item) => (
                  <div key={item.assignment.id} className="bg-white border border-[#E2E8F0] rounded-lg p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-xs font-bold text-[#1D5B70] whitespace-nowrap">{item.courseCode}</span>
                      <span className="font-mono text-xs text-[#475569] whitespace-nowrap">
                        Due {new Date(item.assignment.dueAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-sm font-semibold text-[#16324F]">{item.assignment.title}</p>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      {item.submission ? (
                        <StatusLabel label={`${item.submission.status} · ${item.submission.receiptId}`} tone="success" />
                      ) : (
                        <StatusLabel label="Pending Submission" tone="warning" />
                      )}
                      <Link
                        to={`/student/courses/${item.assignment.offeringId}?tab=Assignments`}
                        className="text-xs font-medium text-[#1D5B70] hover:underline whitespace-nowrap"
                      >
                        Open Submission
                      </Link>
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden md:block bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#F5F7FA] text-xs text-[#475569]">
                      <th className="py-3 px-4">Course</th>
                      <th className="py-3 px-4">Assignment</th>
                      <th className="py-3 px-4">Due Date</th>
                      <th className="py-3 px-4">Status / Receipt</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {filteredAssignments.map((item) => (
                      <tr key={item.assignment.id} className="hover:bg-[#F5F7FA]">
                        <td className="py-3 px-4 font-mono font-semibold text-[#16324F] whitespace-nowrap">{item.courseCode}</td>
                        <td className="py-3 px-4">{item.assignment.title}</td>
                        <td className="py-3 px-4 font-mono tabular-nums text-xs whitespace-nowrap">
                          {new Date(item.assignment.dueAt).toLocaleDateString()}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {item.submission ? (
                            <StatusLabel label={`${item.submission.status} · ${item.submission.receiptId}`} tone="success" />
                          ) : (
                            <StatusLabel label="Pending Submission" tone="warning" />
                          )}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <Link
                            to={`/student/courses/${item.assignment.offeringId}?tab=Assignments`}
                            className="text-sm font-medium text-[#1D5B70] hover:underline whitespace-nowrap"
                          >
                            Open Submission
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      ) : null}
    </AppShell>
  );
};

export const StudentAttendancePage: React.FC = () => {
  const { session } = useAuth();
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['student-summary', session?.user.id],
    queryFn: () => apiRequest<PortalSummaryResponse>('/student/portal-summary'),
  });

  return (
    <AppShell title="Attendance & Timetable" subtitle="Weekly class schedule and 75% exam eligibility tracking">
      {isLoading ? (
        <LoadingRows rows={4} />
      ) : error ? (
        <ErrorBanner message="Unable to load attendance and timetable." onRetry={() => refetch()} />
      ) : data && data.courses.length === 0 ? (
        <EmptyState title="No enrolled offerings" description="Enrolled course schedules and attendance tracking will appear here." />
      ) : data ? (
        <>
          <div className="md:hidden space-y-3">
            {data.courses.map((c) => (
              <div key={c.offering.id} className="bg-white border border-[#E2E8F0] rounded-lg p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-[#16324F]">
                    <span className="font-mono whitespace-nowrap">{c.course.courseCode}</span> · {c.course.title}
                  </p>
                  <StatusLabel
                    label={c.attendancePct >= 75 ? 'Eligible' : 'Below 75%'}
                    tone={c.attendancePct >= 75 ? 'success' : 'error'}
                  />
                </div>
                <p className="text-xs text-[#475569]">{c.offering.scheduleSlot} · {c.offering.room}</p>
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums text-[#172B3A]">
                    <span>Sessions: {c.sessionsCount}</span>
                    <span>{c.attendancePct}% (Min 75%)</span>
                  </div>
                  <div className="w-full h-1.5 bg-[#E2E8F0] rounded overflow-hidden">
                    <div
                      className={`h-full ${c.attendancePct >= 75 ? 'bg-[#14724E]' : 'bg-[#C0392B]'}`}
                      style={{ width: `${Math.min(100, Math.max(0, c.attendancePct))}%` }}
                    />
                  </div>
                </div>
                <Link
                  to={`/student/courses/${c.offering.id}?tab=Attendance`}
                  className="inline-block text-xs font-medium text-[#1D5B70] hover:underline whitespace-nowrap"
                >
                  Inspect Session Log
                </Link>
              </div>
            ))}
          </div>
          <div className="hidden md:block bg-white border border-[#E2E8F0] rounded-lg overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#F5F7FA] text-xs text-[#475569]">
                  <th className="py-3 px-4">Course</th>
                  <th className="py-3 px-4">Schedule & Room</th>
                  <th className="py-3 px-4 text-right">Sessions</th>
                  <th className="py-3 px-4 w-44">Attendance Progress</th>
                  <th className="py-3 px-4">Exam Rule (≥75%)</th>
                  <th className="py-3 px-4 text-right">Log</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {data.courses.map((c) => (
                  <tr key={c.offering.id} className="hover:bg-[#F5F7FA]/60">
                    <td className="py-3 px-4 font-semibold text-[#16324F] whitespace-nowrap">
                      {c.course.courseCode} · {c.course.title}
                    </td>
                    <td className="py-3 px-4 text-[#475569]">
                      {c.offering.scheduleSlot} · {c.offering.room}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">{c.sessionsCount}</td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-2 bg-[#E2E8F0] rounded overflow-hidden">
                          <div
                            className={`h-full ${c.attendancePct >= 75 ? 'bg-[#14724E]' : 'bg-[#C0392B]'}`}
                            style={{ width: `${Math.min(100, Math.max(0, c.attendancePct))}%` }}
                          />
                        </div>
                        <span className="font-mono text-xs tabular-nums whitespace-nowrap w-11 text-right">
                          {c.attendancePct}%
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <StatusLabel
                        label={c.attendancePct >= 75 ? 'Eligible' : 'Below 75%'}
                        tone={c.attendancePct >= 75 ? 'success' : 'error'}
                      />
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <Link
                        to={`/student/courses/${c.offering.id}?tab=Attendance`}
                        className="text-xs font-medium text-[#1D5B70] hover:underline whitespace-nowrap"
                      >
                        View Log
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </AppShell>
  );
};

const AdmitCardModal: React.FC<{
  item: PortalSummaryResponse['exams'][number] | null;
  studentName?: string;
  studentNumber?: string;
  onClose: () => void;
}> = ({ item, studentName, studentNumber, onClose }) => {
  const titleId = useId();

  useEffect(() => {
    if (!item) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [item, onClose]);

  if (!item) return null;

  const admitSlipText = [
    'KARAKORAM INTERNATIONAL UNIVERSITY (KIU) — EXAMINATION ADMIT CARD (DEMO)',
    '======================================================================',
    `Student Name  : ${studentName || 'Demo Student'}`,
    `Registration  : ${studentNumber || 'DEMO-STUDENT'}`,
    `Course        : ${item.exam.courseCode} · ${item.exam.courseTitle}`,
    `Exam Type     : ${item.exam.examType}`,
    `Date & Time   : ${item.exam.examDate} · ${item.exam.startTime}`,
    `Room / Venue  : ${item.exam.room}`,
    `Invigilator   : ${item.exam.invigilator}`,
    `Attendance    : ${item.attendancePct}% (Min ${item.exam.minAttendancePct}%)`,
    `Fee Clearance : ${item.feeCleared ? 'Cleared' : 'Pending'}`,
    '----------------------------------------------------------------------',
    'Bring KIU Student Card and this Admit Slip 15 minutes before exam.',
  ].join('\n');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
          <div>
            <p className="text-xs font-semibold text-[#1D5B70]">CONTROLLER OF EXAMINATIONS · ADMIT CARD</p>
            <h3 id={titleId} className="text-lg font-bold text-[#16324F] mt-0.5">
              {item.exam.courseCode} ({item.exam.examType})
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close admit card modal"
            className="print:hidden p-1.5 text-[#475569] hover:text-[#16324F] rounded"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="bg-[#F5F7FA] border border-[#E2E8F0] rounded-md p-3.5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <span className="text-[#475569] block">Candidate</span>
            <span className="font-semibold text-[#16324F]">{studentName || 'Demo Student'}</span>
            <span className="font-mono text-[#475569] block whitespace-nowrap">{studentNumber || 'DEMO-STUDENT'}</span>
          </div>
          <div>
            <span className="text-[#475569] block">Clearance Status</span>
            <StatusLabel label="Eligible & Issued" tone="success" />
          </div>
          <div>
            <span className="text-[#475569] block">Exam Schedule</span>
            <span className="font-mono tabular-nums text-[#16324F] whitespace-nowrap">
              {item.exam.examDate} · {item.exam.startTime}
            </span>
          </div>
          <div>
            <span className="text-[#475569] block">Room / Invigilator</span>
            <span className="text-[#16324F] font-medium">
              {item.exam.room} · {item.exam.invigilator}
            </span>
          </div>
        </div>

        <div className="print:hidden flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
          <a
            href={`data:text/plain;charset=utf-8,${encodeURIComponent(admitSlipText)}`}
            download={`${item.exam.courseCode}-${item.exam.examType}-admit-card.txt`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded-md hover:bg-slate-200 whitespace-nowrap"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Download Admit Slip (.txt)</span>
          </a>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md whitespace-nowrap"
          >
            <Printer className="w-4 h-4" aria-hidden="true" />
            <span>Print Admit Card</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const StudentResultsPage: React.FC = () => {
  const { session, effectiveOnline } = useAuth();
  const queryClient = useQueryClient();
  const [purpose, setPurpose] = useState('HEC / Scholarship Verification (Demo)');
  const [txNotice, setTxNotice] = useState<string | null>(null);
  const [txError, setTxError] = useState<string | null>(null);
  const [selectedAdmitItem, setSelectedAdmitItem] = useState<PortalSummaryResponse['exams'][number] | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['student-summary', session?.user.id],
    queryFn: () => apiRequest<PortalSummaryResponse>('/student/portal-summary'),
  });

  const requestTranscript = useMutation({
    mutationFn: () =>
      apiRequest('/student/transcript-requests', {
        method: 'POST',
        body: { purpose },
      }),
    onSuccess: () => {
      setTxError(null);
      setTxNotice('Transcript request logged with automated fee & eligibility verification.');
      queryClient.invalidateQueries({ queryKey: ['student-summary'] });
    },
    onError: (err) => {
      setTxNotice(null);
      setTxError(err instanceof Error ? err.message : 'Unable to submit transcript request.');
    },
  });

  return (
    <AppShell title="Examinations, Admit Card & Official Results" subtitle="Only results published by the Controller of Examinations appear here">
      {isLoading ? (
        <LoadingRows rows={5} />
      ) : error ? (
        <ErrorBanner message="Unable to load results." onRetry={() => refetch()} />
      ) : data ? (
        <div className="space-y-6">
          {/* Official Published Results */}
          <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
              <h2 className="text-lg font-bold text-[#16324F]">Published Results & Term GPA</h2>
              <span className="text-base font-bold font-mono tabular-nums text-[#16324F] whitespace-nowrap">
                GPA: {data.computedGpa.toFixed(2)}
              </span>
            </div>
            {data.publishedResults.length === 0 ? (
              <EmptyState
                title="No published results yet"
                description="Draft or unvalidated faculty marks are never exposed prior to Controller publication."
              />
            ) : (
              <>
                <div className="md:hidden space-y-3">
                  {data.publishedResults.map((p) => (
                    <div key={p.result.id} className="border border-[#E2E8F0] rounded-lg p-4 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-xs text-[#475569] whitespace-nowrap">{p.termCode}</span>
                        <StatusLabel label="Published" tone="success" />
                      </div>
                      <p className="text-sm font-semibold text-[#16324F]">
                        <span className="font-mono whitespace-nowrap">{p.courseCode}</span> · {p.courseTitle}
                      </p>
                      <p className="text-xs font-mono tabular-nums text-[#172B3A] whitespace-nowrap">
                        Marks: {p.result.totalMarks}/100 · Grade: <strong>{p.result.letterGrade}</strong> · {p.result.creditHours} Cr. Hrs
                      </p>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] text-xs text-[#475569]">
                        <th className="py-2 pr-4">Term</th>
                        <th className="py-2 pr-4">Course</th>
                        <th className="py-2 pr-4 text-right">Cr. Hrs</th>
                        <th className="py-2 pr-4 text-right">Marks</th>
                        <th className="py-2 pr-4">Grade</th>
                        <th className="py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {data.publishedResults.map((p) => (
                        <tr key={p.result.id}>
                          <td className="py-2.5 pr-4 font-mono text-xs whitespace-nowrap">{p.termCode}</td>
                          <td className="py-2.5 pr-4 font-semibold text-[#16324F]">
                            <span className="font-mono whitespace-nowrap">{p.courseCode}</span> · {p.courseTitle}
                          </td>
                          <td className="py-2.5 pr-4 text-right font-mono tabular-nums whitespace-nowrap">{p.result.creditHours}</td>
                          <td className="py-2.5 pr-4 text-right font-mono tabular-nums whitespace-nowrap">{p.result.totalMarks}</td>
                          <td className="py-2.5 pr-4 font-bold whitespace-nowrap">{p.result.letterGrade}</td>
                          <td className="py-2.5 whitespace-nowrap">
                            <StatusLabel label="Published" tone="success" />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          {/* Admit Card & Exam Eligibility */}
          <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
            <h2 className="text-lg font-bold text-[#16324F] pb-3 border-b border-[#E2E8F0]">
              Fall 2026 Examination Admit Card & Eligibility
            </h2>
            {data.exams.length === 0 ? (
              <EmptyState title="No exams scheduled yet" description="Examination dates and admit card clearance appear once scheduled by the Controller." />
            ) : (
              <>
                <div className="md:hidden space-y-3">
                  {data.exams.map((item) => (
                    <div key={item.exam.id} className="border border-[#E2E8F0] rounded-lg p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-[#16324F]">
                          <span className="font-mono whitespace-nowrap">{item.exam.courseCode}</span> ({item.exam.examType})
                        </p>
                        <StatusLabel label={item.eligible ? 'Admit Card Issued' : 'Hold'} tone={item.eligible ? 'success' : 'error'} />
                      </div>
                      <p className="text-xs font-mono text-[#475569] whitespace-nowrap">
                        {item.exam.examDate} · {item.exam.startTime} · {item.exam.room}
                      </p>
                      <div className="flex items-center justify-between text-xs pt-1">
                        <span className="font-mono whitespace-nowrap">Attendance: {item.attendancePct}%</span>
                        <StatusLabel label={item.feeCleared ? 'Fee Cleared' : 'Fee Pending'} tone={item.feeCleared ? 'success' : 'warning'} />
                      </div>
                      {item.eligible && (
                        <button
                          type="button"
                          onClick={() => setSelectedAdmitItem(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded hover:bg-slate-200 whitespace-nowrap"
                        >
                          <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>View / Print Admit Card</span>
                        </button>
                      )}
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] text-xs text-[#475569]">
                        <th className="py-2 pr-4">Course</th>
                        <th className="py-2 pr-4">Date & Time</th>
                        <th className="py-2 pr-4">Room</th>
                        <th className="py-2 pr-4 text-right">Attendance</th>
                        <th className="py-2 pr-4">Fee Clearance</th>
                        <th className="py-2 pr-4">Admit Card</th>
                        <th className="py-2 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {data.exams.map((item) => (
                        <tr key={item.exam.id}>
                          <td className="py-2.5 pr-4 font-semibold text-[#16324F] whitespace-nowrap">
                            <span className="font-mono">{item.exam.courseCode}</span> ({item.exam.examType})
                          </td>
                          <td className="py-2.5 pr-4 font-mono text-xs tabular-nums whitespace-nowrap">
                            {item.exam.examDate} · {item.exam.startTime}
                          </td>
                          <td className="py-2.5 pr-4 whitespace-nowrap">{item.exam.room}</td>
                          <td className="py-2.5 pr-4 text-right font-mono tabular-nums whitespace-nowrap">{item.attendancePct}%</td>
                          <td className="py-2.5 pr-4 whitespace-nowrap">
                            <StatusLabel label={item.feeCleared ? 'Cleared' : 'Pending'} tone={item.feeCleared ? 'success' : 'warning'} />
                          </td>
                          <td className="py-2.5 pr-4 whitespace-nowrap">
                            <StatusLabel label={item.eligible ? 'Admit Card Issued' : 'Hold'} tone={item.eligible ? 'success' : 'error'} />
                          </td>
                          <td className="py-2.5 text-right whitespace-nowrap">
                            {item.eligible ? (
                              <button
                                type="button"
                                onClick={() => setSelectedAdmitItem(item)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded hover:bg-slate-200 whitespace-nowrap"
                              >
                                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Admit Slip</span>
                              </button>
                            ) : (
                              <span className="text-xs text-[#92400E]">
                                {!item.feeCleared ? 'Clear fee' : 'Attendance < 75%'}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          {/* Transcript Request Workflow */}
          <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
            <h2 className="text-lg font-bold text-[#16324F]">Transcript Request (Eligibility & Fee Check)</h2>
            {txNotice && <SuccessBanner message={txNotice} onDismiss={() => setTxNotice(null)} />}
            {txError && <ErrorBanner message={txError} onRetry={() => setTxError(null)} retryLabel="Dismiss" />}
            <div className="flex flex-wrap gap-3">
              <input
                type="text"
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                aria-label="Transcript request purpose"
                className="flex-1 min-w-[220px] px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
              />
              <button
                type="button"
                disabled={!effectiveOnline || purpose.trim().length < 4 || requestTranscript.isPending}
                onClick={() => requestTranscript.mutate()}
                className="px-4 py-2 text-sm font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md disabled:opacity-50 whitespace-nowrap"
              >
                {requestTranscript.isPending ? 'Submitting...' : 'Submit Transcript Request'}
              </button>
            </div>
            {data.transcriptRequests.length > 0 && (
              <div className="divide-y divide-[#E2E8F0] pt-2">
                {data.transcriptRequests.map((tr) => (
                  <div key={tr.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span>
                      <span className="font-mono text-xs text-[#475569] whitespace-nowrap">{tr.id}</span> · {tr.purpose}
                    </span>
                    <StatusLabel label={tr.status} tone="info" />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}

      <AdmitCardModal
        item={selectedAdmitItem}
        studentName={session?.user.displayName}
        studentNumber={session?.studentProfile?.studentNumber}
        onClose={() => setSelectedAdmitItem(null)}
      />
    </AppShell>
  );
};

type StudentChallanFilter = 'All' | 'Issued' | 'Cleared' | 'Exception';

const OPEN_CHALLAN_STATES = new Set(['Draft', 'Issued', 'Awaiting payment', 'Payment reported', 'Exception']);

export const StudentFeesPage: React.FC = () => {
  const { session, effectiveOnline } = useAuth();
  const queryClient = useQueryClient();
  const [includeShuttle, setIncludeShuttle] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [statusFilter, setStatusFilter] = useState<StudentChallanFilter>('All');
  const [selectedVoucher, setSelectedVoucher] = useState<Challan | null>(null);
  const [selectedReportChallan, setSelectedReportChallan] = useState<Challan | null>(null);
  const [reportModalError, setReportModalError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [duplicateConfirm, setDuplicateConfirm] = useState<{
    includeOptionalShuttle: boolean;
    existingRef: string;
    existingState: string;
    existingAmountPaisa: number;
  } | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['student-summary', session?.user.id],
    queryFn: () => apiRequest<PortalSummaryResponse>('/student/portal-summary'),
  });

  const openChallan = useMemo(
    () => (data?.challans || []).find((c) => OPEN_CHALLAN_STATES.has(c.paymentState)) || null,
    [data?.challans]
  );

  const invalidateFeeRelated = () => {
    queryClient.invalidateQueries({ queryKey: ['student-summary'] });
    queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
    queryClient.invalidateQueries({ queryKey: ['examinations-overview'] });
    queryClient.invalidateQueries({ queryKey: ['vc-executive'] });
  };

  const requestChallan = useMutation({
    mutationFn: (input: { includeOptionalShuttle: boolean; confirmDuplicate?: boolean }) =>
      apiRequest<{ challan: Challan }>('/challans', {
        method: 'POST',
        body: {
          includeOptionalShuttle: input.includeOptionalShuttle,
          confirmDuplicate: input.confirmDuplicate,
          idempotencyKey: `stu-chal-${session?.user.id || 'demo'}-${Date.now()}`,
        },
      }),
    onSuccess: (res) => {
      setDuplicateConfirm(null);
      setActionError(null);
      setActionNotice(`Generated demo fee challan ${res.challan.referenceNumber} (${formatPkrFromPaisa(res.challan.netPayablePaisa)}).`);
      invalidateFeeRelated();
    },
    onError: (err, vars) => {
      if (err instanceof ApiClientError && err.code === 'DUPLICATE_OPEN_CHALLAN') {
        const existing = (err.details?.existingChallan || {}) as {
          referenceNumber?: string;
          paymentState?: string;
          netPayablePaisa?: number;
        };
        setDuplicateConfirm({
          includeOptionalShuttle: vars.includeOptionalShuttle,
          existingRef: existing.referenceNumber || 'Open Challan',
          existingState: existing.paymentState || 'Issued',
          existingAmountPaisa: existing.netPayablePaisa ?? 0,
        });
        return;
      }
      setActionNotice(null);
      setActionError(err instanceof Error ? err.message : 'Unable to generate challan.');
    },
  });

  const reportSimulatedPayment = useMutation({
    mutationFn: (input: {
      challanId: string;
      bankChannel: string;
      transactionRef: string;
      paymentDate: string;
      note?: string;
    }) =>
      apiRequest<{ challan: Challan }>(`/challans/${input.challanId}/simulate-payment-report`, {
        method: 'POST',
        body: {
          bankChannel: input.bankChannel,
          transactionRef: input.transactionRef,
          paymentDate: input.paymentDate,
          note: input.note,
        },
      }),
    onSuccess: (res) => {
      setSelectedReportChallan(null);
      setReportModalError(null);
      setActionError(null);
      setActionNotice(
        `Simulated payment (${res.challan.reportedTransactionRef || res.challan.simulatedPaymentRef}) reported for ${res.challan.referenceNumber}. Pending Finance verification.`
      );
      invalidateFeeRelated();
    },
    onError: (err) => {
      setReportModalError(err instanceof Error ? err.message : 'Unable to submit simulated payment report.');
    },
  });

  const handleGenerateClick = () => {
    if (openChallan) {
      setDuplicateConfirm({
        includeOptionalShuttle: includeShuttle,
        existingRef: openChallan.referenceNumber,
        existingState: openChallan.paymentState,
        existingAmountPaisa: openChallan.netPayablePaisa,
      });
      return;
    }
    requestChallan.mutate({ includeOptionalShuttle: includeShuttle });
  };

  const filteredChallans = useMemo(() => {
    const list = data?.challans || [];
    const term = debouncedSearch.trim().toLowerCase();
    return list.filter((ch) => {
      if (statusFilter === 'Issued' && !['Draft', 'Issued', 'Awaiting payment', 'Payment reported'].includes(ch.paymentState)) return false;
      if (statusFilter === 'Cleared' && !['Cleared', 'Reconciled'].includes(ch.paymentState)) return false;
      if (statusFilter === 'Exception' && ch.paymentState !== 'Exception') return false;
      if (!term) return true;
      return (
        ch.referenceNumber.toLowerCase().includes(term) ||
        ch.dueDate.includes(term) ||
        (ch.reportedTransactionRef || ch.simulatedPaymentRef || '').toLowerCase().includes(term)
      );
    });
  }, [data?.challans, debouncedSearch, statusFilter]);

  return (
    <AppShell title="Fees & Demo Challans" subtitle="Simulated fee calculation & challan workflow — no live money movement">
      {/* Condensed KIU-styled demo notice */}
      <div className="bg-white border border-[#D5A441] rounded-lg px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#172B3A]">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-bold text-[#16324F] tracking-wide whitespace-nowrap">SIMULATED FINANCE DEMO</span>
          <span className="text-[#64748B]" aria-hidden="true">·</span>
          <span>Server-calculated in integer paisa; no live bank transfer. Ledger clears only after Finance Officer reconciliation.</span>
        </div>
      </div>

      {actionNotice && <SuccessBanner message={actionNotice} onDismiss={() => setActionNotice(null)} />}
      {actionError && <ErrorBanner message={actionError} onRetry={() => setActionError(null)} retryLabel="Dismiss" />}

      {isLoading ? (
        <LoadingRows rows={4} />
      ) : error ? (
        <ErrorBanner message="Unable to load fee account." onRetry={() => refetch()} />
      ) : data ? (
        <div className="space-y-6">
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1.5">
              <p className="text-sm font-semibold text-[#16324F]">Generate Server-Calculated Demo Challan</p>
              <label className="flex items-center gap-2 text-sm text-[#172B3A] cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeShuttle}
                  onChange={(e) => setIncludeShuttle(e.target.checked)}
                />
                <span>Include optional Campus Shuttle Pass (PKR 3,000)</span>
              </label>
              {openChallan && (
                <p className="text-xs text-[#92400E]">
                  Open challan active:{' '}
                  <span className="font-mono font-semibold whitespace-nowrap">{openChallan.referenceNumber}</span> (
                  {openChallan.paymentState} ·{' '}
                  <span className="font-mono tabular-nums whitespace-nowrap">{formatPkrFromPaisa(openChallan.netPayablePaisa)}</span>).
                  Creating another requires confirmation.
                </p>
              )}
            </div>
            <button
              type="button"
              disabled={!effectiveOnline || requestChallan.isPending}
              onClick={handleGenerateClick}
              className="px-4 py-2 text-sm font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md disabled:opacity-50 whitespace-nowrap"
            >
              {requestChallan.isPending
                ? 'Generating...'
                : openChallan
                  ? 'Generate Supplementary Challan'
                  : 'Generate Demo Challan'}
            </button>
          </div>

          <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
              <h2 className="text-base font-bold text-[#16324F]">My Fee Challans & Receipts</h2>
              <div className="flex flex-wrap items-center gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    type="search"
                    value={searchInput}
                    onChange={(e) => setSearchInput(e.target.value)}
                    aria-label="Search challan reference"
                    placeholder="Search reference..."
                    className="w-full pl-9 pr-3 py-1.5 text-sm border border-[#CBD5E1] rounded-md"
                  />
                </div>
                <div className="inline-flex border border-[#CBD5E1] rounded-md overflow-hidden" role="group" aria-label="Filter fee challans">
                  {(['All', 'Issued', 'Cleared', 'Exception'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      aria-pressed={statusFilter === st}
                      onClick={() => setStatusFilter(st)}
                      className={`px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                        statusFilter === st ? 'bg-[#16324F] text-white' : 'bg-white text-[#172B3A] hover:bg-[#F5F7FA]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {filteredChallans.length === 0 ? (
              <EmptyState
                title="No challans match filter"
                description="Reset filters or generate a server-calculated demo challan above."
                actionLabel={data.challans.length > 0 ? 'Clear Filters' : undefined}
                onAction={
                  data.challans.length > 0
                    ? () => {
                        setSearchInput('');
                        setStatusFilter('All');
                      }
                    : undefined
                }
              />
            ) : (
              <>
                <div className="md:hidden space-y-3">
                  {filteredChallans.map((ch) => {
                    const canReport = ch.paymentState === 'Issued' || ch.paymentState === 'Awaiting payment' || ch.paymentState === 'Exception';
                    const isReported = ch.paymentState === 'Payment reported';
                    return (
                      <div key={ch.id} className="border border-[#E2E8F0] rounded-lg p-4 space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-mono text-sm font-bold text-[#16324F] whitespace-nowrap">{ch.referenceNumber}</p>
                            <p className="text-xs font-mono text-[#475569] whitespace-nowrap">Due: {ch.dueDate}</p>
                          </div>
                          <StatusLabel
                            label={isReported ? 'Pending Verification' : ch.paymentState}
                            tone={ch.paymentState === 'Cleared' ? 'success' : ch.paymentState === 'Exception' ? 'error' : 'warning'}
                          />
                        </div>
                        <p className="font-mono tabular-nums font-bold text-[#16324F] whitespace-nowrap">
                          {formatPkrFromPaisa(ch.netPayablePaisa)}
                        </p>
                        {(ch.reconciliationRef || ch.reportedTransactionRef || ch.simulatedPaymentRef) && (
                          <p className="text-xs font-mono text-[#475569] whitespace-nowrap">
                            Ref: {ch.reconciliationRef || ch.reportedTransactionRef || ch.simulatedPaymentRef}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setSelectedVoucher(ch)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded whitespace-nowrap"
                          >
                            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>View / Print Voucher</span>
                          </button>
                          {canReport ? (
                            <button
                              type="button"
                              disabled={!effectiveOnline || reportSimulatedPayment.isPending}
                              onClick={() => {
                                setReportModalError(null);
                                setSelectedReportChallan(ch);
                              }}
                              className="px-3 py-1.5 text-xs font-medium text-white bg-[#256D85] hover:bg-[#16324F] rounded disabled:opacity-50 whitespace-nowrap"
                            >
                              Report Simulated Payment
                            </button>
                          ) : isReported ? (
                            <span className="text-xs font-medium text-[#92400E] whitespace-nowrap">
                              Awaiting Finance Verification
                            </span>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#F5F7FA] text-xs text-[#475569]">
                        <th className="py-3 px-4">Reference #</th>
                        <th className="py-3 px-4">Due Date</th>
                        <th className="py-3 px-4 text-right">Net Payable</th>
                        <th className="py-3 px-4">Payment State</th>
                        <th className="py-3 px-4">Receipt / Bank Ref</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {filteredChallans.map((ch) => {
                        const canReport = ch.paymentState === 'Issued' || ch.paymentState === 'Awaiting payment' || ch.paymentState === 'Exception';
                        const isReported = ch.paymentState === 'Payment reported';
                        const refText = ch.reconciliationRef || ch.reportedTransactionRef || ch.simulatedPaymentRef || '—';
                        return (
                          <tr key={ch.id} className="hover:bg-[#F5F7FA]">
                            <td className="py-3 px-4 font-mono font-semibold text-[#16324F] whitespace-nowrap">
                              {ch.referenceNumber}
                            </td>
                            <td className="py-3 px-4 font-mono text-xs tabular-nums whitespace-nowrap">
                              {ch.dueDate}
                            </td>
                            <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                              {formatPkrFromPaisa(ch.netPayablePaisa)}
                            </td>
                            <td className="py-3 px-4 whitespace-nowrap">
                              <StatusLabel
                                label={isReported ? 'Pending Verification' : ch.paymentState}
                                tone={
                                  ch.paymentState === 'Cleared'
                                    ? 'success'
                                    : ch.paymentState === 'Exception'
                                      ? 'error'
                                      : 'warning'
                                }
                              />
                            </td>
                            <td className="py-3 px-4 text-xs font-mono text-[#475569] whitespace-nowrap">
                              {refText}
                            </td>
                            <td className="py-3 px-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedVoucher(ch)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded hover:bg-slate-200 whitespace-nowrap"
                                >
                                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Voucher</span>
                                </button>
                                {canReport ? (
                                  <button
                                    type="button"
                                    disabled={!effectiveOnline || reportSimulatedPayment.isPending}
                                    onClick={() => {
                                      setReportModalError(null);
                                      setSelectedReportChallan(ch);
                                    }}
                                    className="px-3 py-1.5 text-xs font-medium text-white bg-[#256D85] hover:bg-[#16324F] rounded disabled:opacity-50 whitespace-nowrap"
                                  >
                                    Report Simulated Payment
                                  </button>
                                ) : isReported ? (
                                  <button
                                    type="button"
                                    disabled
                                    className="px-2.5 py-1.5 text-xs font-medium text-[#475569] bg-[#F5F7FA] border border-[#E2E8F0] rounded opacity-75 cursor-not-allowed whitespace-nowrap"
                                  >
                                    Reported
                                  </button>
                                ) : null}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(duplicateConfirm)}
        title="Open Fee Challan Already Exists"
        description={
          duplicateConfirm
            ? `You already have an open challan (${duplicateConfirm.existingRef} · ${duplicateConfirm.existingState} · ${formatPkrFromPaisa(duplicateConfirm.existingAmountPaisa)}) for the current term. Only generate a supplementary challan if you need an extra fee voucher.`
            : ''
        }
        confirmLabel="Generate Supplementary Challan"
        tone="warning"
        busy={requestChallan.isPending}
        onCancel={() => setDuplicateConfirm(null)}
        onConfirm={() => {
          if (!duplicateConfirm) return;
          requestChallan.mutate({
            includeOptionalShuttle: duplicateConfirm.includeOptionalShuttle,
            confirmDuplicate: true,
          });
        }}
      />

      <ReportSimulatedPaymentModal
        challan={selectedReportChallan}
        busy={reportSimulatedPayment.isPending}
        errorMessage={reportModalError}
        onClose={() => {
          setSelectedReportChallan(null);
          setReportModalError(null);
        }}
        onSubmit={(payload) => {
          if (!selectedReportChallan) return;
          reportSimulatedPayment.mutate({
            challanId: selectedReportChallan.id,
            ...payload,
          });
        }}
      />

      <ChallanVoucherModal
        challan={
          selectedVoucher
            ? (() => {
                const campus = resolveCampusInfo(session?.studentProfile?.campusId);
                const prog = resolveProgramInfo(session?.studentProfile?.programId);
                return {
                  ...selectedVoucher,
                  studentName: session?.user.displayName,
                  studentNumber: session?.studentProfile?.studentNumber,
                  programTitle: prog?.title,
                  programCode: prog?.code,
                  departmentName: resolveDepartmentName(session?.studentProfile?.departmentId),
                  campusName: campus.name,
                  campusLocation: campus.location,
                  semesterNumber: session?.studentProfile?.semesterNumber,
                };
              })()
            : null
        }
        onClose={() => setSelectedVoucher(null)}
      />
    </AppShell>
  );
};

export const StudentSupportPage: React.FC = () => {
  const { session, effectiveOnline } = useAuth();
  const queryClient = useQueryClient();
  const [category, setCategory] = useState<SupportTicket['category']>('Connectivity / Sync');
  const [priority, setPriority] = useState<SupportTicket['priority']>('Medium');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [ticketNotice, setTicketNotice] = useState<string | null>(null);
  const [ticketError, setTicketError] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['my-tickets', session?.user.id],
    queryFn: () => apiRequest<{ tickets: Array<SupportTicket & { requesterName: string }> }>('/tickets'),
  });

  const createTicket = useMutation({
    mutationFn: () =>
      apiRequest<{ ticket: SupportTicket }>('/tickets', {
        method: 'POST',
        body: { category, priority, subject, description },
      }),
    onSuccess: (res) => {
      setSubject('');
      setDescription('');
      setTicketError(null);
      setTicketNotice(`Support ticket ${res.ticket.ticketNumber} submitted to ${res.ticket.queue}.`);
      queryClient.invalidateQueries({ queryKey: ['my-tickets'] });
      queryClient.invalidateQueries({ queryKey: ['admin-tickets'] });
    },
    onError: (err) => {
      setTicketNotice(null);
      setTicketError(err instanceof Error ? err.message : 'Unable to create ticket.');
    },
  });

  const updateStatus = useMutation({
    mutationFn: (input: { id: string; status: 'Closed' | 'Reopened' }) =>
      apiRequest<{ ticket: SupportTicket }>(`/tickets/${input.id}/status`, {
        method: 'PATCH',
        body: { status: input.status, comment: `Student marked ticket ${input.status}.` },
      }),
    onSuccess: (res) => {
      setTicketError(null);
      setTicketNotice(`Ticket ${res.ticket.ticketNumber} updated to "${res.ticket.status}".`);
      queryClient.invalidateQueries({ queryKey: ['my-tickets'] });
      queryClient.invalidateQueries({ queryKey: ['admin-tickets'] });
    },
    onError: (err) => {
      setTicketNotice(null);
      setTicketError(err instanceof Error ? err.message : 'Unable to update ticket.');
    },
  });

  return (
    <AppShell title="Student Support Desk" subtitle="Track LMS, enrollment, connectivity, and account tickets with SLA targets">
      {ticketNotice && <SuccessBanner message={ticketNotice} onDismiss={() => setTicketNotice(null)} />}
      {ticketError && <ErrorBanner message={ticketError} onRetry={() => setTicketError(null)} retryLabel="Dismiss" />}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
          <h2 className="text-lg font-bold text-[#16324F]">Create Support Ticket</h2>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="tkt-cat" className="block text-xs font-medium text-[#475569] mb-1">Category</label>
              <select
                id="tkt-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as SupportTicket['category'])}
                className="w-full px-2.5 py-2 text-sm border border-[#CBD5E1] rounded-md"
              >
                <option value="Connectivity / Sync">Connectivity / Sync</option>
                <option value="LMS Access">LMS Access</option>
                <option value="Enrollment">Enrollment</option>
                <option value="Fee Challan">Fee Challan</option>
                <option value="Exam / Admit Card">Exam / Admit Card</option>
              </select>
            </div>
            <div>
              <label htmlFor="tkt-pri" className="block text-xs font-medium text-[#475569] mb-1">Priority</label>
              <select
                id="tkt-pri"
                value={priority}
                onChange={(e) => setPriority(e.target.value as SupportTicket['priority'])}
                className="w-full px-2.5 py-2 text-sm border border-[#CBD5E1] rounded-md"
              >
                <option value="Low">Low (48h SLA)</option>
                <option value="Medium">Medium (24h SLA)</option>
                <option value="High">High (12h SLA)</option>
                <option value="Urgent">Urgent (4h SLA)</option>
              </select>
            </div>
          </div>
          <div>
            <label htmlFor="tkt-sub" className="block text-xs font-medium text-[#475569] mb-1">Subject</label>
            <input
              id="tkt-sub"
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="Brief summary of the issue (min 4 chars)"
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
            />
          </div>
          <div>
            <label htmlFor="tkt-desc" className="block text-xs font-medium text-[#475569] mb-1">Details</label>
            <textarea
              id="tkt-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Include course code, receipt ID, or steps to reproduce (min 8 chars)..."
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
            />
          </div>
          <button
            type="button"
            disabled={!effectiveOnline || subject.trim().length < 4 || description.trim().length < 8 || createTicket.isPending}
            onClick={() => createTicket.mutate()}
            className="w-full py-2 text-sm font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md disabled:opacity-50"
          >
            {createTicket.isPending ? 'Submitting...' : 'Submit Ticket'}
          </button>
        </div>

        <div className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
          <h2 className="text-lg font-bold text-[#16324F]">My Support Tickets</h2>
          {isLoading ? (
            <LoadingRows rows={3} />
          ) : error ? (
            <ErrorBanner message="Unable to load support tickets." onRetry={() => refetch()} />
          ) : !data || data.tickets.length === 0 ? (
            <EmptyState title="No tickets submitted" description="Create a ticket if you experience LMS access or sync issues." />
          ) : (
            <div className="divide-y divide-[#E2E8F0]">
              {data.tickets.map((t) => (
                <div key={t.id} className="py-4 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-mono text-[#475569]">
                      <span className="whitespace-nowrap">{t.ticketNumber}</span> · {t.category} · {t.priority}
                    </span>
                    <StatusLabel
                      label={t.status}
                      tone={t.status === 'Resolved' || t.status === 'Closed' ? 'success' : 'info'}
                    />
                  </div>
                  <p className="font-semibold text-[#16324F]">{t.subject}</p>
                  <p className="text-sm text-[#172B3A]">{t.description}</p>
                  {t.comments.map((c) => (
                    <div key={c.id} className="bg-[#F5F7FA] border border-[#E2E8F0] rounded p-2.5 text-xs">
                      <span className="font-semibold text-[#16324F]">{c.authorLabel}: </span>
                      <span>{c.body}</span>
                    </div>
                  ))}
                  {t.status === 'Resolved' && (
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="button"
                        disabled={updateStatus.isPending}
                        onClick={() => updateStatus.mutate({ id: t.id, status: 'Closed' })}
                        className="text-xs font-medium text-[#14724E] hover:underline whitespace-nowrap"
                      >
                        Confirm Resolution & Close
                      </button>
                      <button
                        type="button"
                        disabled={updateStatus.isPending}
                        onClick={() => updateStatus.mutate({ id: t.id, status: 'Reopened' })}
                        className="text-xs font-medium text-[#C0392B] hover:underline whitespace-nowrap"
                      >
                        Reopen Ticket
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
};
