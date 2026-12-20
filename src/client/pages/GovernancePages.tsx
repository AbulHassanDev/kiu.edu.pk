import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Search, ShieldCheck } from 'lucide-react';
import type {
  AttendanceCorrectionRequest,
  CloPloMapping,
  Course,
  CourseOffering,
  Department,
  Exam,
  GradeSheet,
  Program,
  ProgramReview,
  QecSurvey,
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
} from '../components/UiPrimitives';
import { useDebouncedValue } from '../hooks/useDebouncedValue';

interface LeadershipOverviewResponse {
  scopedDepartments: Department[];
  offerings: Array<{
    offering: CourseOffering;
    course: Course;
    instructors: string[];
    enrolledCount: number;
    attendancePct: number;
    gradeSheet: GradeSheet | null;
  }>;
  correctionRequests: Array<AttendanceCorrectionRequest & { studentName?: string; requesterName?: string }>;
  pendingGradeSheets: Array<{ gradeSheet: GradeSheet; courseCode?: string; courseTitle?: string }>;
  facultyWorkload: Array<{ staff: { designation: string; staffNumber: string }; displayName: string; coursesCount: number; creditHours: number }>;
  cloMappings: CloPloMapping[];
}

export const AcademicLeadershipPage: React.FC<{ initialView?: 'overview' | 'approvals' | 'workload' }> = ({
  initialView = 'overview',
}) => {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const [corrFilter, setCorrFilter] = useState<'All' | 'Pending'>('All');
  const [sheetFilter, setSheetFilter] = useState<'All' | 'Submitted'>('All');
  const [cloFilter, setCloFilter] = useState<'All' | 'Below Target'>('All');
  const [notice, setNotice] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [sheetConfirm, setSheetConfirm] = useState<{
    id: string;
    courseCode?: string;
    decision: 'Verify' | 'Return';
  } | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['leadership-overview', session?.user.id],
    queryFn: () => apiRequest<LeadershipOverviewResponse>('/academic-leadership/overview'),
  });

  const invalidateLeadershipDeps = () => {
    queryClient.invalidateQueries({ queryKey: ['leadership-overview'] });
    queryClient.invalidateQueries({ queryKey: ['examinations-overview'] });
    queryClient.invalidateQueries({ queryKey: ['faculty-workspace'] });
    queryClient.invalidateQueries({ queryKey: ['student-summary'] });
    queryClient.invalidateQueries({ queryKey: ['vc-executive'] });
  };

  const reviewCorrection = useMutation({
    mutationFn: (input: { id: string; decision: 'Approved' | 'Rejected' }) =>
      apiRequest(`/attendance/correction-requests/${input.id}/review`, {
        method: 'POST',
        body: { decision: input.decision, reviewNote: `HOD ${input.decision.toLowerCase()} request with original record preserved.` },
      }),
    onSuccess: (_res, vars) => {
      setErrMsg(null);
      setNotice(`Attendance correction ${vars.decision.toLowerCase()} and original record preserved.`);
      invalidateLeadershipDeps();
    },
    onError: (err) => {
      setNotice(null);
      setErrMsg(err instanceof Error ? err.message : 'Unable to review correction request.');
    },
  });

  const verifyGradeSheet = useMutation({
    mutationFn: (input: { id: string; decision: 'Verify' | 'Return'; note: string }) =>
      apiRequest(`/grade-sheets/${input.id}/dept-verify`, {
        method: 'POST',
        body: {
          decision: input.decision,
          note: input.note,
        },
      }),
    onSuccess: (_res, vars) => {
      setSheetConfirm(null);
      setErrMsg(null);
      setNotice(
        vars.decision === 'Verify'
          ? 'Grade sheet verified and forwarded to Controller of Examinations.'
          : 'Grade sheet returned to faculty for clarification.'
      );
      invalidateLeadershipDeps();
    },
    onError: (err) => {
      setNotice(null);
      setErrMsg(err instanceof Error ? err.message : 'Unable to process grade sheet verification.');
    },
  });

  const pendingCorrs = data?.correctionRequests.filter((c) => c.status === 'Pending').length ?? 0;
  const submittedSheets = data?.pendingGradeSheets.filter((g) => g.gradeSheet.state === 'Submitted').length ?? 0;

  const visibleCorrections = useMemo(() => {
    const list = data?.correctionRequests || [];
    return corrFilter === 'Pending' ? list.filter((c) => c.status === 'Pending') : list;
  }, [data?.correctionRequests, corrFilter]);

  const visibleSheets = useMemo(() => {
    const list = data?.pendingGradeSheets || [];
    return sheetFilter === 'Submitted' ? list.filter((g) => g.gradeSheet.state === 'Submitted') : list;
  }, [data?.pendingGradeSheets, sheetFilter]);

  const visibleClos = useMemo(() => {
    const list = data?.cloMappings || [];
    return cloFilter === 'Below Target' ? list.filter((m) => m.measuredAttainmentPct < m.targetAttainmentPct) : list;
  }, [data?.cloMappings, cloFilter]);

  return (
    <AppShell
      title={session?.activeAssignment.role === 'DEAN' ? 'Dean Academic Oversight' : 'HOD Department Oversight'}
      subtitle={`Scoped unit access: ${data?.scopedDepartments.map((d) => d.name).join(', ') || 'Loading...'}`}
    >
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}
      {errMsg && <ErrorBanner message={errMsg} onRetry={() => setErrMsg(null)} retryLabel="Dismiss" />}

      {isLoading ? (
        <LoadingRows rows={5} />
      ) : error ? (
        <ErrorBanner message={error instanceof Error ? error.message : 'Unable to load leadership overview.'} onRetry={() => refetch()} />
      ) : data ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard label="Scoped Departments" value={data.scopedDepartments.length} />
            <KpiCard label="Active Course Offerings" value={data.offerings.length} />
            <KpiCard label="Pending Attendance Corrections" value={pendingCorrs} />
            <KpiCard label="Grade Sheets Awaiting Verify" value={submittedSheets} />
          </div>

          {(initialView === 'overview' || initialView === 'approvals') && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
                  <h2 className="text-base font-bold text-[#16324F]">Attendance Correction Queue</h2>
                  <div className="flex items-center gap-1 bg-[#F5F7FA] p-1 rounded border border-[#E2E8F0]" role="group" aria-label="Filter correction queue">
                    {(['All', 'Pending'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setCorrFilter(f)}
                        className={`px-2.5 py-1 text-xs font-medium rounded transition-colors duration-150 whitespace-nowrap ${
                          corrFilter === f ? 'bg-[#16324F] text-white' : 'text-[#475569] hover:text-[#16324F]'
                        }`}
                      >
                        {f === 'Pending' ? `Pending (${pendingCorrs})` : 'All'}
                      </button>
                    ))}
                  </div>
                </div>
                {visibleCorrections.length === 0 ? (
                  <EmptyState
                    title={corrFilter === 'Pending' ? 'No pending corrections' : 'No correction requests'}
                    description="Faculty attendance corrections appear here for review."
                    actionLabel={corrFilter === 'Pending' ? 'Show All History' : undefined}
                    onAction={corrFilter === 'Pending' ? () => setCorrFilter('All') : undefined}
                  />
                ) : (
                  <div className="divide-y divide-[#E2E8F0]">
                    {visibleCorrections.map((cr) => (
                      <div key={cr.id} className="py-3.5 space-y-2 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#16324F]">
                            {cr.studentName} · {cr.priorStatus} → {cr.requestedStatus}
                          </span>
                          <StatusLabel
                            label={cr.status}
                            tone={cr.status === 'Approved' ? 'success' : cr.status === 'Rejected' ? 'error' : 'warning'}
                          />
                        </div>
                        <p className="text-xs text-[#475569]">Requested by {cr.requesterName} · Reason: {cr.reason}</p>
                        {cr.status === 'Pending' && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              disabled={reviewCorrection.isPending}
                              onClick={() => reviewCorrection.mutate({ id: cr.id, decision: 'Approved' })}
                              className="px-3 py-1.5 text-xs font-medium text-white bg-[#14724E] rounded hover:bg-[#115E40] disabled:opacity-50 transition-colors duration-150 whitespace-nowrap"
                            >
                              Approve (Keep Original)
                            </button>
                            <button
                              type="button"
                              disabled={reviewCorrection.isPending}
                              onClick={() => reviewCorrection.mutate({ id: cr.id, decision: 'Rejected' })}
                              className="px-3 py-1.5 text-xs font-medium text-[#C0392B] bg-[#F5F7FA] border border-[#CBD5E1] rounded disabled:opacity-50 transition-colors duration-150 whitespace-nowrap"
                            >
                              Reject
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
                  <h2 className="text-base font-bold text-[#16324F]">Department Gradebook Verification Queue</h2>
                  <div className="flex items-center gap-1 bg-[#F5F7FA] p-1 rounded border border-[#E2E8F0]" role="group" aria-label="Filter gradebook queue">
                    {(['All', 'Submitted'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setSheetFilter(f)}
                        className={`px-2.5 py-1 text-xs font-medium rounded transition-colors duration-150 whitespace-nowrap ${
                          sheetFilter === f ? 'bg-[#16324F] text-white' : 'text-[#475569] hover:text-[#16324F]'
                        }`}
                      >
                        {f === 'Submitted' ? `Pending Verify (${submittedSheets})` : 'All'}
                      </button>
                    ))}
                  </div>
                </div>
                {visibleSheets.length === 0 ? (
                  <EmptyState
                    title={sheetFilter === 'Submitted' ? 'No grade sheets awaiting verification' : 'No grade sheets in queue'}
                    description="Submitted faculty gradebooks appear here for department verification."
                    actionLabel={sheetFilter === 'Submitted' ? 'Show All Sheets' : undefined}
                    onAction={sheetFilter === 'Submitted' ? () => setSheetFilter('All') : undefined}
                  />
                ) : (
                  <div className="divide-y divide-[#E2E8F0]">
                    {visibleSheets.map((item) => (
                      <div key={item.gradeSheet.id} className="py-3.5 space-y-2 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#16324F]">
                            {item.courseCode} · {item.courseTitle}
                          </span>
                          <StatusLabel
                            label={item.gradeSheet.state}
                            tone={item.gradeSheet.state === 'Published' ? 'success' : item.gradeSheet.state === 'Submitted' ? 'warning' : 'info'}
                          />
                        </div>
                        <p className="text-xs text-[#475569] font-mono tabular-nums">
                          {item.gradeSheet.entries.length} student entries · Updated {new Date(item.gradeSheet.updatedAt).toLocaleDateString()}
                        </p>
                        {item.gradeSheet.state === 'Submitted' && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              disabled={verifyGradeSheet.isPending}
                              onClick={() =>
                                setSheetConfirm({
                                  id: item.gradeSheet.id,
                                  courseCode: item.courseCode,
                                  decision: 'Verify',
                                })
                              }
                              className="px-3 py-1.5 text-xs font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded disabled:opacity-50 transition-colors duration-150 whitespace-nowrap"
                            >
                              Verify & Forward to Controller
                            </button>
                            <button
                              type="button"
                              disabled={verifyGradeSheet.isPending}
                              onClick={() =>
                                setSheetConfirm({
                                  id: item.gradeSheet.id,
                                  courseCode: item.courseCode,
                                  decision: 'Return',
                                })
                              }
                              className="px-3 py-1.5 text-xs font-medium text-[#C0392B] border border-[#CBD5E1] rounded disabled:opacity-50 transition-colors duration-150 whitespace-nowrap"
                            >
                              Return to Faculty
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {initialView === 'overview' && (
            <section className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                <h2 className="text-base font-bold text-[#16324F]">Scoped Course Offerings Health</h2>
                <span className="text-xs font-mono tabular-nums text-[#475569]">{data.offerings.length} offerings</span>
              </div>
              {data.offerings.length === 0 ? (
                <EmptyState title="No active offerings" description="Scoped department course offerings will appear here." />
              ) : (
                <>
                  <div className="md:hidden space-y-3">
                    {data.offerings.map((item) => {
                      const pct = Math.min(100, Math.max(0, Math.round(item.attendancePct)));
                      return (
                        <div key={item.offering.id} className="border border-[#E2E8F0] rounded-lg p-4 space-y-2 text-sm">
                          <div className="flex items-start justify-between gap-2">
                            <p className="font-semibold text-[#16324F]">
                              {item.course.courseCode} · {item.course.title}
                            </p>
                            <StatusLabel
                              label={item.gradeSheet?.state || 'Not Started'}
                              tone={item.gradeSheet?.state === 'Published' ? 'success' : item.gradeSheet?.state === 'Submitted' ? 'warning' : 'info'}
                            />
                          </div>
                          <p className="text-xs text-[#475569]">
                            {item.instructors.join(', ') || 'Assigned Faculty'} · {item.enrolledCount} enrolled
                          </p>
                          <div className="space-y-1">
                            <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                              <span className="text-[#475569]">Avg Attendance</span>
                              <span className={pct >= 75 ? 'text-[#14724E] font-semibold' : 'text-[#C0392B] font-semibold'}>{pct}%</span>
                            </div>
                            <div className="w-full h-1.5 bg-[#E2E8F0] rounded-sm overflow-hidden">
                              <div className={`h-full ${pct >= 75 ? 'bg-[#14724E]' : 'bg-[#C0392B]'}`} style={{ width: `${pct}%` }} />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] text-xs text-[#475569]">
                          <th className="py-2 pr-4">Course</th>
                          <th className="py-2 pr-4">Faculty</th>
                          <th className="py-2 pr-4 text-right">Enrolled</th>
                          <th className="py-2 pr-4">Avg Attendance</th>
                          <th className="py-2 text-right">Gradebook State</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {data.offerings.map((item) => {
                          const pct = Math.min(100, Math.max(0, Math.round(item.attendancePct)));
                          return (
                            <tr key={item.offering.id} className="hover:bg-[#F5F7FA]/60">
                              <td className="py-2.5 pr-4 font-semibold text-[#16324F]">
                                {item.course.courseCode} · {item.course.title}
                              </td>
                              <td className="py-2.5 pr-4 text-xs text-[#475569]">
                                {item.instructors.join(', ') || 'Assigned Faculty'}
                              </td>
                              <td className="py-2.5 pr-4 text-right font-mono tabular-nums">{item.enrolledCount}</td>
                              <td className="py-2.5 pr-4">
                                <div className="flex items-center gap-2">
                                  <div className="w-20 h-1.5 bg-[#E2E8F0] rounded-sm overflow-hidden shrink-0">
                                    <div className={`h-full ${pct >= 75 ? 'bg-[#14724E]' : 'bg-[#C0392B]'}`} style={{ width: `${pct}%` }} />
                                  </div>
                                  <span className="font-mono text-xs tabular-nums whitespace-nowrap">{pct}%</span>
                                </div>
                              </td>
                              <td className="py-2.5 text-right whitespace-nowrap">
                                <StatusLabel
                                  label={item.gradeSheet?.state || 'Not Started'}
                                  tone={item.gradeSheet?.state === 'Published' ? 'success' : item.gradeSheet?.state === 'Submitted' ? 'warning' : 'info'}
                                />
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
          )}

          {(initialView === 'overview' || initialView === 'workload') && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white border border-[#E2E8F0] rounded-lg p-6">
                <h2 className="text-base font-bold text-[#16324F] pb-3 border-b border-[#E2E8F0]">Faculty Teaching Workload</h2>
                <div className="md:hidden divide-y divide-[#E2E8F0] mt-2">
                  {data.facultyWorkload.map((fw) => (
                    <div key={fw.staff.staffNumber} className="py-3 flex items-center justify-between gap-2 text-sm">
                      <div>
                        <p className="font-semibold text-[#16324F]">{fw.displayName}</p>
                        <p className="text-xs text-[#475569]">{fw.staff.designation}</p>
                      </div>
                      <span className="font-mono text-xs tabular-nums whitespace-nowrap">
                        {fw.coursesCount} courses · {fw.creditHours} Cr
                      </span>
                    </div>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-sm mt-3">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] text-xs text-[#475569]">
                        <th className="py-2 pr-3">Faculty Member</th>
                        <th className="py-2 pr-3">Designation</th>
                        <th className="py-2 pr-3 text-right">Offerings</th>
                        <th className="py-2 text-right">Credit Hrs</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0]">
                      {data.facultyWorkload.map((fw) => (
                        <tr key={fw.staff.staffNumber}>
                          <td className="py-2.5 pr-3 font-medium text-[#16324F]">{fw.displayName}</td>
                          <td className="py-2.5 pr-3 text-[#475569]">{fw.staff.designation}</td>
                          <td className="py-2.5 pr-3 text-right font-mono tabular-nums">{fw.coursesCount}</td>
                          <td className="py-2.5 text-right font-mono tabular-nums">{fw.creditHours}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>

              <section className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                  <h2 className="text-base font-bold text-[#16324F]">CLO / PLO Outcome Summary</h2>
                  <div className="flex items-center gap-1 bg-[#F5F7FA] p-1 rounded border border-[#E2E8F0]" role="group" aria-label="Filter CLO outcomes">
                    {(['All', 'Below Target'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setCloFilter(f)}
                        className={`px-2.5 py-1 text-xs font-medium rounded transition-colors duration-150 whitespace-nowrap ${
                          cloFilter === f ? 'bg-[#16324F] text-white' : 'text-[#475569] hover:text-[#16324F]'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>
                {visibleClos.length === 0 ? (
                  <EmptyState title="All outcomes meet target" description="No CLO/PLO mappings are below target threshold." />
                ) : (
                  <div className="divide-y divide-[#E2E8F0]">
                    {visibleClos.map((m) => {
                      const met = m.measuredAttainmentPct >= m.targetAttainmentPct;
                      return (
                        <div key={m.id} className="py-3 space-y-1.5 text-sm">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="font-semibold text-[#16324F]">{m.cloCode} → {m.ploCode}</p>
                              <p className="text-xs text-[#475569]">{m.evidenceTitle}</p>
                            </div>
                            <span className={`font-mono tabular-nums text-xs font-semibold whitespace-nowrap ${met ? 'text-[#14724E]' : 'text-[#B45309]'}`}>
                              {m.measuredAttainmentPct}% / {m.targetAttainmentPct}%
                            </span>
                          </div>
                          <div className="w-full h-1.5 bg-[#E2E8F0] rounded-sm overflow-hidden">
                            <div
                              className={`h-full ${met ? 'bg-[#14724E]' : 'bg-[#D5A441]'}`}
                              style={{ width: `${Math.min(100, Math.max(0, m.measuredAttainmentPct))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(sheetConfirm)}
        title={sheetConfirm?.decision === 'Verify' ? 'Verify & Forward Grade Sheet' : 'Return Grade Sheet to Faculty'}
        description={
          sheetConfirm?.decision === 'Verify'
            ? `Forward ${sheetConfirm.courseCode || sheetConfirm.id} grade sheet to the Controller of Examinations for final validation and publication.`
            : `Return ${sheetConfirm?.courseCode || sheetConfirm?.id} grade sheet back to Draft state for faculty correction.`
        }
        confirmLabel={sheetConfirm?.decision === 'Verify' ? 'Verify & Forward' : 'Return to Faculty'}
        tone={sheetConfirm?.decision === 'Verify' ? 'primary' : 'danger'}
        reasonLabel="Department Review Note"
        requireReasonMinLen={5}
        initialReason={
          sheetConfirm?.decision === 'Verify'
            ? 'Department verified marks and attendance compliance.'
            : 'Returned to faculty for mark reconciliation.'
        }
        busy={verifyGradeSheet.isPending}
        onCancel={() => setSheetConfirm(null)}
        onConfirm={(note) => {
          if (!sheetConfirm) return;
          verifyGradeSheet.mutate({ id: sheetConfirm.id, decision: sheetConfirm.decision, note });
        }}
      />
    </AppShell>
  );
};

interface ExamOverviewResponse {
  exams: Exam[];
  gradeSheets: Array<{ gradeSheet: GradeSheet; course: Course; departmentName: string }>;
  eligibilityList: Array<{
    enrollmentId: string;
    studentNumber: string;
    studentName: string;
    courseCode: string;
    attendancePct: number;
    feeCleared: boolean;
    eligible: boolean;
  }>;
  publishedResultsCount: number;
}

export const ControllerExaminationsPage: React.FC<{ initialView?: 'calendar' | 'results' }> = ({
  initialView = 'calendar',
}) => {
  const queryClient = useQueryClient();
  const [offeringId, setOfferingId] = useState('OFF-CS301-FA26');
  const [examType, setExamType] = useState<'Final' | 'Midterm'>('Final');
  const [examDate, setExamDate] = useState('2027-01-14');
  const [startTime, setStartTime] = useState('09:30 AM');
  const [room, setRoom] = useState('Main Exam Hall C');
  const [sheetFilter, setSheetFilter] = useState<'All' | 'Pending Action' | 'Published' | 'Draft'>('All');
  const [eligFilter, setEligFilter] = useState<'All' | 'Eligible' | 'Hold'>('All');
  const [eligSearch, setEligSearch] = useState('');
  const debouncedEligSearch = useDebouncedValue(eligSearch, 250);
  const [notice, setNotice] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [publishConfirm, setPublishConfirm] = useState<{
    sheetId: string;
    courseLabel: string;
    recordsCount: number;
  } | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['examinations-overview'],
    queryFn: () => apiRequest<ExamOverviewResponse>('/examinations/overview'),
  });

  const invalidateExamDeps = () => {
    queryClient.invalidateQueries({ queryKey: ['examinations-overview'] });
    queryClient.invalidateQueries({ queryKey: ['student-summary'] });
    queryClient.invalidateQueries({ queryKey: ['leadership-overview'] });
    queryClient.invalidateQueries({ queryKey: ['faculty-overview'] });
    queryClient.invalidateQueries({ queryKey: ['vc-executive'] });
    queryClient.invalidateQueries({ queryKey: ['audit-events'] });
  };

  const scheduleExam = useMutation({
    mutationFn: () =>
      apiRequest('/exams', {
        method: 'POST',
        body: { offeringId, examType, examDate, startTime, room, invigilator: 'Controller Nominee (Demo)' },
      }),
    onSuccess: () => {
      setErrMsg(null);
      setNotice(`${examType} exam slot scheduled in ${room} on ${examDate} at ${startTime}.`);
      invalidateExamDeps();
    },
    onError: (err) => {
      setNotice(null);
      setErrMsg(err instanceof Error ? err.message : 'Unable to schedule exam slot.');
    },
  });

  const validateSheet = useMutation({
    mutationFn: (sheetId: string) =>
      apiRequest(`/results/${sheetId}/validate`, {
        method: 'POST',
        body: { note: 'Controller Exam Office validated marks calculation and attendance eligibility.' },
      }),
    onSuccess: () => {
      setErrMsg(null);
      setNotice('Grade sheet validated/approved by Exam Office.');
      invalidateExamDeps();
    },
    onError: (err) => {
      setNotice(null);
      setErrMsg(err instanceof Error ? err.message : 'Unable to validate grade sheet.');
    },
  });

  const publishResults = useMutation({
    mutationFn: (input: { sheetId: string; note: string }) =>
      apiRequest(`/results/${input.sheetId}/publish`, {
        method: 'POST',
        body: { note: input.note },
      }),
    onSuccess: () => {
      setPublishConfirm(null);
      setErrMsg(null);
      setNotice('Official results published and locked immutable. Student notifications dispatched.');
      invalidateExamDeps();
    },
    onError: (err) => {
      setNotice(null);
      setErrMsg(err instanceof Error ? err.message : 'Unable to publish official results.');
    },
  });

  const filteredGradeSheets = useMemo(() => {
    const list = data?.gradeSheets || [];
    if (sheetFilter === 'Pending Action') {
      return list.filter((g) => g.gradeSheet.state !== 'Published' && g.gradeSheet.state !== 'Draft');
    }
    if (sheetFilter === 'Published') return list.filter((g) => g.gradeSheet.state === 'Published');
    if (sheetFilter === 'Draft') return list.filter((g) => g.gradeSheet.state === 'Draft');
    return list;
  }, [data?.gradeSheets, sheetFilter]);

  const filteredEligibility = useMemo(() => {
    const list = data?.eligibilityList || [];
    const term = debouncedEligSearch.trim().toLowerCase();
    return list.filter((el) => {
      if (eligFilter === 'Eligible' && !el.eligible) return false;
      if (eligFilter === 'Hold' && el.eligible) return false;
      if (!term) return true;
      return (
        el.studentNumber.toLowerCase().includes(term) ||
        el.studentName.toLowerCase().includes(term) ||
        el.courseCode.toLowerCase().includes(term)
      );
    });
  }, [data?.eligibilityList, debouncedEligSearch, eligFilter]);

  return (
    <AppShell
      title="Controller of Examinations"
      subtitle="Exam schedules, eligibility verification, marks moderation, and authoritative result publication"
    >
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}
      {errMsg && <ErrorBanner message={errMsg} onRetry={() => setErrMsg(null)} retryLabel="Dismiss" />}

      {isLoading ? (
        <LoadingRows rows={5} />
      ) : error ? (
        <ErrorBanner message="Unable to load examinations console." onRetry={() => refetch()} />
      ) : data ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <KpiCard label="Scheduled Exams" value={data.exams.length} detail="Fall 2026 Examination Cycle" />
            <KpiCard
              label="Sheets Pending Controller Action"
              value={data.gradeSheets.filter((g) => g.gradeSheet.state !== 'Published' && g.gradeSheet.state !== 'Draft').length}
            />
            <KpiCard label="Published Student Results" value={data.publishedResultsCount} detail="Immutable once published" />
          </div>

          {(initialView === 'results' || initialView === 'calendar') && (
            <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
                <div className="flex items-center gap-2 text-[#16324F]">
                  <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                  <h2 className="text-lg font-bold">Grade Validation & Result Publication Queue</h2>
                </div>
                <div className="flex flex-wrap items-center gap-1 bg-[#F5F7FA] p-1 rounded border border-[#E2E8F0]" role="group" aria-label="Filter grade validation queue">
                  {(['All', 'Pending Action', 'Published', 'Draft'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setSheetFilter(f)}
                      className={`px-2.5 py-1 text-xs font-medium rounded transition-colors duration-150 whitespace-nowrap ${
                        sheetFilter === f ? 'bg-[#16324F] text-white' : 'text-[#475569] hover:text-[#16324F]'
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
              {filteredGradeSheets.length === 0 ? (
                <EmptyState
                  title="No grade sheets match filter"
                  description="Course grade sheets appear here as faculty submit them."
                  actionLabel={sheetFilter !== 'All' ? 'Show All Sheets' : undefined}
                  onAction={sheetFilter !== 'All' ? () => setSheetFilter('All') : undefined}
                />
              ) : (
                <>
                  <div className="md:hidden space-y-3">
                    {filteredGradeSheets.map((item) => {
                      const gs = item.gradeSheet;
                      const courseLabel = `${item.course?.courseCode || ''} · ${item.course?.title || ''}`;
                      return (
                        <div key={gs.id} className="border border-[#E2E8F0] rounded-lg p-4 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-semibold text-[#16324F] text-sm">{courseLabel}</p>
                              <p className="text-xs text-[#475569]">{item.departmentName} · {gs.entries.length} records</p>
                            </div>
                            <StatusLabel
                              label={gs.state}
                              tone={gs.state === 'Published' ? 'success' : gs.state === 'Draft' ? 'neutral' : 'warning'}
                            />
                          </div>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            {(gs.state === 'Department reviewed' || gs.state === 'Exam validated') && (
                              <button
                                type="button"
                                disabled={validateSheet.isPending}
                                onClick={() => validateSheet.mutate(gs.id)}
                                className="px-3 py-1.5 text-xs font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded"
                              >
                                {gs.state === 'Department reviewed' ? 'Validate Marks' : 'Mark Approved'}
                              </button>
                            )}
                            {(gs.state === 'Department reviewed' || gs.state === 'Exam validated' || gs.state === 'Approved') && (
                              <button
                                type="button"
                                disabled={publishResults.isPending}
                                onClick={() =>
                                  setPublishConfirm({
                                    sheetId: gs.id,
                                    courseLabel,
                                    recordsCount: gs.entries.length,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#14724E] rounded"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Publish Official Result</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] text-xs text-[#475569]">
                          <th className="py-2 pr-4">Course & Dept</th>
                          <th className="py-2 pr-4 text-right">Records</th>
                          <th className="py-2 pr-4">State</th>
                          <th className="py-2 text-right">Controller Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {filteredGradeSheets.map((item) => {
                          const gs = item.gradeSheet;
                          const courseLabel = `${item.course?.courseCode || ''} · ${item.course?.title || ''}`;
                          return (
                            <tr key={gs.id}>
                              <td className="py-3 pr-4">
                                <p className="font-semibold text-[#16324F]">{courseLabel}</p>
                                <p className="text-xs text-[#475569]">{item.departmentName}</p>
                              </td>
                              <td className="py-3 pr-4 text-right font-mono tabular-nums">{gs.entries.length}</td>
                              <td className="py-3 pr-4">
                                <StatusLabel
                                  label={gs.state}
                                  tone={gs.state === 'Published' ? 'success' : gs.state === 'Draft' ? 'neutral' : 'warning'}
                                />
                              </td>
                              <td className="py-3 text-right space-x-2 whitespace-nowrap">
                                {(gs.state === 'Department reviewed' || gs.state === 'Exam validated') && (
                                  <button
                                    type="button"
                                    disabled={validateSheet.isPending}
                                    onClick={() => validateSheet.mutate(gs.id)}
                                    className="px-3 py-1.5 text-xs font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded hover:bg-slate-200 disabled:opacity-50"
                                  >
                                    {gs.state === 'Department reviewed' ? 'Validate Marks' : 'Mark Approved'}
                                  </button>
                                )}
                                {(gs.state === 'Department reviewed' || gs.state === 'Exam validated' || gs.state === 'Approved') && (
                                  <button
                                    type="button"
                                    disabled={publishResults.isPending}
                                    onClick={() =>
                                      setPublishConfirm({
                                        sheetId: gs.id,
                                        courseLabel,
                                        recordsCount: gs.entries.length,
                                      })
                                    }
                                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-[#14724E] hover:bg-[#115E40] rounded disabled:opacity-50"
                                  >
                                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Publish Official Result</span>
                                  </button>
                                )}
                                {gs.state === 'Published' && (
                                  <span className="text-xs font-mono text-[#475569]">Locked & Published</span>
                                )}
                                {(gs.state === 'Draft' || gs.state === 'Submitted') && (
                                  <span className="text-xs text-[#475569]">Awaiting Faculty/HOD</span>
                                )}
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
          )}

          {initialView === 'calendar' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
                <h2 className="text-base font-bold text-[#16324F]">Exam Calendar & Room Allocation</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
                  <select
                    aria-label="Course offering for exam slot"
                    value={offeringId}
                    onChange={(e) => setOfferingId(e.target.value)}
                    className="px-2.5 py-2 text-xs border border-[#CBD5E1] rounded"
                  >
                    <option value="OFF-CS301-FA26">CS-301</option>
                    <option value="OFF-CS305-FA26">CS-305</option>
                    <option value="OFF-SE302-FA26">SE-302</option>
                    <option value="OFF-BBA204-FA26">BBA-204</option>
                  </select>
                  <select
                    aria-label="Exam type"
                    value={examType}
                    onChange={(e) => setExamType(e.target.value as 'Final' | 'Midterm')}
                    className="px-2.5 py-2 text-xs border border-[#CBD5E1] rounded"
                  >
                    <option value="Final">Final</option>
                    <option value="Midterm">Midterm</option>
                  </select>
                  <input
                    type="date"
                    aria-label="Exam date"
                    value={examDate}
                    onChange={(e) => setExamDate(e.target.value)}
                    className="px-2.5 py-2 text-xs border border-[#CBD5E1] rounded font-mono"
                  />
                  <select
                    aria-label="Exam start time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="px-2.5 py-2 text-xs border border-[#CBD5E1] rounded font-mono"
                  >
                    <option value="09:30 AM">09:30 AM</option>
                    <option value="01:30 PM">01:30 PM</option>
                    <option value="04:00 PM">04:00 PM</option>
                  </select>
                  <input
                    type="text"
                    aria-label="Exam venue room"
                    value={room}
                    onChange={(e) => setRoom(e.target.value)}
                    placeholder="Exam room"
                    className="px-2.5 py-2 text-xs border border-[#CBD5E1] rounded"
                  />
                </div>
                <button
                  type="button"
                  disabled={!room.trim() || scheduleExam.isPending}
                  onClick={() => scheduleExam.mutate()}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded disabled:opacity-50 transition-colors duration-150 whitespace-nowrap"
                >
                  {scheduleExam.isPending ? 'Scheduling...' : 'Add Exam Slot'}
                </button>
                <div className="divide-y divide-[#E2E8F0]">
                  {data.exams.map((ex) => (
                    <div key={ex.id} className="py-2.5 text-sm flex flex-wrap items-center justify-between gap-2">
                      <span>
                        <strong>{ex.courseCode}</strong> ({ex.examType}) · {ex.room}
                      </span>
                      <span className="font-mono text-xs text-[#475569] whitespace-nowrap">{ex.examDate} {ex.startTime}</span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                  <h2 className="text-base font-bold text-[#16324F]">
                    Student Eligibility (Att &ge;75% &amp; Fee Cleared)
                  </h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1 bg-[#F5F7FA] p-1 rounded border border-[#E2E8F0]" role="group" aria-label="Filter eligibility status">
                      {(['All', 'Eligible', 'Hold'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setEligFilter(f)}
                          className={`px-2 py-0.5 text-xs font-medium rounded transition-colors duration-150 whitespace-nowrap ${
                            eligFilter === f ? 'bg-[#16324F] text-white' : 'text-[#475569] hover:text-[#16324F]'
                          }`}
                        >
                          {f}
                        </button>
                      ))}
                    </div>
                    <div className="relative min-w-[160px]">
                      <Search className="w-3.5 h-3.5 text-[#475569] absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                      <input
                        type="search"
                        value={eligSearch}
                        onChange={(e) => setEligSearch(e.target.value)}
                        aria-label="Filter eligibility by student or course"
                        placeholder="Filter student / course..."
                        className="w-full pl-8 pr-2.5 py-1 text-xs border border-[#CBD5E1] rounded"
                      />
                    </div>
                  </div>
                </div>
                {filteredEligibility.length === 0 ? (
                  <EmptyState
                    title="No matching eligibility records"
                    description="Clear the search or status filter to view student exam eligibility."
                    actionLabel="Reset Filter"
                    onAction={() => {
                      setEligSearch('');
                      setEligFilter('All');
                    }}
                  />
                ) : (
                  <>
                    <div className="md:hidden space-y-2.5">
                      {filteredEligibility.map((el) => (
                        <div key={el.enrollmentId} className="border border-[#E2E8F0] rounded p-3 text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-semibold text-[#16324F]">{el.studentNumber} · {el.courseCode}</span>
                            <StatusLabel label={el.eligible ? 'Eligible' : 'Hold'} tone={el.eligible ? 'success' : 'error'} />
                          </div>
                          <p className="font-mono text-[#475569]">
                            Att: {el.attendancePct}% · Fee: {el.feeCleared ? 'Cleared' : 'Pending'}
                          </p>
                        </div>
                      ))}
                    </div>
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#E2E8F0] text-[#475569]">
                            <th className="py-2">Student</th>
                            <th className="py-2">Course</th>
                            <th className="py-2 text-right">Att %</th>
                            <th className="py-2">Fee</th>
                            <th className="py-2">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0]">
                          {filteredEligibility.map((el) => (
                            <tr key={el.enrollmentId}>
                              <td className="py-2 font-medium">{el.studentNumber}</td>
                              <td className="py-2 font-mono">{el.courseCode}</td>
                              <td className="py-2 text-right font-mono tabular-nums">{el.attendancePct}%</td>
                              <td className="py-2">{el.feeCleared ? 'Cleared' : 'Pending'}</td>
                              <td className="py-2">
                                <StatusLabel label={el.eligible ? 'Eligible' : 'Hold'} tone={el.eligible ? 'success' : 'error'} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>
            </div>
          )}
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(publishConfirm)}
        title="Publish Official Examination Result"
        description={
          publishConfirm
            ? `Publishing ${publishConfirm.courseLabel} (${publishConfirm.recordsCount} student records) releases official grades to students and permanently locks this grade sheet as immutable.`
            : ''
        }
        confirmLabel="Publish & Lock Results"
        tone="warning"
        reasonLabel="Controller Authorization Note"
        requireReasonMinLen={5}
        initialReason="Official Controller publication — results locked immutable."
        busy={publishResults.isPending}
        onCancel={() => setPublishConfirm(null)}
        onConfirm={(note) => {
          if (!publishConfirm) return;
          publishResults.mutate({ sheetId: publishConfirm.sheetId, note });
        }}
      />
    </AppShell>
  );
};

interface QecOverviewResponse {
  surveys: QecSurvey[];
  cloPloMappings: CloPloMapping[];
  programReviews: ProgramReview[];
  programs: Program[];
  courses: Course[];
  offerings: CourseOffering[];
}

export const QecWorkspacePage: React.FC<{ initialView?: 'surveys' | 'reviews' }> = ({ initialView = 'surveys' }) => {
  const queryClient = useQueryClient();
  const [surveyTitle, setSurveyTitle] = useState('');
  const [surveyComment, setSurveyComment] = useState('');
  const [offeringId, setOfferingId] = useState('OFF-CS301-FA26');
  const [cloFilter, setCloFilter] = useState<'All' | 'Below Target'>('All');
  const [reviewFilter, setReviewFilter] = useState<'All' | ProgramReview['status']>('All');
  const [notice, setNotice] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['qec-overview'],
    queryFn: () => apiRequest<QecOverviewResponse>('/qec/overview'),
  });

  const createSurvey = useMutation({
    mutationFn: () =>
      apiRequest('/qec/surveys', {
        method: 'POST',
        body: { offeringId, title: surveyTitle, summaryComment: surveyComment },
      }),
    onSuccess: () => {
      setErrMsg(null);
      setNotice(`Launched QEC evaluation survey "${surveyTitle.trim()}".`);
      setSurveyTitle('');
      setSurveyComment('');
      queryClient.invalidateQueries({ queryKey: ['qec-overview'] });
    },
    onError: (err) => {
      setNotice(null);
      setErrMsg(err instanceof Error ? err.message : 'Unable to launch survey.');
    },
  });

  const updateReviewStatus = useMutation({
    mutationFn: (input: { id: string; status: ProgramReview['status'] }) =>
      apiRequest(`/qec/program-reviews/${input.id}`, {
        method: 'PATCH',
        body: { status: input.status },
      }),
    onSuccess: (_res, vars) => {
      setErrMsg(null);
      setNotice(`Program review action plan updated to "${vars.status}".`);
      queryClient.invalidateQueries({ queryKey: ['qec-overview'] });
    },
    onError: (err) => {
      setNotice(null);
      setErrMsg(err instanceof Error ? err.message : 'Unable to update review plan.');
    },
  });

  const avgRating = useMemo(() => {
    const list = data?.surveys || [];
    if (list.length === 0) return '—';
    const avg = list.reduce((s, x) => s + x.avgRatingOutOf5, 0) / list.length;
    return `${avg.toFixed(1)} / 5.0`;
  }, [data?.surveys]);

  const cloTargetsMetCount = useMemo(() => {
    const list = data?.cloPloMappings || [];
    return list.filter((m) => m.measuredAttainmentPct >= m.targetAttainmentPct).length;
  }, [data?.cloPloMappings]);

  const openSarCount = useMemo(() => {
    return (data?.programReviews || []).filter((r) => r.status !== 'Completed').length;
  }, [data?.programReviews]);

  const filteredClos = useMemo(() => {
    const list = data?.cloPloMappings || [];
    return cloFilter === 'Below Target' ? list.filter((m) => m.measuredAttainmentPct < m.targetAttainmentPct) : list;
  }, [data?.cloPloMappings, cloFilter]);

  const filteredReviews = useMemo(() => {
    const list = data?.programReviews || [];
    return reviewFilter === 'All' ? list : list.filter((r) => r.status === reviewFilter);
  }, [data?.programReviews, reviewFilter]);

  return (
    <AppShell
      title="Quality Enhancement Cell (QEC)"
      subtitle="Anonymized course evaluations, CLO/PLO attainment evidence, and Self-Assessment Report (SAR) action plans"
    >
      {notice && <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />}
      {errMsg && <ErrorBanner message={errMsg} onRetry={() => setErrMsg(null)} retryLabel="Dismiss" />}

      {isLoading ? (
        <LoadingRows rows={4} />
      ) : error ? (
        <ErrorBanner message="Unable to load QEC workspace." onRetry={() => refetch()} />
      ) : data ? (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <KpiCard label="Active Surveys" value={data.surveys.length} detail="Aggregate anonymized responses" />
            <KpiCard label="Avg Evaluation Score" value={avgRating} detail="Across evaluated courses" />
            <KpiCard
              label="CLO Targets Met"
              value={`${cloTargetsMetCount}/${data.cloPloMappings.length}`}
              detail="HEC OBE threshold verification"
            />
            <KpiCard label="Open SAR Action Plans" value={openSarCount} detail="Planned or In Progress" />
          </div>

          {(initialView === 'surveys' || initialView === 'reviews') && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <section className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
                <h2 className="text-base font-bold text-[#16324F]">Course Evaluation Surveys (Aggregate Only)</h2>
                <div className="space-y-2 pb-4 border-b border-[#E2E8F0]">
                  <select
                    aria-label="Select offering for survey"
                    value={offeringId}
                    onChange={(e) => setOfferingId(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
                  >
                    {data.offerings.map((o) => {
                      const course = data.courses.find((c) => c.id === o.courseId);
                      return (
                        <option key={o.id} value={o.id}>
                          {course ? `${course.courseCode} — ${course.title}` : o.id}
                        </option>
                      );
                    })}
                  </select>
                  <input
                    type="text"
                    aria-label="Survey title"
                    value={surveyTitle}
                    onChange={(e) => setSurveyTitle(e.target.value)}
                    placeholder="Survey title (min 4 chars)"
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
                  />
                  <input
                    type="text"
                    aria-label="Survey evaluation focus"
                    value={surveyComment}
                    onChange={(e) => setSurveyComment(e.target.value)}
                    placeholder="Evaluation focus or rubric notes (min 4 chars)"
                    className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
                  />
                  <button
                    type="button"
                    disabled={surveyTitle.trim().length < 4 || surveyComment.trim().length < 4 || createSurvey.isPending}
                    onClick={() => createSurvey.mutate()}
                    className="px-4 py-2 text-sm font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md disabled:opacity-50 transition-colors duration-150 whitespace-nowrap"
                  >
                    {createSurvey.isPending ? 'Launching...' : 'Launch QEC Survey'}
                  </button>
                </div>

                {data.surveys.length === 0 ? (
                  <EmptyState title="No surveys launched" description="Create an aggregate course evaluation survey above." />
                ) : (
                  <div className="divide-y divide-[#E2E8F0]">
                    {data.surveys.map((s) => (
                      <div key={s.id} className="py-3 text-sm">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-[#16324F]">{s.title}</span>
                          <span className="font-mono text-xs font-semibold text-[#14724E] whitespace-nowrap">
                            {s.avgRatingOutOf5.toFixed(1)} / 5.0 ({s.responseCount} responses)
                          </span>
                        </div>
                        <p className="text-xs text-[#475569] mt-1">{s.summaryComment}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
                  <h2 className="text-base font-bold text-[#16324F]">CLO / PLO Accreditation Evidence</h2>
                  <div className="flex items-center gap-1 bg-[#F5F7FA] p-1 rounded border border-[#E2E8F0]" role="group" aria-label="Filter CLO attainment">
                    {(['All', 'Below Target'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setCloFilter(f)}
                        className={`px-2.5 py-1 text-xs font-medium rounded transition-colors duration-150 whitespace-nowrap ${
                          cloFilter === f ? 'bg-[#16324F] text-white' : 'text-[#475569] hover:text-[#16324F]'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                </div>
                {filteredClos.length === 0 ? (
                  <EmptyState title="All CLO targets met" description="Every tracked CLO meets or exceeds its accreditation target." />
                ) : (
                  <div className="divide-y divide-[#E2E8F0]">
                    {filteredClos.map((m) => {
                      const met = m.measuredAttainmentPct >= m.targetAttainmentPct;
                      return (
                        <div key={m.id} className="py-3 text-sm space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[#16324F]">{m.cloCode} → {m.ploCode}</span>
                            <StatusLabel
                              label={`${m.measuredAttainmentPct}% (Target ${m.targetAttainmentPct}%)`}
                              tone={met ? 'success' : 'warning'}
                            />
                          </div>
                          <div className="w-full h-1.5 bg-[#E2E8F0] rounded-sm overflow-hidden">
                            <div
                              className={`h-full ${met ? 'bg-[#14724E]' : 'bg-[#D5A441]'}`}
                              style={{ width: `${Math.min(100, Math.max(0, m.measuredAttainmentPct))}%` }}
                            />
                          </div>
                          <p className="text-xs text-[#475569]">
                            Evidence: {m.evidenceTitle} (<span className="font-mono">{m.evidenceRef}</span>)
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>
          )}

          <section className="bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
              <h2 className="text-base font-bold text-[#16324F]">Program Reviews & Corrective Action Plans</h2>
              <div className="flex flex-wrap items-center gap-1 bg-[#F5F7FA] p-1 rounded border border-[#E2E8F0]" role="group" aria-label="Filter SAR plans by status">
                {(['All', 'Planned', 'In Progress', 'Completed'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setReviewFilter(st)}
                    className={`px-2.5 py-1 text-xs font-medium rounded transition-colors duration-150 whitespace-nowrap ${
                      reviewFilter === st ? 'bg-[#16324F] text-white' : 'text-[#475569] hover:text-[#16324F]'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>
            {filteredReviews.length === 0 ? (
              <EmptyState
                title="No SAR action plans match filter"
                description="Switch status filter to view all program review records."
                actionLabel="Show All"
                onAction={() => setReviewFilter('All')}
              />
            ) : (
              <div className="divide-y divide-[#E2E8F0]">
                {filteredReviews.map((pr) => (
                  <div key={pr.id} className="py-3.5 flex flex-wrap items-center justify-between gap-4 text-sm">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-[#16324F]">
                          {pr.reviewCycle} · {pr.findingTitle}
                        </p>
                        <StatusLabel
                          label={pr.status}
                          tone={pr.status === 'Completed' ? 'success' : pr.status === 'In Progress' ? 'info' : 'warning'}
                        />
                      </div>
                      <p className="text-xs text-[#475569] mt-0.5">
                        Action Plan: {pr.actionPlan} · Owner: {pr.ownerRole} · Due <span className="font-mono whitespace-nowrap">{pr.dueDate}</span>
                      </p>
                    </div>
                    <select
                      aria-label={`Status for ${pr.findingTitle}`}
                      value={pr.status}
                      onChange={(e) => updateReviewStatus.mutate({ id: pr.id, status: e.target.value as ProgramReview['status'] })}
                      className="px-3 py-1.5 text-xs font-medium border border-[#CBD5E1] rounded shrink-0"
                    >
                      <option value="Planned">Planned</option>
                      <option value="In Progress">In Progress</option>
                      <option value="Completed">Completed</option>
                    </select>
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
