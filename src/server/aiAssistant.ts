import { GoogleGenAI } from '@google/genai';
import { calculateAttendancePercentage, formatPkrFromPaisa } from '../shared/calculations.ts';
import { canAccessDepartment, ROLE_METADATA } from '../shared/rbac.ts';
import type { AiActionType, AiChatResponse, AiProposedAction } from '../shared/types.ts';
import type { CallerContext } from './auth.ts';
import type { CampusDatabaseState } from './seedData.ts';

function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

function getAllowedActionsForRole(caller: CallerContext): AiActionType[] {
  switch (caller.assignment.role) {
    case 'FACULTY':
      return ['CREATE_PUBLISH_QUIZ', 'CREATE_ASSIGNMENT', 'CREATE_COURSE_MODULE', 'CREATE_SUPPORT_TICKET'];
    case 'STUDENT':
      return ['CREATE_SUPPORT_TICKET'];
    case 'CONTROLLER':
      return ['DRAFT_EXAM_SCHEDULE'];
    case 'IT_SUPPORT':
    case 'SYSTEM_ADMIN':
      return ['TRIAGE_SUPPORT_TICKET', 'CREATE_SUPPORT_TICKET'];
    case 'HOD':
      return ['CREATE_SUPPORT_TICKET'];
    default:
      return [];
  }
}

