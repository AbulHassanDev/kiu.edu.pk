import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import {
  Archive,
  CheckCircle2,
  ClipboardCheck,
  CloudOff,
  Copy,
  FilePlus,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { calculateLetterGrade } from '../../shared/calculations';
import type {
  Assignment,
  AttendanceCorrectionRequest,
  AttendanceRecord,
  AttendanceSession,
  AttendanceStatus,
  Course,
  CourseMaterial,
  CourseOffering,
  DiscussionPost,
  GradeSheet,
  Quiz,
  QuizAttempt,
  QuizQuestion,
  QuizQuestionType,
  Rubric,
  Submission,
} from '../../shared/types';
import { apiRequest } from '../apiClient';
import { useAuth } from '../AuthContext';
import { AppShell } from '../components/AppShell';
import {
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  KpiCard,
  LoadingRows,
  StatusLabel,
  SuccessBanner,
  SyncStatusBadge,
} from '../components/UiPrimitives';
import {
  type OfflineAttendanceSession,
  listQueuedAttendanceSessions,
  removeOfflineAttendanceSession,
  saveOfflineAttendanceSession,
  syncQueuedAttendanceSession,
} from '../offlineSync';

interface FacultyOverviewResponse {
  assignedOfferings: Array<{
    offering: CourseOffering;
    course: Course;
    enrolledCount: number;
    pendingGrading: number;
    gradeSheetState: string;
  }>;
  ungradedQueue: Array<{
    submission: Submission;
    studentName: string;
    studentNumber: string;
    assignmentTitle: string;
  }>;
}

interface FacultyWorkspaceResponse {
  offering: CourseOffering;
  course: Course;
  materials: CourseMaterial[];
  discussions: DiscussionPost[];
  assignments: Assignment[];
  rubrics: Rubric[];
  submissions: Submission[];
  quizzes: Quiz[];
  quizAttempts: QuizAttempt[];
  attendanceSessions: AttendanceSession[];
  attendanceRecords: AttendanceRecord[];
  correctionRequests: AttendanceCorrectionRequest[];
  roster: Array<{ studentId: string; displayName: string; studentNumber: string }>;
  gradeSheet: GradeSheet | null;
}

const FACULTY_OFFERING_STORAGE_KEY = 'kiu_faculty_selected_offering_v1';

function useSelectedOffering() {
  const { session } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlOffering = searchParams.get('offeringId');

  const getInitialOffering = () => {
    if (urlOffering) return urlOffering;
    try {
      return sessionStorage.getItem(FACULTY_OFFERING_STORAGE_KEY) || 'OFF-CS301-FA26';
    } catch {
      return 'OFF-CS301-FA26';
    }
  };

  const [selectedOfferingId, setSelectedOfferingState] = useState<string>(getInitialOffering);

  useEffect(() => {
    if (urlOffering && urlOffering !== selectedOfferingId) {
      setSelectedOfferingState(urlOffering);
      try {
        sessionStorage.setItem(FACULTY_OFFERING_STORAGE_KEY, urlOffering);
      } catch {
        // Ignore
      }
    }
  }, [urlOffering, selectedOfferingId]);

  const setSelectedOfferingId = (id: string) => {
    setSelectedOfferingState(id);
    try {
      sessionStorage.setItem(FACULTY_OFFERING_STORAGE_KEY, id);
    } catch {
      // Ignore
    }
    setSearchParams({ offeringId: id }, { replace: true });
  };

  const overviewQuery = useQuery({
    queryKey: ['faculty-overview', session?.user.id],
    queryFn: () => apiRequest<FacultyOverviewResponse>('/faculty/overview'),
  });

  const effectiveId =
    overviewQuery.data?.assignedOfferings.some((o) => o.offering.id === selectedOfferingId)
      ? selectedOfferingId
      : overviewQuery.data?.assignedOfferings[0]?.offering.id || 'OFF-CS301-FA26';

  useEffect(() => {
    if (effectiveId) {
      try {
        sessionStorage.setItem(FACULTY_OFFERING_STORAGE_KEY, effectiveId);
      } catch {
        // Ignore
      }
    }
  }, [effectiveId]);

  const workspaceQuery = useQuery({
    queryKey: ['faculty-workspace', effectiveId],
    queryFn: () => apiRequest<FacultyWorkspaceResponse>(`/offerings/${effectiveId}/workspace`),
    enabled: Boolean(effectiveId),
  });

  return { overviewQuery, workspaceQuery, effectiveId, setSelectedOfferingId };
}

interface FacultyCourseHeaderBarProps {
  selectId: string;
  effectiveId: string;
  setSelectedOfferingId: (id: string) => void;
  offerings?: FacultyOverviewResponse['assignedOfferings'];
  rightBadge?: React.ReactNode;
  onCourseChange?: () => void;
}

const FACULTY_SUBNAV = [
  { to: '/faculty/builder', label: 'Course Builder' },
  { to: '/faculty/attendance', label: 'Attendance' },
  { to: '/faculty/grading', label: 'Assignments & Grading' },
  { to: '/faculty/quizzes', label: 'Quizzes' },
  { to: '/faculty/gradebook', label: 'Gradebook' },
];

const FacultyCourseHeaderBar: React.FC<FacultyCourseHeaderBarProps> = ({
  selectId,
  effectiveId,
  setSelectedOfferingId,
  offerings,
  rightBadge,
  onCourseChange,
}) => {
  const location = useLocation();
  return (
    <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 min-w-0 w-full sm:w-auto">
          <label htmlFor={selectId} className="text-sm font-semibold text-[#16324F] whitespace-nowrap">
            Course Section:
          </label>
          <select
            id={selectId}
            value={effectiveId}
            onChange={(e) => {
              setSelectedOfferingId(e.target.value);
              onCourseChange?.();
            }}
            className="w-full sm:w-auto max-w-full min-w-0 px-3 py-2 text-sm border border-[#CBD5E1] rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-[#256D85]"
          >
            {offerings?.map((o) => (
              <option key={o.offering.id} value={o.offering.id}>
                {o.course.courseCode} — {o.course.title}
              </option>
            ))}
          </select>
        </div>
        {rightBadge && <div className="shrink-0">{rightBadge}</div>}
      </div>

      <nav aria-label="Course teaching tools" className="flex items-center gap-1.5 overflow-x-auto border-t border-[#E2E8F0] pt-3">
        {FACULTY_SUBNAV.map((tab) => {
          const active = location.pathname.startsWith(tab.to);
          return (
            <Link
              key={tab.to}
              to={`${tab.to}?offeringId=${encodeURIComponent(effectiveId)}`}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors duration-150 whitespace-nowrap shrink-0 ${
                active
                  ? 'bg-[#16324F] text-white'
                  : 'text-[#475569] bg-[#F5F7FA] hover:text-[#16324F] hover:bg-slate-200/70 border border-[#E2E8F0]'
              }`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
};

export const FacultyOverviewPage: React.FC = () => {
  const { overviewQuery } = useSelectedOffering();
  const { data, isLoading, error, refetch } = overviewQuery;

  const totalStudents = data?.assignedOfferings.reduce((s, o) => s + o.enrolledCount, 0) ?? 0;
  const totalPending = data?.assignedOfferings.reduce((s, o) => s + o.pendingGrading, 0) ?? 0;

  return (
    <AppShell title="Faculty Workspace" subtitle="Assigned courses, pending grading queue, attendance, and gradebook submissions">
      {isLoading ? (
        <LoadingRows rows={4} />
      ) : error ? (
        <ErrorBanner message="Unable to load faculty overview." onRetry={() => refetch()} />
      ) : data ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <KpiCard label="Assigned Course Offerings" value={data.assignedOfferings.length} detail="Fall 2026 & Spring Archive" />
            <KpiCard label="Enrolled Students" value={totalStudents} detail="Across assigned sections" />
            <KpiCard label="Submissions Awaiting Grading" value={totalPending} detail="Use Assignments & Grading tab" />
          </div>

          <section className="bg-white border border-[#E2E8F0] rounded-lg">
            <div className="px-5 py-4 border-b border-[#E2E8F0]">
              <h2 className="text-base font-bold text-[#16324F]">Assigned Courses</h2>
            </div>
            {data.assignedOfferings.length === 0 ? (
              <div className="p-4">
                <EmptyState title="No assigned offerings" description="Assigned courses for the current semester will appear here." />
              </div>
            ) : (
              <>
                <div className="md:hidden divide-y divide-[#E2E8F0]">
                  {data.assignedOfferings.map((item) => (
                    <div key={item.offering.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-semibold text-[#16324F] text-sm">
                          {item.course.courseCode} · {item.course.title}
                        </p>
                        <StatusLabel
                          label={item.gradeSheetState}
                          tone={item.gradeSheetState === 'Published' ? 'success' : item.gradeSheetState === 'Draft' ? 'warning' : 'info'}
                        />
                      </div>
                      <p className="text-xs text-[#475569]">{item.offering.scheduleSlot}</p>
                      <p className="text-xs font-mono tabular-nums text-[#172B3A]">
                        Enrolled: {item.enrolledCount} · Ungraded: {item.pendingGrading}
                      </p>
                      <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                        <Link to={`/faculty/builder?offeringId=${item.offering.id}`} className="px-2.5 py-1 bg-[#F5F7FA] border border-[#CBD5E1] rounded text-[#16324F] font-medium whitespace-nowrap">Builder</Link>
                        <Link to={`/faculty/attendance?offeringId=${item.offering.id}`} className="px-2.5 py-1 bg-[#F5F7FA] border border-[#CBD5E1] rounded text-[#16324F] font-medium whitespace-nowrap">Attendance</Link>
                        <Link to={`/faculty/quizzes?offeringId=${item.offering.id}`} className="px-2.5 py-1 bg-[#F5F7FA] border border-[#CBD5E1] rounded text-[#16324F] font-medium whitespace-nowrap">Quizzes</Link>
                        <Link to={`/faculty/grading?offeringId=${item.offering.id}`} className="px-2.5 py-1 bg-[#F5F7FA] border border-[#CBD5E1] rounded text-[#16324F] font-medium whitespace-nowrap">Grading</Link>
                      </div>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#F5F7FA] text-xs text-[#475569]">
                        <th className="py-3 px-4">Course</th>
                        <th className="py-3 px-4">Term / Schedule</th>
                        <th className="py-3 px-4 text-right">Enrolled</th>
                        <th className="py-3 px-4 text-right">Ungraded</th>
                        <th className="py-3 px-4">Gradebook State</th>
                        <th className="py-3 px-4 text-right">Quick Launch</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {data.assignedOfferings.map((item) => (
                        <tr key={item.offering.id} className="hover:bg-[#F5F7FA]/60">
                          <td className="py-3 px-4 font-semibold text-[#16324F]">
                            {item.course.courseCode} · {item.course.title}
                          </td>
                          <td className="py-3 px-4 text-[#475569]">{item.offering.scheduleSlot}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">{item.enrolledCount}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums">{item.pendingGrading}</td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <StatusLabel
                              label={item.gradeSheetState}
                              tone={item.gradeSheetState === 'Published' ? 'success' : item.gradeSheetState === 'Draft' ? 'warning' : 'info'}
                            />
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2 text-xs font-medium text-[#1D5B70]">
                              <Link to={`/faculty/builder?offeringId=${item.offering.id}`} className="hover:underline">Builder</Link>
                              <span aria-hidden="true">·</span>
                              <Link to={`/faculty/attendance?offeringId=${item.offering.id}`} className="hover:underline">Attendance</Link>
                              <span aria-hidden="true">·</span>
                              <Link to={`/faculty/quizzes?offeringId=${item.offering.id}`} className="hover:underline">Quizzes</Link>
                              <span aria-hidden="true">·</span>
                              <Link to={`/faculty/grading?offeringId=${item.offering.id}`} className="hover:underline">Grading</Link>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </section>

          <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-3">
            <h2 className="text-base font-bold text-[#16324F]">Recent Ungraded Student Submissions</h2>
            {data.ungradedQueue.length === 0 ? (
              <EmptyState title="Grading queue clear" description="All student submissions have been graded." />
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {data.ungradedQueue.map((q) => (
                  <div key={q.submission.id} className="py-3 flex flex-wrap items-center justify-between gap-2 text-sm">
                    <div>
                      <p className="font-semibold text-[#16324F]">
                        {q.studentName} <span className="font-mono text-xs text-[#475569] whitespace-nowrap">({q.studentNumber})</span>
                      </p>
                      <p className="text-xs text-[#475569]">
                        {q.assignmentTitle} · File: <span className="font-mono whitespace-nowrap">{q.submission.fileName}</span> · Receipt:{' '}
                        <span className="font-mono whitespace-nowrap">{q.submission.receiptId}</span>
                      </p>
                    </div>
                    <StatusLabel label={q.submission.status} tone="warning" />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}
    </AppShell>
  );
};

export const FacultyCourseBuilderPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { overviewQuery, workspaceQuery, effectiveId, setSelectedOfferingId } = useSelectedOffering();
  const [weekNumber, setWeekNumber] = useState(4);
  const [modTitle, setModTitle] = useState('');
  const [modSummary, setModSummary] = useState('');
  const [matTitle, setMatTitle] = useState('');
  const [matType, setMatType] = useState<'PDF' | 'Slides' | 'Reading'>('PDF');
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const invalidateCourse = () => {
    queryClient.invalidateQueries({ queryKey: ['faculty-workspace', effectiveId] });
    queryClient.invalidateQueries({ queryKey: ['course-workspace', effectiveId] });
    queryClient.invalidateQueries({ queryKey: ['student-summary'] });
  };

  const addModule = useMutation({
    mutationFn: () =>
      apiRequest(`/offerings/${effectiveId}/modules`, {
        method: 'POST',
        body: { weekNumber, title: modTitle, summary: modSummary, closMapped: ['CLO-1'] },
      }),
    onSuccess: () => {
      setErrMsg(null);
      setNotice(`Added Week ${weekNumber} module "${modTitle.trim()}".`);
      setModTitle('');
      setModSummary('');
      invalidateCourse();
    },
    onError: (err) => {
      setNotice(null);
      setErrMsg(err instanceof Error ? err.message : 'Unable to add weekly module.');
    },
  });

  const addMaterial = useMutation({
    mutationFn: () =>
      apiRequest(`/offerings/${effectiveId}/materials`, {
        method: 'POST',
        body: { weekNumber, title: matTitle, type: matType, fileSizeKb: 260 },
      }),
    onSuccess: () => {
      setErrMsg(null);
      setNotice(`Published low-bandwidth material "${matTitle.trim()}".`);
      setMatTitle('');
      invalidateCourse();
    },
    onError: (err) => {
      setNotice(null);
      setErrMsg(err instanceof Error ? err.message : 'Unable to publish material.');
    },
  });

  const [annIsOfficial, setAnnIsOfficial] = useState(true);

  const postAnnouncement = useMutation({
    mutationFn: () =>
      apiRequest(`/offerings/${effectiveId}/discussions`, {
        method: 'POST',
        body: { title: annTitle, body: annBody, isAnnouncement: annIsOfficial },
      }),
    onSuccess: () => {
      setErrMsg(null);
      setNotice(
        annIsOfficial
          ? `Announcement "${annTitle.trim()}" broadcast to enrolled students.`
          : `Posted reply "${annTitle.trim()}" to course discussion thread.`
      );
      setAnnTitle('');
      setAnnBody('');
      invalidateCourse();
    },
    onError: (err) => {
      setNotice(null);
      setErrMsg(err instanceof Error ? err.message : 'Unable to post discussion message.');
    },
  });

  const ws = workspaceQuery.data;

  return (
    <AppShell title="Course Builder & Materials" subtitle="Manage weekly modules, low-bandwidth materials, and student announcements">
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}
      {errMsg && <ErrorBanner message={errMsg} onRetry={() => setErrMsg(null)} retryLabel="Dismiss" />}

      <FacultyCourseHeaderBar
        selectId="builder-course"
        effectiveId={effectiveId}
        setSelectedOfferingId={setSelectedOfferingId}
        offerings={overviewQuery.data?.assignedOfferings}
        rightBadge={ws ? <StatusLabel label={`State: ${ws.offering.publishedState}`} tone="success" /> : undefined}
      />

      {workspaceQuery.isLoading ? (
        <LoadingRows rows={4} />
      ) : workspaceQuery.error ? (
        <ErrorBanner message="Unable to load course builder." onRetry={() => workspaceQuery.refetch()} />
      ) : ws ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
            <h2 className="text-base font-bold text-[#16324F]">Add Weekly Module</h2>
            <div className="grid grid-cols-4 gap-3">
              <div>
                <label htmlFor="mod-wk" className="block text-xs text-[#475569] mb-1">Week</label>
                <input
                  id="mod-wk"
                  type="number"
                  min={1}
                  max={18}
                  value={weekNumber}
                  onChange={(e) => setWeekNumber(Number(e.target.value) || 1)}
                  className="w-full px-2.5 py-2 text-sm border border-[#CBD5E1] rounded-md font-mono"
                />
              </div>
              <div className="col-span-3">
                <label htmlFor="mod-title" className="block text-xs text-[#475569] mb-1">Module Title</label>
                <input
                  id="mod-title"
                  type="text"
                  value={modTitle}
                  onChange={(e) => setModTitle(e.target.value)}
                  placeholder="e.g., Distributed Snapshots & Checkpointing"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
                />
              </div>
            </div>
            <textarea
              rows={2}
              value={modSummary}
              onChange={(e) => setModSummary(e.target.value)}
              aria-label="Weekly module learning summary"
              placeholder="Learning summary and CLO mapping notes..."
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
            />
            <button
              type="button"
              disabled={!modTitle.trim() || !modSummary.trim() || addModule.isPending}
              onClick={() => addModule.mutate()}
              className="px-4 py-2 text-sm font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md disabled:opacity-50"
            >
              {addModule.isPending ? 'Adding...' : 'Add Module to Course'}
            </button>

            <div className="pt-4 border-t border-[#E2E8F0] space-y-2">
              <h3 className="text-sm font-semibold text-[#16324F]">Existing Weekly Plan ({ws.offering.weeklyModules.length})</h3>
              {ws.offering.weeklyModules.map((m) => (
                <div key={`${m.weekNumber}-${m.title}`} className="text-xs py-1.5 border-b border-[#E2E8F0] last:border-0">
                  <span className="font-mono font-semibold text-[#1D5B70]">Wk {m.weekNumber}:</span> {m.title}
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-6">
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-3">
              <h2 className="text-base font-bold text-[#16324F]">Upload Compressed Learning Material</h2>
              <div className="grid grid-cols-3 gap-3">
                <input
                  type="text"
                  value={matTitle}
                  onChange={(e) => setMatTitle(e.target.value)}
                  aria-label="Learning material title"
                  placeholder="Material title"
                  className="col-span-2 px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
                />
                <select
                  value={matType}
                  aria-label="Learning material type"
                  onChange={(e) => setMatType(e.target.value as 'PDF' | 'Slides' | 'Reading')}
                  className="px-2.5 py-2 text-sm border border-[#CBD5E1] rounded-md"
                >
                  <option value="PDF">PDF</option>
                  <option value="Slides">Slides</option>
                  <option value="Reading">Reading</option>
                </select>
              </div>
              <button
                type="button"
                disabled={!matTitle.trim() || addMaterial.isPending}
                onClick={() => addMaterial.mutate()}
                className="px-4 py-2 text-sm font-medium text-white bg-[#256D85] hover:bg-[#16324F] rounded-md disabled:opacity-50"
              >
                {addMaterial.isPending ? 'Publishing...' : 'Publish Material (260 KB)'}
              </button>
            </div>

            <div className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#16324F]">Announcements & Student Q&A</h2>
                <label className="inline-flex items-center gap-2 text-xs text-[#172B3A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={annIsOfficial}
                    onChange={(e) => setAnnIsOfficial(e.target.checked)}
                  />
                  <span>Notify all students (Announcement)</span>
                </label>
              </div>
              <input
                type="text"
                value={annTitle}
                onChange={(e) => setAnnTitle(e.target.value)}
                aria-label="Announcement or reply subject"
                placeholder={annIsOfficial ? 'Announcement subject' : 'Reply or topic title'}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
              />
              <textarea
                rows={2}
                value={annBody}
                onChange={(e) => setAnnBody(e.target.value)}
                aria-label="Announcement or reply body"
                placeholder={annIsOfficial ? 'Notifies all enrolled students in-app...' : 'Reply to student questions in the course forum...'}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
              />
              <button
                type="button"
                disabled={!annTitle.trim() || !annBody.trim() || postAnnouncement.isPending}
                onClick={() => postAnnouncement.mutate()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md disabled:opacity-50"
              >
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>
                  {postAnnouncement.isPending
                    ? 'Posting...'
                    : annIsOfficial
                      ? 'Send Announcement'
                      : 'Post Q&A Reply'}
                </span>
              </button>

              <div className="pt-4 border-t border-[#E2E8F0] space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-[#16324F]">
                  <MessageSquare className="w-4 h-4 text-[#1D5B70]" aria-hidden="true" />
                  <span>Recent Discussion Threads ({ws.discussions?.length || 0})</span>
                </div>
                {(!ws.discussions || ws.discussions.length === 0) ? (
                  <p className="text-xs text-[#475569]">No announcements or student questions yet.</p>
                ) : (
                  <div className="divide-y divide-[#E2E8F0] max-h-64 overflow-y-auto">
                    {ws.discussions.map((d) => (
                      <div key={d.id} className="py-2.5 text-xs space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#16324F]">
                            {d.authorDisplayName}{' '}
                            <span className="font-normal text-[#475569]">
                              ({d.isAnnouncement ? 'Announcement' : d.authorRoleLabel})
                            </span>
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[#475569]">
                              {new Date(d.createdAt).toLocaleDateString()}
                            </span>
                            {!d.isAnnouncement && (
                              <button
                                type="button"
                                onClick={() => {
                                  setAnnIsOfficial(false);
                                  setAnnTitle(d.title.startsWith('Re:') ? d.title : `Re: ${d.title}`);
                                }}
                                className="font-semibold text-[#1D5B70] hover:underline"
                              >
                                Reply
                              </button>
                            )}
                          </div>
                        </div>
                        <p className="font-semibold text-[#172B3A]">{d.title}</p>
                        <p className="text-[#475569]">{d.body}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </AppShell>
  );
};

export const FacultyAttendancePage: React.FC = () => {
  const { session, effectiveOnline } = useAuth();
  const queryClient = useQueryClient();
  const { overviewQuery, workspaceQuery, effectiveId, setSelectedOfferingId } = useSelectedOffering();
  const [topic, setTopic] = useState('');
  const [sessionDate, setSessionDate] = useState('2026-12-16');
  const [rosterMarks, setRosterMarks] = useState<Record<string, AttendanceStatus>>({});
  const [corrRecordId, setCorrRecordId] = useState('');
  const [corrStatus, setCorrStatus] = useState<AttendanceStatus>('Excused');
  const [corrReason, setCorrReason] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [queuedSessions, setQueuedSessions] = useState<OfflineAttendanceSession[]>([]);
  const [syncingQueue, setSyncingQueue] = useState(false);

  const ws = workspaceQuery.data;
  const facultyUserId = session?.user.id || '';

  useEffect(() => {
    if (facultyUserId) {
      setQueuedSessions(listQueuedAttendanceSessions(facultyUserId));
    }
  }, [facultyUserId]);

  const invalidateAttendanceDeps = () => {
    queryClient.invalidateQueries({ queryKey: ['faculty-workspace', effectiveId] });
    queryClient.invalidateQueries({ queryKey: ['course-workspace', effectiveId] });
    queryClient.invalidateQueries({ queryKey: ['student-summary'] });
    queryClient.invalidateQueries({ queryKey: ['leadership-overview'] });
    queryClient.invalidateQueries({ queryKey: ['examinations-overview'] });
    queryClient.invalidateQueries({ queryKey: ['vc-executive'] });
  };

  const handleRecordOrQueueSession = async () => {
    if (!ws || !topic.trim() || ws.roster.length === 0) return;
    setNotice(null);
    setErrMsg(null);
    const localId = `local-att-${Date.now()}`;
    const item: OfflineAttendanceSession = {
      localId,
      facultyUserId,
      offeringId: effectiveId,
      courseCode: ws.course.courseCode,
      topic: topic.trim(),
      sessionAt: `${sessionDate}T09:00:00.000Z`,
      entries: ws.roster.map((r) => ({
        studentId: r.studentId,
        status: rosterMarks[r.studentId] || 'Present',
      })),
      syncState: effectiveOnline ? 'Syncing' : 'Pending sync',
      idempotencyKey: `att-idem-${facultyUserId}-${effectiveId}-${Date.now()}`,
      updatedAt: new Date().toISOString(),
    };
    saveOfflineAttendanceSession(item);
    setQueuedSessions(listQueuedAttendanceSessions(facultyUserId));
    setTopic('');

    if (!effectiveOnline) {
      setNotice('Attendance session queued offline (Pending sync). It will lock on KIU servers once synced online.');
      return;
    }

    const synced = await syncQueuedAttendanceSession(item);
    setQueuedSessions(listQueuedAttendanceSessions(facultyUserId));
    if (synced.syncState === 'Submitted') {
      setNotice(`Attendance session submitted and locked (${synced.serverSessionId}).`);
      invalidateAttendanceDeps();
    } else {
      setErrMsg(synced.errorMessage || 'Failed to submit attendance session.');
    }
  };

  const handleRetrySyncSession = async (item: OfflineAttendanceSession) => {
    if (!effectiveOnline) return;
    setSyncingQueue(true);
    const synced = await syncQueuedAttendanceSession(item);
    setQueuedSessions(listQueuedAttendanceSessions(facultyUserId));
    setSyncingQueue(false);
    if (synced.syncState === 'Submitted') {
      setErrMsg(null);
      setNotice(`Queued attendance session "${synced.topic}" confirmed by KIU servers.`);
      invalidateAttendanceDeps();
    } else {
      setErrMsg(synced.errorMessage || 'Retry sync failed.');
    }
  };

  const handleDiscardQueued = (localId: string) => {
    removeOfflineAttendanceSession(facultyUserId, localId);
    setQueuedSessions(listQueuedAttendanceSessions(facultyUserId));
  };

  const requestCorrection = useMutation({
    mutationFn: () =>
      apiRequest(`/attendance/${corrRecordId}/correction-requests`, {
        method: 'POST',
        body: { requestedStatus: corrStatus, reason: corrReason },
      }),
    onSuccess: () => {
      setErrMsg(null);
      setNotice('Attendance correction request submitted to HOD for approval. Original entry preserved.');
      setCorrReason('');
      setCorrRecordId('');
      invalidateAttendanceDeps();
    },
    onError: (err) => {
      setNotice(null);
      setErrMsg(err instanceof Error ? err.message : 'Unable to submit correction request.');
    },
  });

  const activeQueued = queuedSessions.filter((s) => s.syncState !== 'Submitted');

  return (
    <AppShell title="Attendance Recording & Controlled Corrections" subtitle="Submitted sessions lock original records; corrections require HOD review">
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}
      {errMsg && <ErrorBanner message={errMsg} onRetry={() => setErrMsg(null)} retryLabel="Dismiss" />}

      {activeQueued.length > 0 && (
        <div className="bg-white border border-[#D5A441] rounded-lg p-4 space-y-3">
          <p className="text-sm font-semibold text-[#16324F]">
            Offline Attendance Queue ({activeQueued.length} awaiting server confirmation)
          </p>
          <div className="divide-y divide-[#E2E8F0]">
            {activeQueued.map((item) => (
              <div key={item.localId} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-semibold text-[#16324F]">
                    {item.courseCode || item.offeringId} · {item.topic}
                  </p>
                  <p className="text-[#475569]">{item.entries.length} student entries · {item.sessionAt.slice(0, 10)}</p>
                  {item.errorMessage && <p className="text-[#C0392B] mt-0.5">{item.errorMessage}</p>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <SyncStatusBadge state={item.syncState} />
                  {effectiveOnline && (
                    <button
                      type="button"
                      disabled={syncingQueue}
                      onClick={() => handleRetrySyncSession(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-[#16324F] rounded hover:bg-[#256D85] disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${syncingQueue ? 'animate-spin' : ''}`} aria-hidden="true" />
                      <span>Sync / Retry</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDiscardQueued(item.localId)}
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[#C0392B] border border-[#CBD5E1] rounded"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Discard</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <FacultyCourseHeaderBar
        selectId="att-course"
        effectiveId={effectiveId}
        setSelectedOfferingId={setSelectedOfferingId}
        offerings={overviewQuery.data?.assignedOfferings}
        rightBadge={
          ws ? (
            <span className="text-xs font-mono tabular-nums text-[#475569] whitespace-nowrap">
              {ws.roster.length} enrolled · {ws.attendanceSessions.length} session(s)
            </span>
          ) : undefined
        }
      />

      {workspaceQuery.isLoading ? (
        <LoadingRows rows={4} />
      ) : ws ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-bold text-[#16324F]">Record New Session</h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const next: Record<string, AttendanceStatus> = {};
                    for (const stu of ws.roster) next[stu.studentId] = 'Present';
                    setRosterMarks(next);
                  }}
                  className="px-2.5 py-1 text-xs font-medium text-[#14724E] bg-[#F5F7FA] border border-[#CBD5E1] hover:bg-emerald-50 rounded transition-colors duration-150 whitespace-nowrap"
                >
                  Mark All Present
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const next: Record<string, AttendanceStatus> = {};
                    for (const stu of ws.roster) next[stu.studentId] = 'Absent';
                    setRosterMarks(next);
                  }}
                  className="px-2.5 py-1 text-xs font-medium text-[#475569] bg-[#F5F7FA] border border-[#CBD5E1] hover:bg-slate-200 rounded transition-colors duration-150 whitespace-nowrap"
                >
                  Mark All Absent
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="date"
                aria-label="Session date"
                value={sessionDate}
                onChange={(e) => setSessionDate(e.target.value)}
                className="px-3 py-2 text-sm border border-[#CBD5E1] rounded-md font-mono"
              />
              <input
                type="text"
                aria-label="Lecture topic"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Lecture topic (min 2 chars)"
                className="px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
              />
            </div>

            {(() => {
              const counts = ws.roster.reduce(
                (acc, stu) => {
                  const st = rosterMarks[stu.studentId] || 'Present';
                  acc[st] = (acc[st] || 0) + 1;
                  return acc;
                },
                { Present: 0, Absent: 0, Late: 0, Excused: 0 } as Record<AttendanceStatus, number>
              );
              return (
                <div className="grid grid-cols-4 gap-2 text-center bg-[#F5F7FA] border border-[#E2E8F0] rounded-md p-2 text-xs font-mono tabular-nums">
                  <div>
                    <span className="block text-[11px] font-sans text-[#475569]">Present</span>
                    <span className="font-bold text-[#14724E]">{counts.Present}</span>
                  </div>
                  <div>
                    <span className="block text-[11px] font-sans text-[#475569]">Absent</span>
                    <span className="font-bold text-[#C0392B]">{counts.Absent}</span>
                  </div>
                  <div>
                    <span className="block text-[11px] font-sans text-[#475569]">Late</span>
                    <span className="font-bold text-[#B45309]">{counts.Late}</span>
                  </div>
                  <div>
                    <span className="block text-[11px] font-sans text-[#475569]">Excused</span>
                    <span className="font-bold text-[#1D5B70]">{counts.Excused}</span>
                  </div>
                </div>
              );
            })()}

            <div className="divide-y divide-[#E2E8F0]">
              {ws.roster.map((stu) => (
                <div key={stu.studentId} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium text-[#16324F] truncate">{stu.displayName}</p>
                    <p className="text-xs font-mono text-[#475569] whitespace-nowrap">{stu.studentNumber}</p>
                  </div>
                  <select
                    aria-label={`Attendance status for ${stu.displayName}`}
                    value={rosterMarks[stu.studentId] || 'Present'}
                    onChange={(e) =>
                      setRosterMarks((prev) => ({ ...prev, [stu.studentId]: e.target.value as AttendanceStatus }))
                    }
                    className="px-2.5 py-1.5 text-sm border border-[#CBD5E1] rounded shrink-0"
                  >
                    <option value="Present">Present</option>
                    <option value="Absent">Absent</option>
                    <option value="Late">Late</option>
                    <option value="Excused">Excused</option>
                  </select>
                </div>
              ))}
            </div>

            <button
              type="button"
              disabled={topic.trim().length < 2 || ws.roster.length === 0}
              onClick={handleRecordOrQueueSession}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md disabled:opacity-50 transition-colors duration-150 whitespace-nowrap"
            >
              {effectiveOnline ? <ClipboardCheck className="w-4 h-4" aria-hidden="true" /> : <CloudOff className="w-4 h-4" aria-hidden="true" />}
              <span>{effectiveOnline ? 'Submit & Lock Attendance Session' : 'Queue Attendance Offline (Pending Sync)'}</span>
            </button>
          </div>

          <div className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
            <h2 className="text-base font-bold text-[#16324F]">Request Attendance Correction (HOD Approval)</h2>
            <p className="text-xs text-[#475569]">
              Submitted attendance cannot be silently overwritten. Corrections create an audited request preserving the original entry.
            </p>
            <select
              aria-label="Recorded entry to correct"
              value={corrRecordId}
              onChange={(e) => setCorrRecordId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
            >
              <option value="">Select recorded entry to correct...</option>
              {ws.attendanceRecords.map((rec) => {
                const stu = ws.roster.find((r) => r.studentId === rec.studentId);
                const ses = ws.attendanceSessions.find((s) => s.id === rec.sessionId);
                return (
                  <option key={rec.id} value={rec.id}>
                    {stu?.displayName || rec.studentId} · {ses?.topic || rec.sessionId} (Current: {rec.status})
                  </option>
                );
              })}
            </select>
            <select
              aria-label="Requested corrected attendance status"
              value={corrStatus}
              onChange={(e) => setCorrStatus(e.target.value as AttendanceStatus)}
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
            >
              <option value="Present">Correct to: Present</option>
              <option value="Excused">Correct to: Excused</option>
              <option value="Late">Correct to: Late</option>
              <option value="Absent">Correct to: Absent</option>
            </select>
            <textarea
              rows={2}
              aria-label="Correction justification"
              value={corrReason}
              onChange={(e) => setCorrReason(e.target.value)}
              placeholder="Official reason (min 8 chars, e.g., medical certificate or university duty slip)..."
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
            />
            <button
              type="button"
              disabled={!effectiveOnline || !corrRecordId || corrReason.trim().length < 8 || requestCorrection.isPending}
              onClick={() => requestCorrection.mutate()}
              className="px-4 py-2 text-sm font-medium text-white bg-[#256D85] hover:bg-[#16324F] rounded-md disabled:opacity-50"
            >
              {requestCorrection.isPending ? 'Submitting...' : 'Submit Correction Request to HOD'}
            </button>

            {ws.correctionRequests.length > 0 && (
              <div className="pt-4 border-t border-[#E2E8F0] space-y-2">
                <h3 className="text-xs font-semibold text-[#475569]">Course Correction Requests</h3>
                {ws.correctionRequests.map((cr) => (
                  <div key={cr.id} className="text-xs p-2.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded flex flex-wrap items-center justify-between gap-2">
                    <span>
                      {cr.priorStatus} → {cr.requestedStatus} · {cr.reason}
                    </span>
                    <StatusLabel
                      label={cr.status}
                      tone={cr.status === 'Approved' ? 'success' : cr.status === 'Rejected' ? 'error' : 'warning'}
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </AppShell>
  );
};

export const FacultyGradingPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { overviewQuery, workspaceQuery, effectiveId, setSelectedOfferingId } = useSelectedOffering();
  const [newTitle, setNewTitle] = useState('');
  const [newInstructions, setNewInstructions] = useState('');
  const [newDueDate, setNewDueDate] = useState('2026-12-30');
  const [crit1Points, setCrit1Points] = useState(10);
  const [crit2Points, setCrit2Points] = useState(5);
  const [subSearch, setSubSearch] = useState('');
  const [subFilter, setSubFilter] = useState<'All' | 'Pending' | 'Graded'>('All');
  const [scoresMap, setScoresMap] = useState<Record<string, Record<string, number>>>({});
  const [feedbackMap, setFeedbackMap] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const ws = workspaceQuery.data;
  const computedMaxMarks = Math.min(100, Math.max(2, crit1Points + crit2Points));

  const filteredSubmissions = useMemo(() => {
    if (!ws) return [];
    const term = subSearch.trim().toLowerCase();
    return ws.submissions.filter((sub) => {
      const isGraded = sub.status === 'Feedback released';
      if (subFilter === 'Pending' && isGraded) return false;
      if (subFilter === 'Graded' && !isGraded) return false;
      if (!term) return true;
      const stu = ws.roster.find((r) => r.studentId === sub.studentId);
      const asn = ws.assignments.find((a) => a.id === sub.assignmentId);
      return (
        (stu?.displayName || '').toLowerCase().includes(term) ||
        (stu?.studentNumber || '').toLowerCase().includes(term) ||
        sub.receiptId.toLowerCase().includes(term) ||
        (asn?.title || '').toLowerCase().includes(term)
      );
    });
  }, [ws, subSearch, subFilter]);

  const createAssignment = useMutation({
    mutationFn: () =>
      apiRequest(`/offerings/${effectiveId}/assignments`, {
        method: 'POST',
        body: {
          title: newTitle,
          instructions: newInstructions,
          dueAt: `${newDueDate || '2026-12-30'}T23:59:00.000Z`,
          maxMarks: computedMaxMarks,
          allowedFileTypes: ['.pdf', '.docx', '.txt'],
          maxSizeMb: 5,
          criteria: [
            { title: 'Technical Correctness', maxPoints: Math.max(1, crit1Points), description: 'Sound architecture and implementation' },
            { title: 'Documentation & Clarity', maxPoints: Math.max(1, crit2Points), description: 'Clear explanation and formatting' },
          ],
        },
      }),
    onSuccess: () => {
      setErrMsg(null);
      setNotice(`Published assignment "${newTitle.trim()}" (${computedMaxMarks} marks) with grading rubric.`);
      setNewTitle('');
      setNewInstructions('');
      queryClient.invalidateQueries({ queryKey: ['faculty-workspace', effectiveId] });
      queryClient.invalidateQueries({ queryKey: ['course-workspace', effectiveId] });
      queryClient.invalidateQueries({ queryKey: ['student-summary'] });
    },
    onError: (err) => {
      setNotice(null);
      setErrMsg(err instanceof Error ? err.message : 'Unable to create assignment.');
    },
  });

  const gradeSubmission = useMutation({
    mutationFn: (sub: Submission) =>
      apiRequest(`/submissions/${sub.id}/grade`, {
        method: 'POST',
        body: {
          rubricScores: scoresMap[sub.id] || {},
          feedback: feedbackMap[sub.id] || 'Good work. Rubric evaluated.',
        },
      }),
    onSuccess: (_res, sub) => {
      setErrMsg(null);
      setNotice(`Rubric score and feedback released for receipt ${sub.receiptId}.`);
      queryClient.invalidateQueries({ queryKey: ['faculty-workspace', effectiveId] });
      queryClient.invalidateQueries({ queryKey: ['faculty-overview'] });
      queryClient.invalidateQueries({ queryKey: ['course-workspace', effectiveId] });
      queryClient.invalidateQueries({ queryKey: ['student-summary'] });
    },
    onError: (err) => {
      setNotice(null);
      setErrMsg(err instanceof Error ? err.message : 'Unable to save rubric score.');
    },
  });

  const pendingSubCount = ws?.submissions.filter((s) => s.status !== 'Feedback released').length || 0;

  return (
    <AppShell title="Assignments & Rubric Grading" subtitle="Create rubric-backed assessments and grade student submissions">
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}
      {errMsg && <ErrorBanner message={errMsg} onRetry={() => setErrMsg(null)} retryLabel="Dismiss" />}

      <FacultyCourseHeaderBar
        selectId="grade-course"
        effectiveId={effectiveId}
        setSelectedOfferingId={setSelectedOfferingId}
        offerings={overviewQuery.data?.assignedOfferings}
        rightBadge={
          ws ? (
            <StatusLabel
              label={pendingSubCount > 0 ? `${pendingSubCount} awaiting grading` : 'All submissions graded'}
              tone={pendingSubCount > 0 ? 'warning' : 'success'}
            />
          ) : undefined
        }
      />

      {workspaceQuery.isLoading ? (
        <LoadingRows rows={4} />
      ) : ws ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-3 h-fit">
            <div className="flex items-center justify-between gap-2 text-[#16324F]">
              <div className="flex items-center gap-2">
                <FilePlus className="w-4 h-4" aria-hidden="true" />
                <h2 className="text-base font-bold">Create Assignment + Rubric</h2>
              </div>
              <span className="text-xs font-mono font-semibold text-[#1D5B70] whitespace-nowrap">
                {computedMaxMarks} Marks
              </span>
            </div>
            <input
              type="text"
              aria-label="Assignment title"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Assignment title (min 3 chars)"
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
            />
            <textarea
              rows={3}
              aria-label="Assignment instructions"
              value={newInstructions}
              onChange={(e) => setNewInstructions(e.target.value)}
              placeholder="Instructions for students (min 5 chars)..."
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
            />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
              <label>
                <span className="block text-[#475569] font-medium mb-1">Due Date</span>
                <input
                  type="date"
                  value={newDueDate}
                  onChange={(e) => setNewDueDate(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded font-mono"
                />
              </label>
              <label>
                <span className="block text-[#475569] font-medium mb-1">Technical Pts</span>
                <input
                  type="number"
                  min={1}
                  max={70}
                  value={crit1Points}
                  onChange={(e) => setCrit1Points(Math.min(70, Math.max(1, Number(e.target.value) || 1)))}
                  className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded font-mono tabular-nums"
                />
              </label>
              <label>
                <span className="block text-[#475569] font-medium mb-1">Clarity Pts</span>
                <input
                  type="number"
                  min={1}
                  max={30}
                  value={crit2Points}
                  onChange={(e) => setCrit2Points(Math.min(30, Math.max(1, Number(e.target.value) || 1)))}
                  className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded font-mono tabular-nums"
                />
              </label>
            </div>
            <button
              type="button"
              disabled={newTitle.trim().length < 3 || newInstructions.trim().length < 5 || createAssignment.isPending}
              onClick={() => createAssignment.mutate()}
              className="w-full py-2 text-sm font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md disabled:opacity-50 transition-colors duration-150 whitespace-nowrap"
            >
              {createAssignment.isPending ? 'Publishing...' : `Publish Assignment (${computedMaxMarks} Marks)`}
            </button>
          </div>

          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="relative flex-1 min-w-[200px]">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search student submissions"
                  value={subSearch}
                  onChange={(e) => setSubSearch(e.target.value)}
                  placeholder="Search student, roll no, assignment, or receipt ID..."
                  className="w-full pl-9 pr-3 py-1.5 text-sm border border-[#CBD5E1] rounded-md"
                />
              </div>
              <div className="flex items-center gap-1 bg-[#F5F7FA] p-1 rounded-md border border-[#E2E8F0]" role="group" aria-label="Filter submissions">
                {(['All', 'Pending', 'Graded'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setSubFilter(st)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors duration-150 whitespace-nowrap ${
                      subFilter === st ? 'bg-[#16324F] text-white' : 'text-[#475569] hover:text-[#16324F]'
                    }`}
                  >
                    {st === 'Pending' ? `Pending (${pendingSubCount})` : st}
                  </button>
                ))}
              </div>
            </div>

            {ws.submissions.length === 0 ? (
              <EmptyState title="No submissions in this course" description="Student submissions with server receipts will appear here." />
            ) : filteredSubmissions.length === 0 ? (
              <EmptyState
                title="No submissions match filter"
                description="Clear the search query or switch submission status filter."
                actionLabel="Reset Filter"
                onAction={() => {
                  setSubSearch('');
                  setSubFilter('All');
                }}
              />
            ) : (
              filteredSubmissions.map((sub) => {
                const stu = ws.roster.find((r) => r.studentId === sub.studentId);
                const asn = ws.assignments.find((a) => a.id === sub.assignmentId);
                const rubric = ws.rubrics.find((r) => r.id === asn?.rubricId);
                return (
                  <div key={sub.id} className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
                      <div>
                        <p className="font-bold text-[#16324F]">
                          {stu?.displayName || sub.studentId}{' '}
                          <span className="font-mono text-xs text-[#475569] whitespace-nowrap">({stu?.studentNumber})</span>
                        </p>
                        <p className="text-xs text-[#475569]">
                          {asn?.title} · File: <span className="font-mono whitespace-nowrap">{sub.fileName}</span> · Receipt:{' '}
                          <span className="font-mono whitespace-nowrap">{sub.receiptId}</span>
                        </p>
                      </div>
                      <StatusLabel
                        label={sub.status === 'Feedback released' ? `Graded: ${sub.score}/${asn?.maxMarks}` : sub.status}
                        tone={sub.status === 'Feedback released' ? 'success' : 'warning'}
                      />
                    </div>
                    <p className="text-sm text-[#172B3A] bg-[#F5F7FA] p-3 rounded border border-[#E2E8F0]">
                      {sub.textResponse}
                    </p>
                    {rubric && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {rubric.criteria.map((c) => (
                          <div key={c.id} className="text-xs">
                            <label className="block font-medium text-[#172B3A] mb-1">
                              {c.title} (Max {c.maxPoints})
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={c.maxPoints}
                              value={scoresMap[sub.id]?.[c.id] ?? sub.rubricScores?.[c.id] ?? Math.max(0, c.maxPoints - 1)}
                              onChange={(e) => {
                                const val = Math.min(c.maxPoints, Math.max(0, Number(e.target.value) || 0));
                                setScoresMap((prev) => ({
                                  ...prev,
                                  [sub.id]: { ...(prev[sub.id] || {}), [c.id]: val },
                                }));
                              }}
                              className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded font-mono tabular-nums"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                    <input
                      type="text"
                      aria-label={`Feedback for ${stu?.displayName || sub.studentId}`}
                      value={feedbackMap[sub.id] ?? sub.feedback ?? ''}
                      onChange={(e) => setFeedbackMap((prev) => ({ ...prev, [sub.id]: e.target.value }))}
                      placeholder="Formative feedback for student..."
                      className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
                    />
                    <button
                      type="button"
                      disabled={gradeSubmission.isPending}
                      onClick={() => gradeSubmission.mutate(sub)}
                      className="px-4 py-2 text-sm font-medium text-white bg-[#14724E] hover:bg-[#115E40] rounded-md disabled:opacity-50 transition-colors duration-150 whitespace-nowrap"
                    >
                      Save Rubric Score & Release Feedback
                    </button>
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </AppShell>
  );
};

export const FacultyGradebookPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { overviewQuery, workspaceQuery, effectiveId, setSelectedOfferingId } = useSelectedOffering();
  const [draftEdits, setDraftEdits] = useState<
    Record<string, { assignmentsScore: number; quizzesScore: number; midtermScore: number; finalExamScore: number }>
  >({});
  const [studentSearch, setStudentSearch] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [confirmSubmitOpen, setConfirmSubmitOpen] = useState(false);

  const ws = workspaceQuery.data;
  const sheet = ws?.gradeSheet;

  const gradebookStats = useMemo(() => {
    if (!sheet || sheet.entries.length === 0) return null;
    let sum = 0;
    let passCount = 0;
    let highest = 0;
    for (const entry of sheet.entries) {
      const cur = draftEdits[entry.studentId] || entry;
      const total = cur.assignmentsScore + cur.quizzesScore + cur.midtermScore + cur.finalExamScore;
      sum += total;
      if (total >= 50) passCount += 1;
      if (total > highest) highest = total;
    }
    return {
      totalStudents: sheet.entries.length,
      avg: (sum / sheet.entries.length).toFixed(1),
      passCount,
      highest,
    };
  }, [sheet, draftEdits]);

  const filteredEntries = useMemo(() => {
    if (!sheet) return [];
    const term = studentSearch.trim().toLowerCase();
    if (!term) return sheet.entries;
    return sheet.entries.filter((entry) => {
      const stu = ws?.roster.find((r) => r.studentId === entry.studentId);
      return (
        (stu?.displayName || '').toLowerCase().includes(term) ||
        (stu?.studentNumber || '').toLowerCase().includes(term) ||
        entry.studentId.toLowerCase().includes(term)
      );
    });
  }, [sheet, ws?.roster, studentSearch]);

  const saveDraft = useMutation({
    mutationFn: () => {
      if (!sheet) throw new Error('No grade sheet');
      const entries = sheet.entries.map((e) => {
        const ov = draftEdits[e.studentId];
        return ov ? { studentId: e.studentId, ...ov } : e;
      });
      return apiRequest(`/grade-sheets/${sheet.id}/entries`, {
        method: 'PUT',
        body: { entries },
      });
    },
    onSuccess: () => {
      setErrMsg(null);
      setNotice('Draft component marks saved.');
      queryClient.invalidateQueries({ queryKey: ['faculty-workspace', effectiveId] });
    },
    onError: (err) => {
      setNotice(null);
      setErrMsg(err instanceof Error ? err.message : 'Unable to save draft marks.');
    },
  });

  const submitForApproval = useMutation({
    mutationFn: (note: string) => {
      if (!sheet) throw new Error('No grade sheet');
      return apiRequest(`/grade-sheets/${sheet.id}/submit`, {
        method: 'POST',
        body: { note },
      });
    },
    onSuccess: () => {
      setConfirmSubmitOpen(false);
      setErrMsg(null);
      setNotice('Gradebook submitted to HOD for verification. Draft editing is now locked.');
      queryClient.invalidateQueries({ queryKey: ['faculty-workspace', effectiveId] });
      queryClient.invalidateQueries({ queryKey: ['faculty-overview'] });
      queryClient.invalidateQueries({ queryKey: ['leadership-overview'] });
      queryClient.invalidateQueries({ queryKey: ['examinations-overview'] });
    },
    onError: (err) => {
      setNotice(null);
      setErrMsg(err instanceof Error ? err.message : 'Unable to submit gradebook.');
    },
  });

  return (
    <AppShell
      title="Gradebook & Approval Submission"
      subtitle="Faculty submits marks to HOD/Exam queue — official result publication is restricted to Controller of Examinations"
    >
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}
      {errMsg && <ErrorBanner message={errMsg} onRetry={() => setErrMsg(null)} retryLabel="Dismiss" />}

      <FacultyCourseHeaderBar
        selectId="gb-course"
        effectiveId={effectiveId}
        setSelectedOfferingId={setSelectedOfferingId}
        offerings={overviewQuery.data?.assignedOfferings}
        rightBadge={
          sheet ? (
            <StatusLabel
              label={`Workflow State: ${sheet.state}`}
              tone={sheet.state === 'Published' ? 'success' : sheet.state === 'Draft' ? 'warning' : 'info'}
            />
          ) : undefined
        }
      />

      {!sheet ? (
        <EmptyState title="No grade sheet initialized" description="Select an active Fall 2026 course offering." />
      ) : (
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
          {gradebookStats && (
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <span>
                  <span className="text-[#475569]">Students: </span>
                  <strong className="font-mono tabular-nums text-[#16324F]">{gradebookStats.totalStudents}</strong>
                </span>
                <span>
                  <span className="text-[#475569]">Class Avg: </span>
                  <strong className="font-mono tabular-nums text-[#16324F]">{gradebookStats.avg}/100</strong>
                </span>
                <span>
                  <span className="text-[#475569]">Passing (&ge;50): </span>
                  <strong className="font-mono tabular-nums text-[#14724E]">
                    {gradebookStats.passCount}/{gradebookStats.totalStudents}
                  </strong>
                </span>
                <span>
                  <span className="text-[#475569]">Highest: </span>
                  <strong className="font-mono tabular-nums text-[#1D5B70]">{gradebookStats.highest}/100</strong>
                </span>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Filter students in gradebook"
                  value={studentSearch}
                  onChange={(e) => setStudentSearch(e.target.value)}
                  placeholder="Search student or roll no..."
                  className="w-full pl-9 pr-3 py-1.5 text-sm border border-[#CBD5E1] rounded-md"
                />
              </div>
            </div>
          )}

          {filteredEntries.length === 0 ? (
            <EmptyState
              title="No matching students"
              description="No roster entries match your current search filter."
              actionLabel="Clear Search"
              onAction={() => setStudentSearch('')}
            />
          ) : (
            <>
          {/* Mobile Cards (< md) */}
          <div className="md:hidden space-y-4">
            {filteredEntries.map((entry) => {
              const stu = ws?.roster.find((r) => r.studentId === entry.studentId);
              const cur = draftEdits[entry.studentId] || {
                assignmentsScore: entry.assignmentsScore,
                quizzesScore: entry.quizzesScore,
                midtermScore: entry.midtermScore,
                finalExamScore: entry.finalExamScore,
              };
              const total = cur.assignmentsScore + cur.quizzesScore + cur.midtermScore + cur.finalExamScore;
              const { letterGrade } = calculateLetterGrade(total);
              const editable = sheet.state === 'Draft';
              return (
                <div key={entry.studentId} className="border border-[#E2E8F0] rounded-lg p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[#16324F] min-w-0 flex-1 break-words">{stu?.displayName || entry.studentId}</span>
                    <span className="font-mono font-bold text-[#16324F] whitespace-nowrap">{total}/100 ({letterGrade})</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <label>
                      <span className="text-[#475569] block">Assignments (/30)</span>
                      <input
                        type="number"
                        disabled={!editable}
                        min={0}
                        max={30}
                        value={cur.assignmentsScore}
                        onChange={(e) =>
                          setDraftEdits((p) => ({
                            ...p,
                            [entry.studentId]: { ...cur, assignmentsScore: Math.min(30, Math.max(0, Number(e.target.value) || 0)) },
                          }))
                        }
                        className="mt-1 w-full px-2 py-1 border border-[#CBD5E1] rounded font-mono tabular-nums disabled:bg-[#F5F7FA]"
                      />
                    </label>
                    <label>
                      <span className="text-[#475569] block">Quizzes (/10)</span>
                      <input
                        type="number"
                        disabled={!editable}
                        min={0}
                        max={10}
                        value={cur.quizzesScore}
                        onChange={(e) =>
                          setDraftEdits((p) => ({
                            ...p,
                            [entry.studentId]: { ...cur, quizzesScore: Math.min(10, Math.max(0, Number(e.target.value) || 0)) },
                          }))
                        }
                        className="mt-1 w-full px-2 py-1 border border-[#CBD5E1] rounded font-mono tabular-nums disabled:bg-[#F5F7FA]"
                      />
                    </label>
                    <label>
                      <span className="text-[#475569] block">Midterm (/20)</span>
                      <input
                        type="number"
                        disabled={!editable}
                        min={0}
                        max={20}
                        value={cur.midtermScore}
                        onChange={(e) =>
                          setDraftEdits((p) => ({
                            ...p,
                            [entry.studentId]: { ...cur, midtermScore: Math.min(20, Math.max(0, Number(e.target.value) || 0)) },
                          }))
                        }
                        className="mt-1 w-full px-2 py-1 border border-[#CBD5E1] rounded font-mono tabular-nums disabled:bg-[#F5F7FA]"
                      />
                    </label>
                    <label>
                      <span className="text-[#475569] block">Final (/40)</span>
                      <input
                        type="number"
                        disabled={!editable}
                        min={0}
                        max={40}
                        value={cur.finalExamScore}
                        onChange={(e) =>
                          setDraftEdits((p) => ({
                            ...p,
                            [entry.studentId]: { ...cur, finalExamScore: Math.min(40, Math.max(0, Number(e.target.value) || 0)) },
                          }))
                        }
                        className="mt-1 w-full px-2 py-1 border border-[#CBD5E1] rounded font-mono tabular-nums disabled:bg-[#F5F7FA]"
                      />
                    </label>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop Table (>= md) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#E2E8F0] text-xs text-[#475569]">
                  <th className="py-2 pr-4">Student</th>
                  <th className="py-2 pr-3">Assignments (/30)</th>
                  <th className="py-2 pr-3">Quizzes (/10)</th>
                  <th className="py-2 pr-3">Midterm (/20)</th>
                  <th className="py-2 pr-3">Final (/40)</th>
                  <th className="py-2 pr-3 text-right">Total</th>
                  <th className="py-2">Letter</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]">
                {filteredEntries.map((entry) => {
                  const stu = ws?.roster.find((r) => r.studentId === entry.studentId);
                  const cur = draftEdits[entry.studentId] || {
                    assignmentsScore: entry.assignmentsScore,
                    quizzesScore: entry.quizzesScore,
                    midtermScore: entry.midtermScore,
                    finalExamScore: entry.finalExamScore,
                  };
                  const total = cur.assignmentsScore + cur.quizzesScore + cur.midtermScore + cur.finalExamScore;
                  const { letterGrade } = calculateLetterGrade(total);
                  const editable = sheet.state === 'Draft';
                  return (
                    <tr key={entry.studentId}>
                      <td className="py-2.5 pr-4 font-medium text-[#16324F]">
                        {stu?.displayName || entry.studentId}
                      </td>
                      <td className="py-2.5 pr-3">
                        <input
                          type="number"
                          aria-label={`Assignments score for ${stu?.displayName || entry.studentId}`}
                          disabled={!editable}
                          min={0}
                          max={30}
                          value={cur.assignmentsScore}
                          onChange={(e) =>
                            setDraftEdits((p) => ({
                              ...p,
                              [entry.studentId]: { ...cur, assignmentsScore: Math.min(30, Math.max(0, Number(e.target.value) || 0)) },
                            }))
                          }
                          className="w-20 px-2 py-1 border border-[#CBD5E1] rounded font-mono tabular-nums disabled:bg-[#F5F7FA]"
                        />
                      </td>
                      <td className="py-2.5 pr-3">
                        <input
                          type="number"
                          aria-label={`Quizzes score for ${stu?.displayName || entry.studentId}`}
                          disabled={!editable}
                          min={0}
                          max={10}
                          value={cur.quizzesScore}
                          onChange={(e) =>
                            setDraftEdits((p) => ({
                              ...p,
                              [entry.studentId]: { ...cur, quizzesScore: Math.min(10, Math.max(0, Number(e.target.value) || 0)) },
                            }))
                          }
                          className="w-20 px-2 py-1 border border-[#CBD5E1] rounded font-mono tabular-nums disabled:bg-[#F5F7FA]"
                        />
                      </td>
                      <td className="py-2.5 pr-3">
                        <input
                          type="number"
                          aria-label={`Midterm score for ${stu?.displayName || entry.studentId}`}
                          disabled={!editable}
                          min={0}
                          max={20}
                          value={cur.midtermScore}
                          onChange={(e) =>
                            setDraftEdits((p) => ({
                              ...p,
                              [entry.studentId]: { ...cur, midtermScore: Math.min(20, Math.max(0, Number(e.target.value) || 0)) },
                            }))
                          }
                          className="w-20 px-2 py-1 border border-[#CBD5E1] rounded font-mono tabular-nums disabled:bg-[#F5F7FA]"
                        />
                      </td>
                      <td className="py-2.5 pr-3">
                        <input
                          type="number"
                          aria-label={`Final exam score for ${stu?.displayName || entry.studentId}`}
                          disabled={!editable}
                          min={0}
                          max={40}
                          value={cur.finalExamScore}
                          onChange={(e) =>
                            setDraftEdits((p) => ({
                              ...p,
                              [entry.studentId]: { ...cur, finalExamScore: Math.min(40, Math.max(0, Number(e.target.value) || 0)) },
                            }))
                          }
                          className="w-20 px-2 py-1 border border-[#CBD5E1] rounded font-mono tabular-nums disabled:bg-[#F5F7FA]"
                        />
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap">{total}</td>
                      <td className="py-2.5 font-bold text-[#16324F] whitespace-nowrap">{letterGrade}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
            </>
          )}

          {sheet.state === 'Draft' ? (
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                disabled={saveDraft.isPending}
                onClick={() => saveDraft.mutate()}
                className="px-4 py-2 text-sm font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] hover:bg-slate-200 rounded-md transition-colors duration-150 whitespace-nowrap"
              >
                {saveDraft.isPending ? 'Saving...' : 'Save Draft Marks'}
              </button>
              <button
                type="button"
                disabled={submitForApproval.isPending}
                onClick={() => setConfirmSubmitOpen(true)}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md transition-colors duration-150 whitespace-nowrap"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>Submit Gradebook to HOD for Verification</span>
              </button>
            </div>
          ) : (
            <div className="pt-2 text-xs text-[#475569]">
              Grade sheet is locked in state <strong>{sheet.state}</strong>. Review history:
              <ul className="mt-2 space-y-1">
                {sheet.reviewerChain.map((step, i) => (
                  <li key={i} className="font-mono">
                    {new Date(step.timestamp).toLocaleString()} · {step.actorRole} · {step.action} — {step.note}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmSubmitOpen}
        title="Submit Gradebook for Department Verification"
        description="Once submitted to the HOD, draft marks are locked from direct faculty edits unless returned by the HOD or amended through formal Controller review."
        confirmLabel="Confirm & Lock Submission"
        tone="primary"
        reasonLabel="Submission Verification Note"
        requireReasonMinLen={5}
        initialReason="Faculty completed gradebook verification and submitted to HOD."
        busy={submitForApproval.isPending}
        onCancel={() => setConfirmSubmitOpen(false)}
        onConfirm={(note) => submitForApproval.mutate(note)}
      />
    </AppShell>
  );
};

function makeEmptyQuestion(idx: number, type: QuizQuestionType = 'MCQ'): QuizQuestion {
  return {
    id: `Q${idx}`,
    type,
    prompt: '',
    options: type === 'TRUE_FALSE' ? ['True', 'False'] : type === 'SHORT_ANSWER' ? [] : ['', '', '', ''],
    correctOptionIndex: type === 'SHORT_ANSWER' ? -1 : 0,
    explanation: '',
    points: 2,
  };
}

type QuizFilterStatus = 'All' | 'Published' | 'Draft' | 'Archived';

export const FacultyQuizzesPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { overviewQuery, workspaceQuery, effectiveId, setSelectedOfferingId } = useSelectedOffering();
  const ws = workspaceQuery.data;

  const [editingQuizId, setEditingQuizId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [instructions, setInstructions] = useState('');
  const [cloCode, setCloCode] = useState('CLO-1');
  const [timeLimitMinutes, setTimeLimitMinutes] = useState(15);
  const [passingMarks, setPassingMarks] = useState(5);
  const [maxAttempts, setMaxAttempts] = useState(2);
  const [dueDate, setDueDate] = useState('2027-01-05');
  const [isLowStakes, setIsLowStakes] = useState(true);
  const [questions, setQuestions] = useState<QuizQuestion[]>([makeEmptyQuestion(1)]);

  const [quizFilter, setQuizFilter] = useState<QuizFilterStatus>('All');
  const [quizSearch, setQuizSearch] = useState('');
  const [expandedTrackerQuizId, setExpandedTrackerQuizId] = useState<string | null>(null);
  const [manualGradesMap, setManualGradesMap] = useState<Record<string, Record<string, number>>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const filteredQuizzes = useMemo(() => {
    const list = ws?.quizzes || [];
    const term = quizSearch.trim().toLowerCase();
    return list.filter((q) => {
      const qStatus = q.status || (q.published ? 'Published' : 'Draft');
      if (quizFilter !== 'All' && qStatus !== quizFilter) return false;
      if (!term) return true;
      return q.title.toLowerCase().includes(term) || (q.cloCode || '').toLowerCase().includes(term);
    });
  }, [ws?.quizzes, quizFilter, quizSearch]);

  const resetBuilder = () => {
    setEditingQuizId(null);
    setTitle('');
    setInstructions('');
    setCloCode('CLO-1');
    setTimeLimitMinutes(15);
    setPassingMarks(5);
    setMaxAttempts(2);
    setDueDate('2027-01-05');
    setIsLowStakes(true);
    setQuestions([makeEmptyQuestion(1)]);
  };

  const invalidateQuizDeps = () => {
    queryClient.invalidateQueries({ queryKey: ['faculty-workspace', effectiveId] });
    queryClient.invalidateQueries({ queryKey: ['faculty-overview'] });
    queryClient.invalidateQueries({ queryKey: ['course-workspace', effectiveId] });
    queryClient.invalidateQueries({ queryKey: ['student-summary'] });
  };

  const totalMarks = questions.reduce((sum, q) => sum + (Number(q.points) || 0), 0);

  const saveQuiz = useMutation({
    mutationFn: (publishNow: boolean) => {
      const payload = {
        title: title.trim(),
        instructions: instructions.trim() || undefined,
        cloCode: cloCode.trim() || undefined,
        timeLimitMinutes,
        passingMarks,
        maxAttempts,
        dueAt: dueDate ? `${dueDate}T23:59:00.000Z` : undefined,
        status: publishNow ? ('Published' as const) : ('Draft' as const),
        isLowStakes,
        questions: questions.map((q, idx) => ({
          id: q.id || `Q${idx + 1}`,
          type: q.type || 'MCQ',
          prompt: q.prompt.trim(),
          options: q.type === 'TRUE_FALSE' ? ['True', 'False'] : q.type === 'SHORT_ANSWER' ? [] : q.options,
          correctOptionIndex: q.type === 'SHORT_ANSWER' ? -1 : q.correctOptionIndex,
          correctAnswerText: q.type === 'SHORT_ANSWER' ? q.correctAnswerText : undefined,
          explanation: q.explanation?.trim() || undefined,
          points: Number(q.points) || 1,
        })),
      };
      if (editingQuizId) {
        return apiRequest<{ quiz: Quiz }>(`/quizzes/${editingQuizId}`, {
          method: 'PATCH',
          body: payload,
        });
      }
      return apiRequest<{ quiz: Quiz }>(`/offerings/${effectiveId}/quizzes`, {
        method: 'POST',
        body: payload,
      });
    },
    onSuccess: (res, publishNow) => {
      setErrMsg(null);
      setNotice(
        publishNow
          ? `Quiz "${res.quiz.title}" published & assigned to enrolled students.`
          : `Saved quiz draft "${res.quiz.title}".`
      );
      resetBuilder();
      invalidateQuizDeps();
    },
    onError: (err) => {
      setNotice(null);
      setErrMsg(err instanceof Error ? err.message : 'Unable to save quiz.');
    },
  });

  const patchQuizStatus = useMutation({
    mutationFn: ({ quizId, status }: { quizId: string; status: 'Draft' | 'Published' | 'Archived' }) =>
      apiRequest<{ quiz: Quiz }>(`/quizzes/${quizId}`, {
        method: 'PATCH',
        body: { status },
      }),
    onSuccess: (res) => {
      setErrMsg(null);
      setNotice(`Quiz "${res.quiz.title}" updated to ${res.quiz.status}.`);
      invalidateQuizDeps();
    },
    onError: (err) => {
      setNotice(null);
      setErrMsg(err instanceof Error ? err.message : 'Unable to update quiz status.');
    },
  });

  const duplicateQuiz = useMutation({
    mutationFn: (quizId: string) =>
      apiRequest<{ quiz: Quiz }>(`/quizzes/${quizId}/duplicate`, { method: 'POST' }),
    onSuccess: (res) => {
      setErrMsg(null);
      setNotice(`Created draft copy "${res.quiz.title}".`);
      invalidateQuizDeps();
    },
    onError: (err) => {
      setNotice(null);
      setErrMsg(err instanceof Error ? err.message : 'Unable to duplicate quiz.');
    },
  });

  const gradeAttempt = useMutation({
    mutationFn: ({ attemptId, manualScores }: { attemptId: string; manualScores: Record<string, number> }) =>
      apiRequest<{ attempt: QuizAttempt }>(`/quiz-attempts/${attemptId}/grade`, {
        method: 'POST',
        body: { manualScores },
      }),
    onSuccess: (res) => {
      setErrMsg(null);
      setNotice(`Updated quiz attempt score to ${res.attempt.score}/${res.attempt.maxScore}.`);
      invalidateQuizDeps();
    },
    onError: (err) => {
      setNotice(null);
      setErrMsg(err instanceof Error ? err.message : 'Unable to save manual quiz grade.');
    },
  });

  const syncToGradebook = useMutation({
    mutationFn: (quizId: string) =>
      apiRequest<{ updatedStudents: number }>(`/quizzes/${quizId}/sync-gradebook`, { method: 'POST' }),
    onSuccess: (res) => {
      setErrMsg(null);
      setNotice(`Synced quiz scores (/10) into Draft Gradebook for ${res.updatedStudents} student(s).`);
      invalidateQuizDeps();
    },
    onError: (err) => {
      setNotice(null);
      setErrMsg(err instanceof Error ? err.message : 'Unable to sync scores to gradebook.');
    },
  });

  const loadQuizIntoEditor = (q: Quiz) => {
    setEditingQuizId(q.id);
    setTitle(q.title);
    setInstructions(q.instructions || '');
    setCloCode(q.cloCode || 'CLO-1');
    setTimeLimitMinutes(q.timeLimitMinutes);
    setPassingMarks(q.passingMarks ?? Math.ceil((q.totalMarks || 10) * 0.5));
    setMaxAttempts(q.maxAttempts);
    setDueDate(q.dueAt ? q.dueAt.slice(0, 10) : '2027-01-05');
    setIsLowStakes(q.isLowStakes);
    setQuestions(
      q.questions.map((item) => ({
        ...item,
        type: item.type || 'MCQ',
        options: item.options.length > 0 ? [...item.options] : ['', '', '', ''],
      }))
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const canSubmitBuilder =
    title.trim().length >= 3 &&
    questions.length > 0 &&
    questions.every((q) => {
      if (q.prompt.trim().length < 3) return false;
      if ((q.type || 'MCQ') === 'MCQ') {
        return q.options.filter((o) => o.trim().length > 0).length >= 2;
      }
      return true;
    });

  return (
    <AppShell
      title="Quiz Builder & Submission Tracker"
      subtitle="Create MCQ, True/False, and Short Answer quizzes, publish to Student LMS, grade responses, and sync to Draft Gradebook"
    >
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}
      {errMsg && <ErrorBanner message={errMsg} onRetry={() => setErrMsg(null)} retryLabel="Dismiss" />}

      <FacultyCourseHeaderBar
        selectId="quiz-course"
        effectiveId={effectiveId}
        setSelectedOfferingId={setSelectedOfferingId}
        offerings={overviewQuery.data?.assignedOfferings}
        onCourseChange={resetBuilder}
        rightBadge={
          ws?.gradeSheet ? (
            <StatusLabel
              label={`Gradebook: ${ws.gradeSheet.state}`}
              tone={ws.gradeSheet.state === 'Draft' ? 'warning' : 'info'}
            />
          ) : undefined
        }
      />

      {workspaceQuery.isLoading ? (
        <LoadingRows rows={5} />
      ) : ws ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Quiz Builder Form */}
          <section className="lg:col-span-6 bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4 h-fit">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
              <h2 className="text-base font-bold text-[#16324F]">
                {editingQuizId ? 'Edit Quiz' : 'Create New Quiz'}
              </h2>
              {editingQuizId && (
                <button
                  type="button"
                  onClick={resetBuilder}
                  className="text-xs font-medium text-[#1D5B70] hover:underline"
                >
                  Cancel Editing
                </button>
              )}
            </div>

            <div className="space-y-3">
              <div>
                <label htmlFor="quiz-title" className="block text-xs font-semibold text-[#475569] mb-1">
                  Quiz Title
                </label>
                <input
                  id="quiz-title"
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Week 3 Consensus & Fault Tolerance Quiz"
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
                />
              </div>

              <div>
                <label htmlFor="quiz-instr" className="block text-xs font-semibold text-[#475569] mb-1">
                  Instructions for Students
                </label>
                <textarea
                  id="quiz-instr"
                  rows={2}
                  value={instructions}
                  onChange={(e) => setInstructions(e.target.value)}
                  placeholder="Time budget, offline draft rules, or exam notes..."
                  className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <label>
                  <span className="text-[#475569] font-medium block mb-1">CLO Tag</span>
                  <input
                    type="text"
                    value={cloCode}
                    onChange={(e) => setCloCode(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded font-mono"
                  />
                </label>
                <label>
                  <span className="text-[#475569] font-medium block mb-1">Time (min)</span>
                  <input
                    type="number"
                    min={1}
                    max={180}
                    value={timeLimitMinutes}
                    onChange={(e) => setTimeLimitMinutes(Math.max(1, Number(e.target.value) || 15))}
                    className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded font-mono tabular-nums"
                  />
                </label>
                <label>
                  <span className="text-[#475569] font-medium block mb-1">Pass Marks</span>
                  <input
                    type="number"
                    min={0}
                    value={passingMarks}
                    onChange={(e) => setPassingMarks(Math.max(0, Number(e.target.value) || 0))}
                    className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded font-mono tabular-nums"
                  />
                </label>
                <label>
                  <span className="text-[#475569] font-medium block mb-1">Attempts</span>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={maxAttempts}
                    onChange={(e) => setMaxAttempts(Math.min(10, Math.max(1, Number(e.target.value) || 1)))}
                    className="w-full px-2.5 py-1.5 border border-[#CBD5E1] rounded font-mono tabular-nums"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                <label className="flex items-center gap-2">
                  <span className="text-[#475569] font-medium">Due Date:</span>
                  <input
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className="px-2.5 py-1 border border-[#CBD5E1] rounded font-mono"
                  />
                </label>
                <label className="flex items-center gap-2 cursor-pointer text-[#172B3A]">
                  <input
                    type="checkbox"
                    checked={isLowStakes}
                    onChange={(e) => setIsLowStakes(e.target.checked)}
                  />
                  <span>Low-Stakes Formative Quiz</span>
                </label>
              </div>
            </div>

            {/* Question Builder */}
            <div className="pt-3 border-t border-[#E2E8F0] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#16324F]">
                  Questions ({questions.length} · Total <span className="font-mono tabular-nums">{totalMarks}</span> pts)
                </h3>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setQuestions((prev) => [...prev, makeEmptyQuestion(prev.length + 1, 'MCQ')])}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded hover:bg-slate-200 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>+ MCQ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuestions((prev) => [...prev, makeEmptyQuestion(prev.length + 1, 'TRUE_FALSE')])}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded hover:bg-slate-200 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>+ T/F</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQuestions((prev) => [...prev, makeEmptyQuestion(prev.length + 1, 'SHORT_ANSWER')])}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded hover:bg-slate-200 whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>+ Short</span>
                  </button>
                </div>
              </div>

              {questions.map((q, qIdx) => {
                const qType: QuizQuestionType = q.type || 'MCQ';
                return (
                  <div key={q.id} className="border border-[#E2E8F0] rounded-md p-3.5 space-y-2.5 bg-[#F5F7FA]/50 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono font-bold text-[#16324F]">Question {qIdx + 1}</span>
                      <div className="flex flex-wrap items-center gap-2">
                        <select
                          aria-label={`Question ${qIdx + 1} type`}
                          value={qType}
                          onChange={(e) => {
                            const nextType = e.target.value as QuizQuestionType;
                            setQuestions((prev) =>
                              prev.map((item, i) =>
                                i !== qIdx
                                  ? item
                                  : {
                                      ...item,
                                      type: nextType,
                                      options:
                                        nextType === 'TRUE_FALSE'
                                          ? ['True', 'False']
                                          : nextType === 'SHORT_ANSWER'
                                            ? []
                                            : item.options.length >= 2
                                              ? item.options
                                              : ['', '', '', ''],
                                      correctOptionIndex: nextType === 'SHORT_ANSWER' ? -1 : 0,
                                    }
                              )
                            );
                          }}
                          className="px-2 py-1 border border-[#CBD5E1] rounded bg-white"
                        >
                          <option value="MCQ">Multiple Choice (MCQ)</option>
                          <option value="TRUE_FALSE">True / False</option>
                          <option value="SHORT_ANSWER">Short Answer</option>
                        </select>
                        <label className="inline-flex items-center gap-1">
                          <span>Pts:</span>
                          <input
                            type="number"
                            min={0.5}
                            step={0.5}
                            value={q.points}
                            onChange={(e) => {
                              const pts = Math.max(0.5, Number(e.target.value) || 1);
                              setQuestions((prev) => prev.map((it, i) => (i === qIdx ? { ...it, points: pts } : it)));
                            }}
                            className="w-14 px-1.5 py-1 border border-[#CBD5E1] rounded bg-white font-mono tabular-nums"
                          />
                        </label>
                        {questions.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setQuestions((prev) => prev.filter((_, i) => i !== qIdx))}
                            aria-label={`Remove question ${qIdx + 1}`}
                            className="p-1 text-[#C0392B] hover:bg-red-50 rounded"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </div>

                    <input
                      type="text"
                      value={q.prompt}
                      onChange={(e) =>
                        setQuestions((prev) => prev.map((it, i) => (i === qIdx ? { ...it, prompt: e.target.value } : it)))
                      }
                      placeholder="Question prompt (min 3 chars)..."
                      className="w-full px-2.5 py-1.5 bg-white border border-[#CBD5E1] rounded text-sm"
                    />

                    {qType === 'MCQ' && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-[#475569]">Options (select radio for correct answer key):</p>
                          {q.options.length < 6 && (
                            <button
                              type="button"
                              onClick={() =>
                                setQuestions((prev) =>
                                  prev.map((it, i) =>
                                    i === qIdx ? { ...it, options: [...it.options, ''] } : it
                                  )
                                )
                              }
                              className="text-xs font-medium text-[#1D5B70] hover:underline whitespace-nowrap"
                            >
                              + Add Option
                            </button>
                          )}
                        </div>
                        {q.options.map((opt, oIdx) => (
                          <div key={oIdx} className="flex items-center gap-2">
                            <input
                              type="radio"
                              name={`builder-ans-${q.id}`}
                              checked={q.correctOptionIndex === oIdx}
                              onChange={() =>
                                setQuestions((prev) =>
                                  prev.map((it, i) => (i === qIdx ? { ...it, correctOptionIndex: oIdx } : it))
                                )
                              }
                              aria-label={`Mark option ${oIdx + 1} correct`}
                            />
                            <input
                              type="text"
                              value={opt}
                              onChange={(e) =>
                                setQuestions((prev) =>
                                  prev.map((it, i) =>
                                    i === qIdx
                                      ? {
                                          ...it,
                                          options: it.options.map((o, oi) => (oi === oIdx ? e.target.value : o)),
                                        }
                                      : it
                                  )
                                )
                              }
                              placeholder={`Option ${oIdx + 1}`}
                              className="flex-1 px-2.5 py-1 bg-white border border-[#CBD5E1] rounded"
                            />
                            {q.options.length > 2 && (
                              <button
                                type="button"
                                aria-label={`Remove option ${oIdx + 1}`}
                                onClick={() =>
                                  setQuestions((prev) =>
                                    prev.map((it, i) => {
                                      if (i !== qIdx) return it;
                                      const nextOpts = it.options.filter((_, oi) => oi !== oIdx);
                                      const nextCorrect =
                                        it.correctOptionIndex >= nextOpts.length
                                          ? Math.max(0, nextOpts.length - 1)
                                          : it.correctOptionIndex;
                                      return { ...it, options: nextOpts, correctOptionIndex: nextCorrect };
                                    })
                                  )
                                }
                                className="p-1 text-[#475569] hover:text-[#C0392B]"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {qType === 'TRUE_FALSE' && (
                      <div className="flex items-center gap-4">
                        <span className="text-[#475569]">Correct Key:</span>
                        {['True', 'False'].map((label, idx) => (
                          <label key={label} className="flex items-center gap-1.5 cursor-pointer">
                            <input
                              type="radio"
                              name={`tf-ans-${q.id}`}
                              checked={q.correctOptionIndex === idx}
                              onChange={() =>
                                setQuestions((prev) =>
                                  prev.map((it, i) => (i === qIdx ? { ...it, correctOptionIndex: idx } : it))
                                )
                              }
                            />
                            <span>{label}</span>
                          </label>
                        ))}
                      </div>
                    )}

                    {qType === 'SHORT_ANSWER' && (
                      <input
                        type="text"
                        value={q.correctAnswerText || ''}
                        onChange={(e) =>
                          setQuestions((prev) =>
                            prev.map((it, i) => (i === qIdx ? { ...it, correctAnswerText: e.target.value } : it))
                          )
                        }
                        placeholder="Instructor grading key / expected answer notes (optional)"
                        className="w-full px-2.5 py-1.5 bg-white border border-[#CBD5E1] rounded"
                      />
                    )}

                    <input
                      type="text"
                      value={q.explanation || ''}
                      onChange={(e) =>
                        setQuestions((prev) =>
                          prev.map((it, i) => (i === qIdx ? { ...it, explanation: e.target.value } : it))
                        )
                      }
                      placeholder="Answer explanation shown to students after submission (optional)"
                      className="w-full px-2.5 py-1 bg-white border border-[#CBD5E1] rounded"
                    />
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[#E2E8F0]">
              <button
                type="button"
                disabled={!canSubmitBuilder || saveQuiz.isPending}
                onClick={() => saveQuiz.mutate(false)}
                className="px-4 py-2 text-sm font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] hover:bg-slate-200 rounded-md disabled:opacity-50"
              >
                {editingQuizId ? 'Save as Draft' : 'Save Quiz Draft'}
              </button>
              <button
                type="button"
                disabled={!canSubmitBuilder || saveQuiz.isPending}
                onClick={() => saveQuiz.mutate(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-[#14724E] hover:bg-[#115E40] rounded-md disabled:opacity-50"
              >
                <UploadCloud className="w-4 h-4" aria-hidden="true" />
                <span>{saveQuiz.isPending ? 'Publishing...' : 'Assign & Publish to Class'}</span>
              </button>
            </div>
          </section>

          {/* Quizzes List & Live Submission Tracker */}
          <section className="lg:col-span-6 space-y-4">
            <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-[#16324F]">
                  Course Quizzes ({filteredQuizzes.length}/{ws.quizzes.length})
                </h2>
                <div className="inline-flex border border-[#CBD5E1] rounded-md overflow-hidden" role="group" aria-label="Filter quizzes by status">
                  {(['All', 'Published', 'Draft', 'Archived'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      aria-pressed={quizFilter === st}
                      onClick={() => setQuizFilter(st)}
                      className={`px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                        quizFilter === st ? 'bg-[#16324F] text-white' : 'bg-white text-[#172B3A] hover:bg-[#F5F7FA]'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="search"
                  value={quizSearch}
                  onChange={(e) => setQuizSearch(e.target.value)}
                  aria-label="Search quizzes by title or CLO"
                  placeholder="Search quizzes by title or CLO..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-[#CBD5E1] rounded-md"
                />
              </div>
            </div>

            {ws.quizzes.length === 0 ? (
              <EmptyState
                title="No quizzes yet"
                description="Create a quiz on the left or ask the KIU AI Assistant to generate one."
              />
            ) : filteredQuizzes.length === 0 ? (
              <EmptyState
                title="No quizzes match filter"
                description="Clear your search text or switch status filter to see course quizzes."
                actionLabel="Reset Filter"
                onAction={() => {
                  setQuizFilter('All');
                  setQuizSearch('');
                }}
              />
            ) : (
              filteredQuizzes.map((quiz) => {
                const quizStatus = quiz.status || (quiz.published ? 'Published' : 'Draft');
                const attempts = ws.quizAttempts.filter((a) => a.quizId === quiz.id);
                const attemptedStudentIds = new Set(attempts.map((a) => a.studentId));
                const pendingStudents = ws.roster.filter((r) => !attemptedStudentIds.has(r.studentId));
                const pendingCount = pendingStudents.length;
                const manualPendingCount = attempts.filter((a) => a.gradingState === 'Pending Manual Review').length;
                const trackerOpen = expandedTrackerQuizId === quiz.id;
                const shortQuestions = quiz.questions.filter((q) => (q.type || 'MCQ') === 'SHORT_ANSWER');

                return (
                  <div key={quiz.id} className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                      <div className="min-w-0">
                        <h3 className="text-base font-bold text-[#16324F]">{quiz.title}</h3>
                        <p className="text-xs text-[#475569] mt-0.5">
                          {quiz.questions.length} question(s) ·{' '}
                          <span className="font-mono tabular-nums whitespace-nowrap">
                            {quiz.totalMarks ?? quiz.questions.reduce((s, q) => s + q.points, 0)} marks
                          </span>{' '}
                          · <span className="font-mono whitespace-nowrap">{quiz.timeLimitMinutes} min</span>
                          {quiz.cloCode ? ` · ${quiz.cloCode}` : ''}
                        </p>
                      </div>
                      <StatusLabel
                        label={quizStatus}
                        tone={quizStatus === 'Published' ? 'success' : quizStatus === 'Archived' ? 'neutral' : 'warning'}
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-[#172B3A]">
                      <span>
                        Attempted:{' '}
                        <strong className="font-mono tabular-nums">
                          {attemptedStudentIds.size}/{ws.roster.length}
                        </strong>
                      </span>
                      <span>·</span>
                      <span>
                        Pending Students: <strong className="font-mono tabular-nums">{pendingCount}</strong>
                      </span>
                      {manualPendingCount > 0 && (
                        <>
                          <span>·</span>
                          <span className="text-[#92400E] font-semibold">
                            {manualPendingCount} Short-Answer Review Pending
                          </span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => loadQuizIntoEditor(quiz)}
                        className="px-2.5 py-1.5 text-xs font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded hover:bg-slate-200"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={duplicateQuiz.isPending}
                        onClick={() => duplicateQuiz.mutate(quiz.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded hover:bg-slate-200"
                      >
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Duplicate</span>
                      </button>
                      {quizStatus !== 'Published' && (
                        <button
                          type="button"
                          disabled={patchQuizStatus.isPending}
                          onClick={() => patchQuizStatus.mutate({ quizId: quiz.id, status: 'Published' })}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-white bg-[#14724E] hover:bg-[#115E40] rounded"
                        >
                          <UploadCloud className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Publish to Class</span>
                        </button>
                      )}
                      {quizStatus !== 'Archived' && (
                        <button
                          type="button"
                          disabled={patchQuizStatus.isPending}
                          onClick={() => patchQuizStatus.mutate({ quizId: quiz.id, status: 'Archived' })}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#475569] bg-white border border-[#CBD5E1] rounded hover:bg-slate-100"
                        >
                          <Archive className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Archive</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedTrackerQuizId(trackerOpen ? null : quiz.id)}
                        className="px-2.5 py-1.5 text-xs font-medium text-[#1D5B70] border border-[#256D85]/40 rounded hover:bg-[#F5F7FA]"
                      >
                        {trackerOpen ? 'Hide Submissions' : `Submissions (${attempts.length})`}
                      </button>
                      {attempts.length > 0 && ws.gradeSheet && (
                        <button
                          type="button"
                          disabled={ws.gradeSheet.state !== 'Draft' || syncToGradebook.isPending}
                          onClick={() => syncToGradebook.mutate(quiz.id)}
                          title={
                            ws.gradeSheet.state !== 'Draft'
                              ? `Gradebook is ${ws.gradeSheet.state}; only Draft gradebooks accept direct quiz sync.`
                              : 'Sync best scores (/10) into Draft Gradebook'
                          }
                          className="px-2.5 py-1.5 text-xs font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded disabled:opacity-50"
                        >
                          Sync to Gradebook
                        </button>
                      )}
                    </div>

                    {attempts.length > 0 && ws.gradeSheet && ws.gradeSheet.state !== 'Draft' && (
                      <p className="text-[11px] text-[#92400E]">
                        Gradebook is locked in state <strong>{ws.gradeSheet.state}</strong>; quiz score sync is available only while Draft.
                      </p>
                    )}

                    {trackerOpen && (
                      <div className="pt-3 border-t border-[#E2E8F0] space-y-3">
                        <h4 className="text-xs font-bold text-[#16324F]">Submission Tracker & Manual Grading</h4>
                        {pendingStudents.length > 0 && (
                          <div className="p-2.5 bg-[#F5F7FA] border border-[#E2E8F0] rounded text-xs">
                            <span className="font-semibold text-[#16324F]">Pending Attempt ({pendingStudents.length}): </span>
                            <span className="text-[#475569]">
                              {pendingStudents.map((s) => `${s.displayName} (${s.studentNumber})`).join(', ')}
                            </span>
                          </div>
                        )}
                        {attempts.length === 0 ? (
                          <p className="text-xs text-[#475569]">No student attempts submitted yet.</p>
                        ) : (
                          attempts.map((att) => {
                            const stu = ws.roster.find((r) => r.studentId === att.studentId);
                            return (
                              <div key={att.id} className="p-3 bg-[#F5F7FA] border border-[#E2E8F0] rounded space-y-2 text-xs">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-semibold text-[#16324F]">
                                    {stu?.displayName || att.studentId}{' '}
                                    <span className="font-mono text-[#475569] whitespace-nowrap">({stu?.studentNumber || att.studentId})</span>
                                  </span>
                                  <span className="font-mono font-bold text-[#14724E] whitespace-nowrap">
                                    {att.score}/{att.maxScore} · {att.gradingState || 'Auto-Graded'}
                                  </span>
                                </div>
                                {shortQuestions.length > 0 && (
                                  <div className="space-y-2 pt-1 border-t border-[#E2E8F0]">
                                    {shortQuestions.map((sq) => (
                                      <div key={sq.id} className="bg-white border border-[#E2E8F0] rounded p-2 space-y-1">
                                        <p className="font-medium text-[#16324F]">{sq.prompt}</p>
                                        <p className="text-[#475569]">
                                          Student Answer: {att.textAnswers?.[sq.id] || '(No response entered)'}
                                        </p>
                                        <label className="inline-flex items-center gap-2">
                                          <span>Award Points (max {sq.points}):</span>
                                          <input
                                            type="number"
                                            min={0}
                                            max={sq.points}
                                            step={0.5}
                                            value={manualGradesMap[att.id]?.[sq.id] ?? att.manualScores?.[sq.id] ?? 0}
                                            onChange={(e) => {
                                              const v = Math.min(sq.points, Math.max(0, Number(e.target.value) || 0));
                                              setManualGradesMap((prev) => ({
                                                ...prev,
                                                [att.id]: { ...(prev[att.id] || {}), [sq.id]: v },
                                              }));
                                            }}
                                            className="w-16 px-2 py-0.5 border border-[#CBD5E1] rounded font-mono tabular-nums"
                                          />
                                        </label>
                                      </div>
                                    ))}
                                    <button
                                      type="button"
                                      disabled={gradeAttempt.isPending}
                                      onClick={() =>
                                        gradeAttempt.mutate({
                                          attemptId: att.id,
                                          manualScores: manualGradesMap[att.id] || att.manualScores || {},
                                        })
                                      }
                                      className="px-3 py-1.5 text-xs font-medium text-white bg-[#14724E] hover:bg-[#115E40] rounded"
                                    >
                                      Save Short-Answer Grade
                                    </button>
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </section>
        </div>
      ) : null}
    </AppShell>
  );
};