function buildRoleScopedContext(state: CampusDatabaseState, caller: CallerContext, preferredOfferingId?: string) {
  const role = caller.assignment.role;

  if (role === 'FACULTY') {
    const offerings = state.courseOfferings
      .filter((o) => o.instructorIds.includes(caller.user.id))
      .map((o) => {
        const course = state.courses.find((c) => c.id === o.courseId);
        const enrolled = state.enrollments.filter((e) => e.offeringId === o.id && e.status === 'Enrolled');
        const attAlerts = enrolled
          .map((e) => {
            const stu = state.users.find((u) => u.id === e.studentId);
            const recs = state.attendanceRecords.filter((r) => r.offeringId === o.id && r.studentId === e.studentId);
            return { studentName: stu?.displayName || e.studentId, pct: calculateAttendancePercentage(recs) };
          })
          .filter((a) => a.pct < 80);
        const gs = state.gradeSheets.find((g) => g.offeringId === o.id);
        const ungradedSubmissions = state.submissions.filter(
          (s) => s.offeringId === o.id && (s.status === 'Submitted' || s.status === 'Late')
        ).length;
        return {
          offeringId: o.id,
          courseCode: course?.courseCode || o.id,
          courseTitle: course?.title || o.id,
          enrolledCount: enrolled.length,
          clos: o.clos,
          weeklyModulesCount: o.weeklyModules.length,
          quizzesCount: state.quizzes.filter((q) => q.offeringId === o.id).length,
          ungradedSubmissions,
          gradeSheetState: gs?.state || 'None',
          lowAttendanceStudents: attAlerts,
        };
      });
    return {
      role,
      actorName: caller.user.displayName,
      preferredOfferingId: preferredOfferingId || offerings[0]?.offeringId,
      assignedOfferings: offerings,
    };
  }

  if (role === 'STUDENT') {
    const enrolled = state.enrollments.filter((e) => e.studentId === caller.user.id && e.status === 'Enrolled');
    const courses = enrolled.map((e) => {
      const off = state.courseOfferings.find((o) => o.id === e.offeringId);
      const course = state.courses.find((c) => c.id === off?.courseId);
      const attRecs = state.attendanceRecords.filter((r) => r.offeringId === e.offeringId && r.studentId === caller.user.id);
      const pendingAssignments = state.assignments
        .filter((a) => a.offeringId === e.offeringId)
        .filter((a) => !state.submissions.some((s) => s.assignmentId === a.id && s.studentId === caller.user.id))
        .map((a) => ({ title: a.title, dueAt: a.dueAt, maxMarks: a.maxMarks }));
      const openQuizzes = state.quizzes
        .filter((q) => q.offeringId === e.offeringId && q.published && q.status !== 'Draft' && q.status !== 'Archived')
        .map((q) => ({ title: q.title, timeLimitMinutes: q.timeLimitMinutes, dueAt: q.dueAt }));
      const materials = state.courseMaterials
        .filter((m) => m.offeringId === e.offeringId)
        .map((m) => ({ week: m.weekNumber, title: m.title, type: m.type }));
      return {
        offeringId: e.offeringId,
        courseCode: course?.courseCode || e.offeringId,
        courseTitle: course?.title || e.offeringId,
        attendancePct: calculateAttendancePercentage(attRecs),
        pendingAssignments,
        openQuizzes,
        materials,
      };
    });
    const feeAccount = state.feeAccounts.find((fa) => fa.studentId === caller.user.id);
    const challans = state.challans
      .filter((c) => c.studentId === caller.user.id)
      .map((c) => ({
        referenceNumber: c.referenceNumber,
        state: c.paymentState,
        netPayable: formatPkrFromPaisa(c.netPayablePaisa),
        dueDate: c.dueDate,
      }));
    const tickets = state.tickets
      .filter((t) => t.requesterId === caller.user.id)
      .map((t) => ({ ticketNumber: t.ticketNumber, subject: t.subject, status: t.status }));
    return {
      role,
      studentNumber: caller.studentProfile?.studentNumber,
      cgpa: caller.studentProfile?.cgpa,
      courses,
      feeClearanceStatus: feeAccount?.clearanceStatus || 'Pending',
      challans,
      myTickets: tickets,
    };
  }

  if (role === 'HOD' || role === 'DEAN') {
    const scopedDepts = state.departments.filter((d) =>
      canAccessDepartment(caller.assignment, d.id, d.facultyId)
    );
    const deptIds = new Set(scopedDepts.map((d) => d.id));
    const offerings = state.courseOfferings
      .filter((o) => deptIds.has(o.departmentId))
      .map((o) => {
        const c = state.courses.find((crs) => crs.id === o.courseId);
        const att = state.attendanceRecords.filter((r) => r.offeringId === o.id);
        const gs = state.gradeSheets.find((g) => g.offeringId === o.id);
        return {
          offeringId: o.id,
          courseCode: c?.courseCode,
          courseTitle: c?.title,
          attendancePct: calculateAttendancePercentage(att),
          gradeSheetState: gs?.state || 'None',
        };
      });
    const pendingCorrections = state.attendanceCorrectionRequests.filter(
      (cr) => cr.status === 'Pending' && offerings.some((o) => o.offeringId === cr.offeringId)
    ).length;
    const cloGaps = state.cloPloMappings.filter(
      (m) => m.measuredAttainmentPct < m.targetAttainmentPct
    );
    return {
      role,
      departments: scopedDepts.map((d) => d.name),
      offerings,
      pendingAttendanceCorrections: pendingCorrections,
      cloAttainmentGaps: cloGaps.map((m) => ({
        cloCode: m.cloCode,
        ploCode: m.ploCode,
        measured: m.measuredAttainmentPct,
        target: m.targetAttainmentPct,
      })),
    };
  }

  if (role === 'CONTROLLER') {
    return {
      role,
      examsScheduled: state.exams.map((ex) => ({
        courseCode: ex.courseCode,
        examType: ex.examType,
        examDate: ex.examDate,
        room: ex.room,
      })),
      gradeSheets: state.gradeSheets.map((g) => ({
        id: g.id,
        offeringId: g.offeringId,
        state: g.state,
        entriesCount: g.entries.length,
      })),
      availableOfferings: state.courseOfferings.map((o) => ({
        offeringId: o.id,
        courseCode: state.courses.find((c) => c.id === o.courseId)?.courseCode || o.id,
      })),
    };
  }

  if (role === 'QEC') {
    return {
      role,
      surveys: state.qecSurveys.map((s) => ({
        title: s.title,
        responses: s.responseCount,
        avgRating: s.avgRatingOutOf5,
        summaryComment: s.summaryComment,
      })),
      cloGaps: state.cloPloMappings.filter((m) => m.measuredAttainmentPct < m.targetAttainmentPct || !m.verifiedByQec),
      programReviews: state.programReviews,
    };
  }

  if (role === 'FINANCE' || role === 'REGISTRAR') {
    const challanCounts = state.challans.reduce<Record<string, number>>((acc, c) => {
      acc[c.paymentState] = (acc[c.paymentState] || 0) + 1;
      return acc;
    }, {});
    const pendingReconciliation = state.challans
      .filter((c) => c.paymentState === 'Payment reported' || c.paymentState === 'Exception')
      .map((c) => ({
        referenceNumber: c.referenceNumber,
        state: c.paymentState,
        amount: formatPkrFromPaisa(c.netPayablePaisa),
      }));
    return {
      role,
      challanCounts,
      pendingReconciliation,
      feeAccountsSummary: {
        cleared: state.feeAccounts.filter((f) => f.clearanceStatus === 'Cleared').length,
        pending: state.feeAccounts.filter((f) => f.clearanceStatus !== 'Cleared').length,
      },
    };
  }

  if (role === 'IT_SUPPORT' || role === 'SYSTEM_ADMIN') {
    return {
      role,
      openTickets: state.tickets
        .filter((t) => t.status !== 'Closed' && t.status !== 'Resolved')
        .map((t) => ({
          id: t.id,
          ticketNumber: t.ticketNumber,
          priority: t.priority,
          status: t.status,
          subject: t.subject,
          slaTargetHours: t.slaTargetHours,
        })),
      totalAuditEvents: state.auditEvents.length,
    };
  }

  // VC — strictly aggregate, zero student PII!
  const fallOfferings = state.courseOfferings.filter((o) => o.termId === 'TERM-2026-FALL');
  const attRecords = state.attendanceRecords;
  return {
    role: 'VC',
    strictlyReadOnly: true,
    aggregateOnlyZeroPii: true,
    activeOfferings: fallOfferings.length,
    publishedOfferings: fallOfferings.filter((o) => o.publishedState === 'Published').length,
    overallAttendancePct: calculateAttendancePercentage(attRecords),
    publishedGradeSheets: state.gradeSheets.filter((g) => g.state === 'Published').length,
    totalGradeSheets: state.gradeSheets.length,
    clearedFeeAccounts: state.feeAccounts.filter((f) => f.clearanceStatus === 'Cleared').length,
    totalFeeAccounts: state.feeAccounts.length,
    departments: state.departments.map((d) => ({
      code: d.code,
      name: d.name,
      offeringsCount: fallOfferings.filter((o) => o.departmentId === d.id).length,
    })),
  };
}

function getNextFridayIso(): string {
  const now = new Date();
  const day = now.getDay();
  const diff = ((5 - day + 7) % 7) || 7;
  const target = new Date(now.getTime() + diff * 86400_000);
  target.setHours(23, 59, 0, 0);
  return target.toISOString();
}

function buildFallbackQuizQuestions(topic: string, count: number, totalMarks: number) {
  const ptsEach = Math.max(1, Math.round((totalMarks / count) * 10) / 10);
  const bank = [
    {
      type: 'MCQ' as const,
      prompt: `In ${topic}, which strategy ensures reliable state synchronization across intermittent campus connections?`,
      options: [
        'Idempotent server requests with local queue verification',
        'Ignoring failed HTTP responses silently',
        'Storing unencrypted credentials in URL parameters',
        'Disabling retry backoff',
      ],
      correctOptionIndex: 0,
      explanation: 'Idempotent requests paired with explicit server acknowledgements prevent duplicate writes on retry.',
    },
    {
      type: 'MCQ' as const,
      prompt: `What is the primary trade-off highlighted by the CAP theorem during a network partition in ${topic}?`,
      options: [
        'Choosing between linearizable consistency and availability',
        'Eliminating TCP packet headers',
        'Replacing disk storage with CPU cache',
        'Disabling authentication checks',
      ],
      correctOptionIndex: 0,
      explanation: 'During a network partition (P), a distributed store trades off consistency (C) vs availability (A).',
    },
    {
      type: 'MCQ' as const,
      prompt: `Which clock or ordering mechanism helps detect causal happens-before relationships in ${topic}?`,
      options: ['Lamport logical / vector clocks', 'CSS z-index ordering', 'Static IP lease timers', 'Random UUID sorting'],
      correctOptionIndex: 0,
      explanation: 'Logical and vector clocks establish partial causal ordering without relying on synchronized physical clocks.',
    },
    {
      type: 'MCQ' as const,
      prompt: `Why do consensus protocols like Raft require a strict majority quorum before committing log entries?`,
      options: [
        'To guarantee intersecting quorums prevent split-brain conflicting commits',
        'To double network bandwidth consumption',
        'To bypass leader election completely',
        'To avoid persisting logs on followers',
      ],
      correctOptionIndex: 0,
      explanation: 'Majority quorums intersect, ensuring any newly elected leader observes all previously committed entries.',
    },
    {
      type: 'MCQ' as const,
      prompt: `Which pattern protects downstream services from cascading overload when dependencies experience latency spikes in ${topic}?`,
      options: [
        'Bounded retries with exponential backoff and circuit breakers',
        'Infinite tight-loop polling',
        'Dropping TLS verification',
        'Disabling request timeouts',
      ],
      correctOptionIndex: 0,
      explanation: 'Exponential backoff and circuit breakers allow degraded dependencies to recover safely.',
    },
    {
      type: 'TRUE_FALSE' as const,
      prompt: `True or False: Local device storage in ${topic} should display "Submitted" before server acknowledgement arrives.`,
      options: ['True', 'False'],
      correctOptionIndex: 1,
      explanation: 'Only server-acknowledged entries may display Submitted; local saves must say Saved on device / Pending sync.',
    },
  ];

  const questions = [];
  for (let i = 0; i < count; i++) {
    const template = bank[i % bank.length];
    questions.push({
      id: `Q${i + 1}`,
      type: template.type,
      prompt: template.prompt,
      options: template.options,
      correctOptionIndex: template.correctOptionIndex,
      explanation: template.explanation,
      points: i === count - 1 ? Math.max(0.5, Math.round((totalMarks - ptsEach * (count - 1)) * 10) / 10) : ptsEach,
    });
  }
  return questions;
}

function generateDeterministicFallback(
  state: CampusDatabaseState,
  caller: CallerContext,
  message: string,
  preferredOfferingId?: string
): AiChatResponse {
  const lower = message.toLowerCase();
  const role = caller.assignment.role;
  const ctx = buildRoleScopedContext(state, caller, preferredOfferingId);

  if (role === 'VC') {
    const vcCtx = ctx as ReturnType<typeof buildRoleScopedContext> & {
      activeOfferings: number;
      publishedOfferings: number;
      overallAttendancePct: number;
      publishedGradeSheets: number;
      totalGradeSheets: number;
      clearedFeeAccounts: number;
      totalFeeAccounts: number;
      departments: Array<{ code: string; name: string; offeringsCount: number }>;
    };
    const wantsMutation = /\b(create|publish|delete|edit|update|reconcile|assign|issue|approve|submit)\b/i.test(message);
    return {
      reply: wantsMutation
        ? `Your Vice Chancellor workspace is strictly read-only and aggregate-only. Here is the live executive summary across ${vcCtx.activeOfferings} Fall 2026 offerings instead:`
        : `Executive Brief (Aggregate Only, Zero PII): Fall 2026 tracks ${vcCtx.activeOfferings} active offerings (${vcCtx.publishedOfferings} published), ${vcCtx.overallAttendancePct}% overall attendance compliance, ${vcCtx.publishedGradeSheets}/${vcCtx.totalGradeSheets} grade sheets published, and ${vcCtx.clearedFeeAccounts}/${vcCtx.totalFeeAccounts} fee accounts cleared.`,
      insights: vcCtx.departments.map(
        (d) => `${d.name} (${d.code}): ${d.offeringsCount} scheduled offering(s) in Fall 2026`
      ),
      proposedAction: null,
      readOnlyNotice: 'VC Role Guardrail Active: Read-only executive intelligence only; write actions are blocked.',
      mode: 'structured-fallback',
    };
  }

  if (role === 'FACULTY') {
    const facCtx = ctx as {
      preferredOfferingId?: string;
      assignedOfferings: Array<{
        offeringId: string;
        courseCode: string;
        courseTitle: string;
        enrolledCount: number;
        ungradedSubmissions: number;
        gradeSheetState: string;
        lowAttendanceStudents: Array<{ studentName: string; pct: number }>;
        weeklyModulesCount: number;
      }>;
    };

    const matchedOffering =
      facCtx.assignedOfferings.find(
        (o) =>
          lower.includes(o.courseCode.toLowerCase()) ||
          lower.includes(o.courseCode.replace('-', '').toLowerCase()) ||
          o.offeringId === preferredOfferingId
      ) || facCtx.assignedOfferings[0];

    if (!matchedOffering) {
      return {
        reply: 'No assigned courses were found for your faculty profile.',
        proposedAction: null,
        mode: 'structured-fallback',
      };
    }

    if (lower.includes('quiz') || lower.includes('mcq') || lower.includes('test')) {
      const qCountMatch = message.match(/(\d+)\s*-?\s*(?:question|mcq|item)/i);
      const marksMatch = message.match(/(\d+)\s*(?:marks|pts|points)/i);
      const timeMatch = message.match(/(\d+)\s*(?:min|minute)/i);
      const count = Math.min(15, Math.max(1, Number(qCountMatch?.[1] || 5)));
      const totalMarks = Math.min(100, Math.max(count, Number(marksMatch?.[1] || count * 2)));
      const timeLimitMinutes = Math.min(180, Math.max(5, Number(timeMatch?.[1] || 15)));

      const topicMatch = message.match(/\bon\s+([A-Za-z0-9\s&-]{3,50}?)(?:,|\.|due|for|\d|$)/i);
      const topic = topicMatch?.[1]?.trim() || matchedOffering.courseTitle;
      const shouldPublish = /assign|publish/i.test(lower);
      const dueAt = getNextFridayIso();
      const questions = buildFallbackQuizQuestions(topic, count, totalMarks);

      const proposedAction: AiProposedAction = {
        actionType: 'CREATE_PUBLISH_QUIZ',
        title: `Quiz Draft: ${topic} (${matchedOffering.courseCode})`,
        summary: `${count} questions · ${totalMarks} marks · ${timeLimitMinutes} min · ${shouldPublish ? 'Publish & assign immediately to enrolled students' : 'Save as Draft'}`,
        targetLabel: `${matchedOffering.courseCode} (${matchedOffering.enrolledCount} enrolled students)`,
        confirmLabel: shouldPublish ? 'Approve & Assign to Class' : 'Create Quiz Draft',
        payload: {
          offeringId: matchedOffering.offeringId,
          title: `${matchedOffering.courseCode}: ${topic} Quiz`,
          instructions: `Complete all ${count} questions within ${timeLimitMinutes} minutes. Low-bandwidth offline drafts auto-save locally.`,
          cloCode: 'CLO-1',
          ploCode: 'PLO-2',
          timeLimitMinutes,
          passingMarks: Math.ceil(totalMarks * 0.5),
          maxAttempts: 2,
          dueAt,
          status: shouldPublish ? 'Published' : 'Draft',
          isLowStakes: true,
          questions,
        },
      };

      return {
        reply: `I prepared a complete ${count}-question quiz on "${topic}" for ${matchedOffering.courseCode} (${totalMarks} marks, ${timeLimitMinutes} min). Review the questions below and confirm to ${shouldPublish ? 'publish it directly to students' : 'save as a draft'}.`,
        insights: [
          `Target Course: ${matchedOffering.courseCode} — ${matchedOffering.courseTitle}`,
          `Due Date: ${new Date(dueAt).toLocaleDateString()}`,
        ],
        proposedAction,
        mode: 'structured-fallback',
      };
    }

    if (lower.includes('assignment') || lower.includes('lab') || lower.includes('homework')) {
      const proposedAction: AiProposedAction = {
        actionType: 'CREATE_ASSIGNMENT',
        title: `Assignment Draft for ${matchedOffering.courseCode}`,
        summary: `15 marks · Rubric-backed (Technical Correctness 10 pts + Clarity 5 pts)`,
        targetLabel: `${matchedOffering.courseCode} — Assignments`,
        confirmLabel: 'Confirm & Publish Assignment',
        payload: {
          offeringId: matchedOffering.offeringId,
          title: `${matchedOffering.courseCode} Applied Lab: Fault-Tolerant Design`,
          instructions: `Prepare a concise technical specification and verification checklist for ${matchedOffering.courseTitle}. Submit as PDF/DOCX/TXT (max 5 MB).`,
          dueAt: getNextFridayIso(),
          maxMarks: 15,
          allowedFileTypes: ['.pdf', '.docx', '.txt'],
          maxSizeMb: 5,
          criteria: [
            { title: 'Technical Architecture & Correctness', maxPoints: 10, description: 'Sound design and edge-case handling' },
            { title: 'Clarity & Documentation', maxPoints: 5, description: 'Clear diagrams and verification notes' },
          ],
        },
      };
      return {
        reply: `I drafted a rubric-backed assignment for ${matchedOffering.courseCode}. Confirm below to publish it to your students.`,
        proposedAction,
        mode: 'structured-fallback',
      };
    }

    if (lower.includes('outline') || lower.includes('module') || lower.includes('week')) {
      const nextWeek = matchedOffering.weeklyModulesCount + 1;
      const proposedAction: AiProposedAction = {
        actionType: 'CREATE_COURSE_MODULE',
        title: `Week ${nextWeek} Lecture Outline (${matchedOffering.courseCode})`,
        summary: `Add structured Week ${nextWeek} module mapped to CLO-1`,
        targetLabel: `${matchedOffering.courseCode} — Course Builder`,
        confirmLabel: 'Confirm & Add Weekly Module',
        payload: {
          offeringId: matchedOffering.offeringId,
          weekNumber: nextWeek,
          title: `Week ${nextWeek}: Applied Case Study & Fault Analysis`,
          summary: `Interactive lecture outline, low-bandwidth slide deck recap, and formative CLO-1 checkpoint for ${matchedOffering.courseTitle}.`,
          closMapped: ['CLO-1'],
        },
      };
      return {
        reply: `Here is a Week ${nextWeek} lecture outline for ${matchedOffering.courseCode}. Confirm to add it to the Course Builder.`,
        proposedAction,
        mode: 'structured-fallback',
      };
    }

    return {
      reply: `Faculty Summary for ${matchedOffering.courseCode}: ${matchedOffering.enrolledCount} enrolled students, ${matchedOffering.ungradedSubmissions} submission(s) awaiting grading, and Gradebook state is "${matchedOffering.gradeSheetState}".`,
      insights: [
        matchedOffering.lowAttendanceStudents.length > 0
          ? `Low attendance alert (<80%): ${matchedOffering.lowAttendanceStudents.map((s) => `${s.studentName} (${s.pct}%)`).join(', ')}`
          : `All enrolled students in ${matchedOffering.courseCode} currently meet attendance benchmarks.`,
        ...facCtx.assignedOfferings.map(
          (o) => `${o.courseCode}: ${o.ungradedSubmissions} ungraded · Gradebook ${o.gradeSheetState}`
        ),
      ],
      proposedAction: null,
      mode: 'structured-fallback',
    };
  }

  if (role === 'STUDENT') {
    const stuCtx = ctx as {
      studentNumber?: string;
      cgpa?: number;
      feeClearanceStatus: string;
      courses: Array<{
        courseCode: string;
        courseTitle: string;
        attendancePct: number;
        pendingAssignments: Array<{ title: string; dueAt: string }>;
        openQuizzes: Array<{ title: string; timeLimitMinutes: number }>;
      }>;
      challans: Array<{ referenceNumber: string; state: string; netPayable: string }>;
    };

    if (lower.includes('ticket') || lower.includes('support') || lower.includes('help') || lower.includes('issue')) {
      const subject = message.length > 15 ? `Student Request: ${message.slice(0, 90)}` : 'LMS Access / Sync Assistance Request';
      const proposedAction: AiProposedAction = {
        actionType: 'CREATE_SUPPORT_TICKET',
        title: 'Draft IT Support Ticket',
        summary: `Category: LMS Access · Priority: Medium`,
        targetLabel: 'KIU IT Service Desk Queue',
        confirmLabel: 'Confirm & Submit Support Ticket',
        payload: {
          category: lower.includes('challan') || lower.includes('fee') ? 'Fee Challan' : lower.includes('sync') || lower.includes('offline') ? 'Connectivity / Sync' : 'LMS Access',
          priority: 'Medium',
          subject,
          description: `Submitted via KIU AI Assistant (${stuCtx.studentNumber || 'Student'}): ${message}`,
        },
      };
      return {
        reply: 'I drafted a support ticket for the KIU IT Helpdesk. Review the category and details below, then confirm to submit.',
        proposedAction,
        mode: 'structured-fallback',
      };
    }

    const totalPendingAsn = stuCtx.courses.reduce((s, c) => s + c.pendingAssignments.length, 0);
    const totalOpenQuizzes = stuCtx.courses.reduce((s, c) => s + c.openQuizzes.length, 0);
    return {
      reply: `Your Student Snapshot (${stuCtx.studentNumber || 'Student'} · CGPA ${stuCtx.cgpa ?? '-'}): Fee Clearance is "${stuCtx.feeClearanceStatus}". You have ${totalPendingAsn} pending assignment(s) and ${totalOpenQuizzes} published quiz(zes) across ${stuCtx.courses.length} active course(s).`,
      insights: [
        ...stuCtx.courses.map(
          (c) =>
            `${c.courseCode}: ${c.attendancePct}% attendance · ${c.pendingAssignments.length} pending assignment(s) · ${c.openQuizzes.length} quiz(zes)`
        ),
        ...stuCtx.challans.slice(0, 2).map((ch) => `Challan ${ch.referenceNumber}: ${ch.state} (${ch.netPayable})`),
      ],
      proposedAction: null,
      mode: 'structured-fallback',
    };
  }

  if (role === 'HOD' || role === 'DEAN') {
    const hodCtx = ctx as {
      departments: string[];
      offerings: Array<{ courseCode?: string; attendancePct: number; gradeSheetState: string }>;
      pendingAttendanceCorrections: number;
      cloAttainmentGaps: Array<{ cloCode: string; ploCode: string; measured: number; target: number }>;
    };
    return {
      reply: `Academic Leadership Overview (${hodCtx.departments.join(', ')}): ${hodCtx.pendingAttendanceCorrections} pending attendance correction(s) require review, and ${hodCtx.cloAttainmentGaps.length} CLO/PLO attainment indicator(s) are below target.`,
      insights: [
        ...hodCtx.offerings.map((o) => `${o.courseCode}: Attendance ${o.attendancePct}% · Gradebook ${o.gradeSheetState}`),
        ...hodCtx.cloAttainmentGaps.map((g) => `Gap: ${g.cloCode} (${g.ploCode}) at ${g.measured}% vs ${g.target}% target`),
      ],
      proposedAction: null,
      mode: 'structured-fallback',
    };
  }

  if (role === 'CONTROLLER') {
    const ctrlCtx = ctx as {
      examsScheduled: Array<{ courseCode: string; examType: string; examDate: string; room: string }>;
      gradeSheets: Array<{ id: string; offeringId: string; state: string; entriesCount: number }>;
      availableOfferings: Array<{ offeringId: string; courseCode: string }>;
    };
    if (lower.includes('schedule') || lower.includes('draft exam') || lower.includes('add exam')) {
      const target = ctrlCtx.availableOfferings[0];
      if (target) {
        const proposedAction: AiProposedAction = {
          actionType: 'DRAFT_EXAM_SCHEDULE',
          title: `Draft Exam Slot: ${target.courseCode}`,
          summary: `Final Exam · 2027-01-14 · 09:30 AM · Main Exam Hall A`,
          targetLabel: 'Controller Examination Timetable',
          confirmLabel: 'Confirm & Schedule Exam',
          payload: {
            offeringId: target.offeringId,
            examType: 'Final',
            examDate: '2027-01-14',
            startTime: '09:30 AM',
            room: 'Main Examination Hall A',
            invigilator: 'Assigned Chief Invigilator (Demo)',
          },
        };
        return {
          reply: `I prepared a draft exam schedule entry for ${target.courseCode}. Confirm below to add it to the official examination calendar.`,
          proposedAction,
          mode: 'structured-fallback',
        };
      }
    }
    const readyToPublish = ctrlCtx.gradeSheets.filter((g) => g.state === 'Department reviewed' || g.state === 'Exam validated' || g.state === 'Approved');
    return {
      reply: `Controller Queue Summary: ${readyToPublish.length} grade sheet(s) verified by HOD and ready for Controller validation/publication across ${ctrlCtx.examsScheduled.length} scheduled exam(s).`,
      insights: ctrlCtx.gradeSheets.map((g) => `${g.id} (${g.offeringId}): ${g.state} · ${g.entriesCount} student record(s)`),
      proposedAction: null,
      mode: 'structured-fallback',
    };
  }

  if (role === 'QEC') {
    const qecCtx = ctx as {
      surveys: Array<{ title: string; responses: number; avgRating: number; summaryComment: string }>;
      cloGaps: Array<{ cloCode: string; ploCode: string; measuredAttainmentPct: number; targetAttainmentPct: number; verifiedByQec: boolean }>;
    };
    return {
      reply: `QEC Quality & Accreditation Brief: ${qecCtx.surveys.length} active course surveys show strong low-bandwidth satisfaction (4.3–4.5/5), while ${qecCtx.cloGaps.length} CLO/PLO evidence item(s) need follow-up or QEC sign-off.`,
      insights: [
        ...qecCtx.surveys.map((s) => `${s.title}: ${s.avgRating}/5 (${s.responses} responses)`),
        ...qecCtx.cloGaps.map((g) => `${g.cloCode} (${g.ploCode}): ${g.measuredAttainmentPct}% / ${g.targetAttainmentPct}% target · ${g.verifiedByQec ? 'Verified' : 'Needs QEC Review'}`),
      ],
      proposedAction: null,
      mode: 'structured-fallback',
    };
  }

  if (role === 'FINANCE' || role === 'REGISTRAR') {
    const finCtx = ctx as {
      challanCounts: Record<string, number>;
      pendingReconciliation: Array<{ referenceNumber: string; state: string; amount: string }>;
      feeAccountsSummary: { cleared: number; pending: number };
    };
    return {
      reply: `Finance & Registrar Summary: ${finCtx.feeAccountsSummary.cleared} cleared vs ${finCtx.feeAccountsSummary.pending} pending student fee account(s). ${finCtx.pendingReconciliation.length} challan(s) await Finance verification or exception handling.`,
      insights: [
        `Challan Distribution: ${Object.entries(finCtx.challanCounts).map(([k, v]) => `${k}: ${v}`).join(' · ')}`,
        ...finCtx.pendingReconciliation.map((c) => `${c.referenceNumber}: ${c.state} (${c.amount})`),
      ],
      proposedAction: null,
      mode: 'structured-fallback',
    };
  }

  // IT_SUPPORT / SYSTEM_ADMIN
  const itCtx = ctx as {
    openTickets: Array<{ id: string; ticketNumber: string; priority: string; status: string; subject: string }>;
    totalAuditEvents: number;
  };
  if ((lower.includes('triage') || lower.includes('assign') || lower.includes('resolve')) && itCtx.openTickets.length > 0) {
    const topTicket = itCtx.openTickets[0];
    const proposedAction: AiProposedAction = {
      actionType: 'TRIAGE_SUPPORT_TICKET',
      title: `Triage Ticket ${topTicket.ticketNumber}`,
      summary: `Set status to In progress & assign to current IT Support staff`,
      targetLabel: topTicket.subject,
      confirmLabel: 'Confirm & Triage Ticket',
      payload: {
        ticketId: topTicket.id,
        status: 'In progress',
        assignToMe: true,
        comment: 'AI-assisted triage: verified requester metadata and assigned SLA owner for resolution.',
      },
    };
    return {
      reply: `I identified ${topTicket.ticketNumber} (${topTicket.priority} priority) for immediate triage. Confirm to claim ownership and post the initial response.`,
      proposedAction,
      mode: 'structured-fallback',
    };
  }

  return {
    reply: `IT Service Desk & Governance Summary: ${itCtx.openTickets.length} open/in-progress ticket(s) and ${itCtx.totalAuditEvents} immutable audit event(s) logged.`,
    insights: itCtx.openTickets.map((t) => `${t.ticketNumber} [${t.priority} · ${t.status}]: ${t.subject}`),
    proposedAction: null,
    mode: 'structured-fallback',
  };
}

const AI_RESPONSE_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    insights: { type: 'array', items: { type: 'string' } },
    hasProposedAction: { type: 'boolean' },
    proposedActionType: {
      type: 'string',
      enum: [
        'NONE',
        'CREATE_PUBLISH_QUIZ',
        'CREATE_ASSIGNMENT',
        'CREATE_COURSE_MODULE',
        'CREATE_SUPPORT_TICKET',
        'DRAFT_EXAM_SCHEDULE',
        'TRIAGE_SUPPORT_TICKET',
      ],
    },
    proposedActionTitle: { type: 'string' },
    proposedActionSummary: { type: 'string' },
    proposedActionTargetLabel: { type: 'string' },
    proposedActionConfirmLabel: { type: 'string' },
    proposedPayloadJson: { type: 'string' },
  },
  required: ['reply', 'hasProposedAction', 'proposedActionType'],
};

export async function runRoleAwareAiAssistant(
  state: CampusDatabaseState,
  caller: CallerContext,
  input: { message: string; currentRoute?: string; offeringId?: string }
): Promise<AiChatResponse> {
  if (!isGeminiConfigured()) {
    return generateDeterministicFallback(state, caller, input.message, input.offeringId);
  }

  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const role = caller.assignment.role;
  const roleMeta = ROLE_METADATA[role];
  const allowedActions = getAllowedActionsForRole(caller);
  const context = buildRoleScopedContext(state, caller, input.offeringId);

  const systemInstruction = [
    `You are the embedded KIU AI Assistant for Karakoram International University (KIU-UDC).`,
    `Active caller role: ${role} (${roleMeta.label}). Scope: ${roleMeta.scopeDescription}.`,
    `STRICT SECURITY & RBAC RULES:`,
    `- Never reveal data outside the provided JSON context.`,
    `- Allowed mutation actionTypes for this role: ${allowedActions.length > 0 ? allowedActions.join(', ') : 'NONE (STRICTLY READ-ONLY)'}.`,
    role === 'VC'
      ? `- CRITICAL: VC role is STRICTLY READ-ONLY and aggregate-only. Never propose any write action (hasProposedAction MUST be false, proposedActionType MUST be "NONE").`
      : `- When the user requests a task that modifies state (such as creating/assigning a quiz, creating an assignment, adding a course module, submitting a support ticket, scheduling an exam, or triaging a ticket) AND the actionType is in Allowed mutation actionTypes, set hasProposedAction=true, pick the matching proposedActionType, and serialize a valid JSON object matching the endpoint schema inside proposedPayloadJson.`,
    `- For CREATE_PUBLISH_QUIZ, proposedPayloadJson must contain: { offeringId, title, instructions, cloCode, ploCode, timeLimitMinutes, passingMarks, maxAttempts, dueAt (ISO string), status ("Published" or "Draft"), isLowStakes (boolean), questions: [{ id, type ("MCQ"|"TRUE_FALSE"|"SHORT_ANSWER"), prompt, options, correctOptionIndex, explanation, points }] }.`,
    `- Keep replies concise, helpful, and tailored to academic operations in Gilgit-Baltistan.`,
  ].join('\n');

  const prompt = JSON.stringify({
    userMessage: input.message,
    currentRoute: input.currentRoute || roleMeta.workspacePath,
    roleScopedContext: context,
  });

  const interaction = await ai.interactions.create({
    model: 'gemini-4-hydrogen',
    input: prompt,
    system_instruction: systemInstruction,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: AI_RESPONSE_SCHEMA,
    },
  });

  const rawText = interaction.output_text;
  if (!rawText) {
    throw new Error('Empty response from Gemini Interactions API.');
  }

  const parsed = JSON.parse(rawText) as {
    reply: string;
    insights?: string[];
    hasProposedAction: boolean;
    proposedActionType: string;
    proposedActionTitle?: string;
    proposedActionSummary?: string;
    proposedActionTargetLabel?: string;
    proposedActionConfirmLabel?: string;
    proposedPayloadJson?: string;
  };

  let proposedAction: AiProposedAction | null = null;
  if (
    role !== 'VC' &&
    parsed.hasProposedAction &&
    parsed.proposedActionType !== 'NONE' &&
    allowedActions.includes(parsed.proposedActionType as AiActionType) &&
    parsed.proposedPayloadJson
  ) {
    try {
      const payloadObj = JSON.parse(parsed.proposedPayloadJson) as Record<string, unknown>;
      proposedAction = {
        actionType: parsed.proposedActionType as AiActionType,
        title: parsed.proposedActionTitle || 'Proposed Action',
        summary: parsed.proposedActionSummary || 'Review parameters before executing.',
        targetLabel: parsed.proposedActionTargetLabel || roleMeta.label,
        confirmLabel: parsed.proposedActionConfirmLabel || 'Confirm & Execute',
        payload: payloadObj,
      };
    } catch {
      proposedAction = null;
    }
  }

  return {
    reply: parsed.reply,
    insights: parsed.insights,
    proposedAction,
    ...(role === 'VC'
      ? { readOnlyNotice: 'VC Role Guardrail Active: Read-only executive intelligence only; write actions are blocked.' }
      : {}),
    mode: 'gemini',
  };
}
