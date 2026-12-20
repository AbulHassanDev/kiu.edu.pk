import assert from 'node:assert/strict';
import http from 'node:http';
import test from 'node:test';
import { createServerApp } from '../server.ts';
import { InMemoryCampusRepository } from '../src/server/repository.ts';
import {
  calculateAttendancePercentage,
  calculateGpa,
  calculateLetterGrade,
  computeGradeEntry,
  formatPkrFromPaisa,
} from '../src/shared/calculations.ts';
import { canAccessDepartment, hasPermission } from '../src/shared/rbac.ts';

async function startTestServer() {
  const repo = new InMemoryCampusRepository();
  const app = await createServerApp({ repo, withFrontend: false });
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}/api/v1`;
  return {
    baseUrl,
    repo,
    close: () => new Promise<void>((resolve, reject) => server.close((err) => (err ? reject(err) : resolve()))),
  };
}

async function apiCall(
  baseUrl: string,
  path: string,
  options?: { method?: string; token?: string; body?: unknown; headers?: Record<string, string> }
) {
  const res = await fetch(`${baseUrl}${path}`, {
    method: options?.method || 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(options?.token ? { Authorization: `Bearer ${options.token}` } : {}),
      ...(options?.headers || {}),
    },
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const json = await res.json();
  return { status: res.status, json };
}

async function loginAs(baseUrl: string, userId: string): Promise<string> {
  const res = await apiCall(baseUrl, '/auth/demo-session', {
    method: 'POST',
    body: { userId },
  });
  assert.equal(res.status, 200);
  return res.json.token as string;
}

test('Unit: Grade, GPA, Attendance & Integer Paisa calculations', () => {
  assert.deepEqual(calculateLetterGrade(88), { letterGrade: 'A', gradePoints: 4.0 });
  assert.deepEqual(calculateLetterGrade(72), { letterGrade: 'B', gradePoints: 3.0 });
  assert.deepEqual(calculateLetterGrade(45), { letterGrade: 'F', gradePoints: 0.0 });

  const entry = computeGradeEntry({
    studentId: 'USR-STU-001',
    assignmentsScore: 28,
    quizzesScore: 9,
    midtermScore: 18,
    finalExamScore: 35,
  });
  assert.equal(entry.totalScore, 90);
  assert.equal(entry.letterGrade, 'A');

  const gpa = calculateGpa([
    { gradePoints: 4.0, creditHours: 4 },
    { gradePoints: 3.0, creditHours: 3 },
  ]);
  assert.equal(gpa, 3.57);

  const att = calculateAttendancePercentage([
    { status: 'Present' },
    { status: 'Late' },
    { status: 'Absent' },
    { status: 'Excused' },
  ]);
  assert.equal(att, 75);

  assert.equal(formatPkrFromPaisa(3250000), 'PKR 32,500');
  assert.equal(formatPkrFromPaisa(1550), 'PKR 15.50');
});

test('Unit: RBAC & ABAC permission matrix guards', () => {
  assert.equal(hasPermission('STUDENT', 'assignment:submit'), true);
  assert.equal(hasPermission('STUDENT', 'results:publish'), false);
  assert.equal(hasPermission('FACULTY', 'grades:submit'), true);
  assert.equal(hasPermission('FACULTY', 'results:publish'), false);
  assert.equal(hasPermission('CONTROLLER', 'results:publish'), true);
  assert.equal(hasPermission('FINANCE', 'grades:edit_draft'), false);
  assert.equal(hasPermission('VC', 'executive:read'), true);
  assert.equal(hasPermission('VC', 'finance:reconcile'), false);

  assert.equal(
    canAccessDepartment({ id: 'RA', userId: 'U', role: 'HOD', departmentId: 'DEPT-CS', validFrom: '2026-01-01', grantedBy: 'A', active: true }, 'DEPT-CS'),
    true
  );
  assert.equal(
    canAccessDepartment({ id: 'RA', userId: 'U', role: 'HOD', departmentId: 'DEPT-CS', validFrom: '2026-01-01', grantedBy: 'A', active: true }, 'DEPT-BBA'),
    false
  );
});

test('Negative Authorization: Cross-student, cross-course, and cross-role access rejected on server', async () => {
  const srv = await startTestServer();
  try {
    // 1. Unauthenticated access denied
    const unauth = await apiCall(srv.baseUrl, '/me');
    assert.equal(unauth.status, 401);

    const stuAToken = await loginAs(srv.baseUrl, 'USR-STU-001');
    const facToken = await loginAs(srv.baseUrl, 'USR-FAC-001');
    const finToken = await loginAs(srv.baseUrl, 'USR-FIN-001');
    const vcToken = await loginAs(srv.baseUrl, 'USR-VC-001');

    // 2. Student A cannot read Student B profile
    const crossStudent = await apiCall(srv.baseUrl, '/students/USR-STU-002', { token: stuAToken });
    assert.equal(crossStudent.status, 403);
    assert.equal(crossStudent.json.error.code, 'FORBIDDEN_CROSS_STUDENT');

    // 3. Student A cannot open unenrolled BBA course
    const unenrolled = await apiCall(srv.baseUrl, '/offerings/OFF-BBA204-FA26/workspace', { token: stuAToken });
    assert.equal(unenrolled.status, 403);
    assert.equal(unenrolled.json.error.code, 'FORBIDDEN_NOT_ENROLLED');

    // 4. Faculty cannot open unassigned BBA course
    const unassigned = await apiCall(srv.baseUrl, '/offerings/OFF-BBA204-FA26/workspace', { token: facToken });
    assert.equal(unassigned.status, 403);
    assert.equal(unassigned.json.error.code, 'FORBIDDEN_UNASSIGNED_COURSE');

    // 5. Faculty cannot publish official results
    const facPublish = await apiCall(srv.baseUrl, '/results/GS-SE302-FA26/publish', {
      method: 'POST',
      token: facToken,
      body: { note: 'Unauthorized publish attempt' },
    });
    assert.equal(facPublish.status, 403);

    // 6. Finance cannot edit grades
    const finGrade = await apiCall(srv.baseUrl, '/grade-sheets/GS-CS301-FA26/submit', {
      method: 'POST',
      token: finToken,
      body: {},
    });
    assert.equal(finGrade.status, 403);

    // 7. VC is strictly read-only and cannot reconcile challans or view student PII
    const vcReconcile = await apiCall(srv.baseUrl, '/finance/challans/CHL-2026-002/reconcile', {
      method: 'POST',
      token: vcToken,
      body: { action: 'ReconcileClear', reportedAmountPaisa: 4050000, note: 'Forbidden mutation' },
    });
    assert.equal(vcReconcile.status, 403);
    const vcPii = await apiCall(srv.baseUrl, '/students/USR-STU-001', { token: vcToken });
    assert.equal(vcPii.status, 403);
  } finally {
    await srv.close();
  }
});

test('E2E Workflows: Assignment receipt + idempotency, Attendance correction, Grade -> Controller publish, Challan reconcile, Ticket SLA', async () => {
  const srv = await startTestServer();
  try {
    const stuToken = await loginAs(srv.baseUrl, 'USR-STU-001');
    const facToken = await loginAs(srv.baseUrl, 'USR-FAC-001');
    const hodToken = await loginAs(srv.baseUrl, 'USR-HOD-001');
    const ctrlToken = await loginAs(srv.baseUrl, 'USR-CTRL-001');
    const finToken = await loginAs(srv.baseUrl, 'USR-FIN-001');
    const itToken = await loginAs(srv.baseUrl, 'USR-IT-001');
    const vcToken = await loginAs(srv.baseUrl, 'USR-VC-001');

    // 1. Student rejects invalid extension (.exe)
    const badFile = await apiCall(srv.baseUrl, '/assignments/ASN-001/submissions', {
      method: 'POST',
      token: stuToken,
      body: { textResponse: 'Valid summary text', fileName: 'malware.exe', fileSizeKb: 100 },
    });
    assert.equal(badFile.status, 400);
    assert.equal(badFile.json.error.code, 'INVALID_FILE_TYPE');

    // Valid assignment submission + idempotency check
    const idem = 'test-idem-key-123456';
    const sub1 = await apiCall(srv.baseUrl, '/assignments/ASN-001/submissions', {
      method: 'POST',
      token: stuToken,
      body: { textResponse: 'Offline queue architecture design', fileName: 'design.pdf', fileSizeKb: 320, idempotencyKey: idem },
    });
    assert.equal(sub1.status, 201);
    assert.ok(String(sub1.json.receiptId).startsWith('RCPT-2026-'));

    const subRetry = await apiCall(srv.baseUrl, '/assignments/ASN-001/submissions', {
      method: 'POST',
      token: stuToken,
      body: { textResponse: 'Offline queue architecture design', fileName: 'design.pdf', fileSizeKb: 320, idempotencyKey: idem },
    });
    assert.equal(subRetry.status, 201);
    assert.equal(subRetry.json.receiptId, sub1.json.receiptId);

    // 2. HOD approves attendance correction while preserving originalStatus
    const acrRes = await apiCall(srv.baseUrl, '/attendance/correction-requests/ACR-001/review', {
      method: 'POST',
      token: hodToken,
      body: { decision: 'Approved', reviewNote: 'Official hackathon slip checked' },
    });
    assert.equal(acrRes.status, 200);
    assert.equal(acrRes.json.attendanceRecord.status, 'Excused');
    assert.equal(acrRes.json.attendanceRecord.originalStatus, 'Absent');

    // 3. Faculty submits CS-301 Draft -> HOD verifies -> Controller publishes -> Immutable after publish
    const facSubmit = await apiCall(srv.baseUrl, '/grade-sheets/GS-CS301-FA26/submit', {
      method: 'POST',
      token: facToken,
      body: { note: 'Marks ready' },
    });
    assert.equal(facSubmit.status, 200);
    assert.equal(facSubmit.json.gradeSheet.state, 'Submitted');

    const hodVerify = await apiCall(srv.baseUrl, '/grade-sheets/GS-CS301-FA26/dept-verify', {
      method: 'POST',
      token: hodToken,
      body: { decision: 'Verify', note: 'Verified' },
    });
    assert.equal(hodVerify.status, 200);
    assert.equal(hodVerify.json.gradeSheet.state, 'Department reviewed');

    const ctrlPublish = await apiCall(srv.baseUrl, '/results/GS-CS301-FA26/publish', {
      method: 'POST',
      token: ctrlToken,
      body: { note: 'Authorized publication' },
    });
    assert.equal(ctrlPublish.status, 200);
    assert.equal(ctrlPublish.json.gradeSheet.state, 'Published');

    const republish = await apiCall(srv.baseUrl, '/results/GS-CS301-FA26/publish', {
      method: 'POST',
      token: ctrlToken,
      body: { note: 'Duplicate publish' },
    });
    assert.equal(republish.status, 409);

    // Student now sees published CS-301 result and published quizzes list
    const stuSummary = await apiCall(srv.baseUrl, '/student/portal-summary', { token: stuToken });
    assert.equal(stuSummary.status, 200);
    assert.ok(stuSummary.json.publishedResults.some((r: { courseCode: string }) => r.courseCode === 'CS-301'));
    assert.ok(Array.isArray(stuSummary.json.publishedQuizzes) && stuSummary.json.publishedQuizzes.length >= 1);
    assert.ok(typeof stuSummary.json.publishedQuizzes[0].courseCode === 'string');

    // Registrar & Finance overview includes enriched student standing & clearance metadata
    const finOverview = await apiCall(srv.baseUrl, '/finance/overview', { token: finToken });
    assert.equal(finOverview.status, 200);
    assert.ok(Array.isArray(finOverview.json.studentProfiles) && finOverview.json.studentProfiles.length >= 1);
    assert.ok(typeof finOverview.json.studentProfiles[0].departmentName === 'string');
    assert.ok(typeof finOverview.json.studentProfiles[0].programCode === 'string');
    assert.ok(typeof finOverview.json.studentProfiles[0].clearanceStatus === 'string');
    assert.ok(typeof finOverview.json.studentProfiles[0].enrolledCoursesCount === 'number');

    // 4. Finance generates challan (with duplicate guard & idempotency) and reconciles simulated payment
    const challanIdem = 'challan-idem-test-001';
    const newChallan = await apiCall(srv.baseUrl, '/challans', {
      method: 'POST',
      token: stuToken,
      body: { includeOptionalShuttle: false, idempotencyKey: challanIdem },
    });
    assert.equal(newChallan.status, 201);
    const chId = newChallan.json.challan.id;
    const netPaisa = newChallan.json.challan.netPayablePaisa;

    // Retrying with the same idempotencyKey returns existing challan without creating a duplicate
    const idemRetry = await apiCall(srv.baseUrl, '/challans', {
      method: 'POST',
      token: stuToken,
      body: { includeOptionalShuttle: false, idempotencyKey: challanIdem },
    });
    assert.equal(idemRetry.status, 200);
    assert.equal(idemRetry.json.deduplicated, true);
    assert.equal(idemRetry.json.challan.id, chId);

    // Calling again without confirmDuplicate when an open challan exists returns 409 DUPLICATE_OPEN_CHALLAN
    const dupBlocked = await apiCall(srv.baseUrl, '/challans', {
      method: 'POST',
      token: stuToken,
      body: { includeOptionalShuttle: true },
    });
    assert.equal(dupBlocked.status, 409);
    assert.equal(dupBlocked.json.error.code, 'DUPLICATE_OPEN_CHALLAN');
    assert.equal(dupBlocked.json.error.details.existingChallan.id, chId);

    // Explicit confirmDuplicate override allows issuing a supplementary challan
    const dupAllowed = await apiCall(srv.baseUrl, '/challans', {
      method: 'POST',
      token: stuToken,
      body: { includeOptionalShuttle: true, confirmDuplicate: true },
    });
    assert.equal(dupAllowed.status, 201);
    assert.notEqual(dupAllowed.json.challan.id, chId);

    // 4b. Structured simulated payment report + duplicate report guard
    const invalidReport = await apiCall(srv.baseUrl, `/challans/${chId}/simulate-payment-report`, {
      method: 'POST',
      token: stuToken,
      body: { bankChannel: 'NBP', transactionRef: 'ab', paymentDate: 'bad-date' },
    });
    assert.equal(invalidReport.status, 400);

    const validReport = await apiCall(srv.baseUrl, `/challans/${chId}/simulate-payment-report`, {
      method: 'POST',
      token: stuToken,
      body: {
        bankChannel: 'National Bank of Pakistan (NBP) — Gilgit Branch',
        transactionRef: 'NBP-GILGIT-99412',
        paymentDate: '2026-12-16',
        note: 'Counter deposit demo slip',
      },
    });
    assert.equal(validReport.status, 200);
    assert.equal(validReport.json.challan.paymentState, 'Payment reported');
    assert.equal(validReport.json.challan.reportedTransactionRef, 'NBP-GILGIT-99412');

    const dupReport = await apiCall(srv.baseUrl, `/challans/${chId}/simulate-payment-report`, {
      method: 'POST',
      token: stuToken,
      body: {
        bankChannel: 'NBP',
        transactionRef: 'NBP-DUP-99999',
        paymentDate: '2026-12-16',
      },
    });
    assert.equal(dupReport.status, 409);
    assert.equal(dupReport.json.error.code, 'ALREADY_REPORTED');

    // 4c. Quiz attempt idempotency check
    const wsRes = await apiCall(srv.baseUrl, '/offerings/OFF-CS301-FA26/workspace', { token: stuToken });
    assert.equal(wsRes.status, 200);
    const quiz = wsRes.json.quizzes[0];
    assert.ok(quiz && quiz.questions.length > 0);
    const quizAnswers = Object.fromEntries(quiz.questions.map((q: { id: string }) => [q.id, 0]));
    const quizIdem = 'quiz-idem-test-001';
    const q1 = await apiCall(srv.baseUrl, `/quizzes/${quiz.id}/attempts`, {
      method: 'POST',
      token: stuToken,
      body: { answers: quizAnswers, idempotencyKey: quizIdem },
    });
    assert.equal(q1.status, 201);
    const q1Retry = await apiCall(srv.baseUrl, `/quizzes/${quiz.id}/attempts`, {
      method: 'POST',
      token: stuToken,
      body: { answers: quizAnswers, idempotencyKey: quizIdem },
    });
    assert.equal(q1Retry.status, 201);
    assert.equal(q1Retry.json.attempt.receiptId, q1.json.attempt.receiptId);

    const reconciled = await apiCall(srv.baseUrl, `/finance/challans/${chId}/reconcile`, {
      method: 'POST',
      token: finToken,
      body: { action: 'ReconcileClear', reportedAmountPaisa: netPaisa, note: 'Matched demo voucher' },
    });
    assert.equal(reconciled.status, 200);
    assert.equal(reconciled.json.challan.paymentState, 'Cleared');

    // Re-reconciling an already Cleared challan is rejected
    const reReconcile = await apiCall(srv.baseUrl, `/finance/challans/${chId}/reconcile`, {
      method: 'POST',
      token: finToken,
      body: { action: 'ReconcileClear', reportedAmountPaisa: netPaisa, note: 'Duplicate reconcile' },
    });
    assert.equal(reReconcile.status, 409);
    assert.equal(reReconcile.json.error.code, 'ALREADY_CLEARED');

    // 5. Support ticket lifecycle
    const tkt = await apiCall(srv.baseUrl, '/tickets', {
      method: 'POST',
      token: stuToken,
      body: { category: 'LMS Access', priority: 'High', subject: 'Need course access', description: 'Cannot open week 3 slides.' },
    });
    assert.equal(tkt.status, 201);
    const resolvedTkt = await apiCall(srv.baseUrl, `/tickets/${tkt.json.ticket.id}/status`, {
      method: 'PATCH',
      token: itToken,
      body: { status: 'Resolved', comment: 'Access permissions refreshed.', assignToMe: true },
    });
    assert.equal(resolvedTkt.status, 200);
    assert.equal(resolvedTkt.json.ticket.status, 'Resolved');

    // 6. VC Dashboard, KPI Drill-Down & Audit Log reflect all events
    const vcRes = await apiCall(srv.baseUrl, '/analytics/executive', { token: vcToken });
    assert.equal(vcRes.status, 200);
    assert.equal(vcRes.json.meta.aggregateOnly, true);

    const drillDenied = await apiCall(srv.baseUrl, '/analytics/executive/drilldown?metricKey=attendance_rate', {
      token: stuToken,
    });
    assert.equal(drillDenied.status, 403);

    const drillBadKey = await apiCall(srv.baseUrl, '/analytics/executive/drilldown?metricKey=nonexistent_kpi', {
      token: vcToken,
    });
    assert.equal(drillBadKey.status, 400);
    assert.equal(drillBadKey.json.error.code, 'INVALID_METRIC_KEY');

    const drillRes = await apiCall(srv.baseUrl, '/analytics/executive/drilldown?metricKey=attendance_rate', {
      token: vcToken,
    });
    assert.equal(drillRes.status, 200);
    assert.equal(drillRes.json.kpi.metricKey, 'attendance_rate');
    assert.equal(drillRes.json.meta.aggregateOnly, true);
    assert.ok(Array.isArray(drillRes.json.departments) && drillRes.json.departments.length >= 1);
    assert.ok(Array.isArray(drillRes.json.historicalTrend) && drillRes.json.historicalTrend.length >= 3);

    const drillExport = await apiCall(srv.baseUrl, '/analytics/executive/export', {
      method: 'POST',
      token: vcToken,
      body: { metricKey: 'attendance_rate', termId: 'TERM-2026-FALL' },
    });
    assert.equal(drillExport.status, 200);
    assert.equal(drillExport.json.kpi.metricKey, 'attendance_rate');

    const auditRes = await apiCall(srv.baseUrl, '/audit-events', { token: ctrlToken });
    assert.equal(auditRes.status, 200);
    assert.ok(auditRes.json.auditEvents.length >= 5);
    assert.ok(
      auditRes.json.auditEvents.some(
        (ev: { action: string }) => ev.action === 'EXECUTIVE_KPI_DRILLDOWN_EXPORTED'
      )
    );
  } finally {
    await srv.close();
  }
});

test('Faculty Quiz Builder: Draft isolation, MCQ/TF/Short Answer grading, Gradebook sync lock, Duplicate & Archive', async () => {
  const srv = await startTestServer();
  try {
    const stuToken = await loginAs(srv.baseUrl, 'USR-STU-001');
    const facToken = await loginAs(srv.baseUrl, 'USR-FAC-001');
    const ctrlToken = await loginAs(srv.baseUrl, 'USR-CTRL-001');

    // 1. Student cannot create quizzes
    const stuCreate = await apiCall(srv.baseUrl, '/offerings/OFF-CS301-FA26/quizzes', {
      method: 'POST',
      token: stuToken,
      body: {
        title: 'Unauthorized Quiz',
        timeLimitMinutes: 10,
        status: 'Draft',
        questions: [{ type: 'MCQ', prompt: 'Q1?', options: ['A', 'B'], correctOptionIndex: 0, points: 2 }],
      },
    });
    assert.equal(stuCreate.status, 403);

    // 2. Faculty creates a mixed MCQ + True/False + Short Answer quiz in Draft state
    const draftRes = await apiCall(srv.baseUrl, '/offerings/OFF-CS301-FA26/quizzes', {
      method: 'POST',
      token: facToken,
      body: {
        title: 'Routing Protocols Mixed Quiz',
        instructions: 'Answer all questions carefully.',
        cloCode: 'CLO-3',
        ploCode: 'PLO-2',
        timeLimitMinutes: 20,
        maxAttempts: 2,
        dueAt: '2026-12-30T18:00:00.000Z',
        status: 'Draft',
        questions: [
          {
            id: 'Q-MCQ',
            type: 'MCQ',
            prompt: 'Which algorithm does OSPF use internally?',
            options: ['Dijkstra SPF', 'Bellman-Ford', 'Round Robin'],
            correctOptionIndex: 0,
            explanation: 'OSPF is a link-state protocol using Dijkstra SPF.',
            points: 3,
          },
          {
            id: 'Q-TF',
            type: 'TRUE_FALSE',
            prompt: 'TCP guarantees ordered byte delivery.',
            options: ['True', 'False'],
            correctOptionIndex: 0,
            explanation: 'TCP uses sequence numbers to preserve order.',
            points: 2,
          },
          {
            id: 'Q-SA',
            type: 'SHORT_ANSWER',
            prompt: 'Explain why CIDR reduces routing table growth.',
            correctAnswerText: 'Aggregates contiguous prefixes into supernets.',
            points: 5,
          },
        ],
      },
    });
    assert.equal(draftRes.status, 201);
    const quizId = draftRes.json.quiz.id as string;
    assert.equal(draftRes.json.quiz.status, 'Draft');
    assert.equal(draftRes.json.quiz.totalMarks, 10);

    // 3. Draft quiz is hidden from Student workspace and blocked from attempt
    const stuWsDraft = await apiCall(srv.baseUrl, '/offerings/OFF-CS301-FA26/workspace', { token: stuToken });
    assert.equal(stuWsDraft.status, 200);
    assert.equal(stuWsDraft.json.quizzes.some((q: { id: string }) => q.id === quizId), false);

    const blockedAttempt = await apiCall(srv.baseUrl, `/quizzes/${quizId}/attempts`, {
      method: 'POST',
      token: stuToken,
      body: { answers: { 'Q-MCQ': 0, 'Q-TF': 0 }, textAnswers: { 'Q-SA': 'Prefix aggregation.' } },
    });
    assert.equal(blockedAttempt.status, 409);
    assert.equal(blockedAttempt.json.error.code, 'QUIZ_NOT_PUBLISHED');

    // 4. Faculty publishes the quiz -> Student sees it without answer keys
    const pubRes = await apiCall(srv.baseUrl, `/quizzes/${quizId}`, {
      method: 'PATCH',
      token: facToken,
      body: { status: 'Published' },
    });
    assert.equal(pubRes.status, 200);
    assert.equal(pubRes.json.quiz.status, 'Published');
    assert.equal(pubRes.json.quiz.published, true);

    const stuWsPub = await apiCall(srv.baseUrl, '/offerings/OFF-CS301-FA26/workspace', { token: stuToken });
    const stuQuiz = stuWsPub.json.quizzes.find((q: { id: string }) => q.id === quizId);
    assert.ok(stuQuiz);
    assert.equal(stuQuiz.questions[0].correctOptionIndex, undefined);
    assert.equal(stuQuiz.questions[2].correctAnswerText, undefined);

    // 5. Student submits mixed answers -> MCQ/TF auto-scored (5/10) + Pending Manual Review
    const attRes = await apiCall(srv.baseUrl, `/quizzes/${quizId}/attempts`, {
      method: 'POST',
      token: stuToken,
      body: {
        answers: { 'Q-MCQ': 0, 'Q-TF': 0 },
        textAnswers: { 'Q-SA': 'CIDR summarizes adjacent IP blocks into single route prefixes.' },
        idempotencyKey: 'mixed-quiz-attempt-001',
      },
    });
    assert.equal(attRes.status, 201);
    const attemptId = attRes.json.attempt.id as string;
    assert.equal(attRes.json.attempt.score, 5);
    assert.equal(attRes.json.attempt.gradingState, 'Pending Manual Review');

    // 6. Faculty manually grades Short Answer (4 / 5) -> total 9/10 & Graded
    const gradeRes = await apiCall(srv.baseUrl, `/quiz-attempts/${attemptId}/grade`, {
      method: 'POST',
      token: facToken,
      body: { manualScores: { 'Q-SA': 4 } },
    });
    assert.equal(gradeRes.status, 200);
    assert.equal(gradeRes.json.attempt.score, 9);
    assert.equal(gradeRes.json.attempt.gradingState, 'Graded');

    // 7. Sync scores into CS-301 Draft GradeSheet succeeds
    const syncOk = await apiCall(srv.baseUrl, `/quizzes/${quizId}/sync-gradebook`, {
      method: 'POST',
      token: facToken,
      body: {},
    });
    assert.equal(syncOk.status, 200);
    assert.equal(syncOk.json.updatedStudents, 1);
    const stuEntry = syncOk.json.gradeSheet.entries.find(
      (e: { studentId: string }) => e.studentId === 'USR-STU-001'
    );
    assert.equal(stuEntry.quizzesScore, 9);

    // 8. Syncing quiz on a Submitted/locked GradeSheet (OFF-CS305-FA26) returns 409 GRADE_SHEET_LOCKED
    const lockedQuizRes = await apiCall(srv.baseUrl, '/offerings/OFF-CS305-FA26/quizzes', {
      method: 'POST',
      token: facToken,
      body: {
        title: 'Database Locking Check',
        timeLimitMinutes: 10,
        status: 'Published',
        questions: [{ type: 'TRUE_FALSE', prompt: '2PL ensures serializability.', options: ['True', 'False'], correctOptionIndex: 0, points: 5 }],
      },
    });
    assert.equal(lockedQuizRes.status, 201);
    const lockedSync = await apiCall(srv.baseUrl, `/quizzes/${lockedQuizRes.json.quiz.id}/sync-gradebook`, {
      method: 'POST',
      token: facToken,
      body: {},
    });
    assert.equal(lockedSync.status, 409);
    assert.equal(lockedSync.json.error.code, 'GRADE_SHEET_LOCKED');

    // 9. Duplicate & Archive quiz
    const dupRes = await apiCall(srv.baseUrl, `/quizzes/${quizId}/duplicate`, {
      method: 'POST',
      token: facToken,
      body: {},
    });
    assert.equal(dupRes.status, 201);
    assert.equal(dupRes.json.quiz.status, 'Draft');
    assert.ok(String(dupRes.json.quiz.title).endsWith('(Copy)'));

    const archRes = await apiCall(srv.baseUrl, `/quizzes/${quizId}`, {
      method: 'PATCH',
      token: facToken,
      body: { status: 'Archived' },
    });
    assert.equal(archRes.status, 200);
    assert.equal(archRes.json.quiz.status, 'Archived');
    assert.equal(archRes.json.quiz.published, false);

    // Audit trail contains quiz actions
    const auditRes = await apiCall(srv.baseUrl, '/audit-events', { token: ctrlToken });
    assert.equal(auditRes.status, 200);
    assert.ok(
      auditRes.json.auditEvents.some((ev: { action: string }) => ev.action === 'QUIZ_SCORES_SYNCED_TO_GRADEBOOK')
    );
  } finally {
    await srv.close();
  }
});

test('Role-Aware KIU AI Assistant: Faculty end-to-end quiz execution, Audit aiAssisted tag, Student & VC RBAC guards', async () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY; // Ensure deterministic offline verification during automated test suite
  const srv = await startTestServer();
  try {
    const stuToken = await loginAs(srv.baseUrl, 'USR-STU-001');
    const facToken = await loginAs(srv.baseUrl, 'USR-FAC-001');
    const vcToken = await loginAs(srv.baseUrl, 'USR-VC-001');
    const ctrlToken = await loginAs(srv.baseUrl, 'USR-CTRL-001');

    // 1. Faculty prompts AI Assistant to build and assign a 5-question CS-301 quiz
    const chatRes = await apiCall(srv.baseUrl, '/ai/chat', {
      method: 'POST',
      token: facToken,
      body: {
        message: 'Create a 5-question MCQ quiz for CS-301 on Distributed Systems, 10 marks, 15 minutes, due next Friday, and assign it to students.',
        currentRoute: '/faculty/quizzes',
        offeringId: 'OFF-CS301-FA26',
      },
    });
    assert.equal(chatRes.status, 200);
    assert.ok(chatRes.json.proposedAction);
    assert.equal(chatRes.json.proposedAction.actionType, 'CREATE_PUBLISH_QUIZ');
    assert.equal(chatRes.json.proposedAction.payload.questions.length, 5);
    assert.equal(chatRes.json.proposedAction.payload.timeLimitMinutes, 15);
    assert.equal(chatRes.json.proposedAction.payload.status, 'Published');

    // 2. Faculty confirms & executes the proposed AI action
    const execRes = await apiCall(srv.baseUrl, '/ai/execute', {
      method: 'POST',
      token: facToken,
      body: {
        actionType: chatRes.json.proposedAction.actionType,
        payload: chatRes.json.proposedAction.payload,
      },
    });
    assert.equal(execRes.status, 200);
    const createdQuizId = execRes.json.quiz.id as string;
    assert.equal(execRes.json.quiz.published, true);
    assert.equal(execRes.json.quiz.totalMarks, 10);

    // 3. Student immediately sees the AI-created quiz in CS-301 workspace
    const stuWs = await apiCall(srv.baseUrl, '/offerings/OFF-CS301-FA26/workspace', { token: stuToken });
    assert.equal(stuWs.status, 200);
    assert.ok(stuWs.json.quizzes.some((q: { id: string }) => q.id === createdQuizId));

    // 4. Audit log records aiAssisted=true
    const auditRes = await apiCall(srv.baseUrl, '/audit-events', { token: ctrlToken });
    assert.equal(auditRes.status, 200);
    assert.ok(
      auditRes.json.auditEvents.some(
        (ev: { action: string; resourceId: string; aiAssisted?: boolean }) =>
          ev.action === 'AI_QUIZ_CREATED_AND_PUBLISHED' && ev.resourceId === createdQuizId && ev.aiAssisted === true
      )
    );

    // 5. Negative RBAC: Student cannot execute Faculty CREATE_PUBLISH_QUIZ action via /ai/execute
    const stuExecDenied = await apiCall(srv.baseUrl, '/ai/execute', {
      method: 'POST',
      token: stuToken,
      body: {
        actionType: 'CREATE_PUBLISH_QUIZ',
        payload: chatRes.json.proposedAction.payload,
      },
    });
    assert.equal(stuExecDenied.status, 403);

    // 6. VC role is strictly read-only on both /ai/chat and /ai/execute
    const vcChat = await apiCall(srv.baseUrl, '/ai/chat', {
      method: 'POST',
      token: vcToken,
      body: { message: 'Summarize campus attendance and create a quiz for CS-301.' },
    });
    assert.equal(vcChat.status, 200);
    assert.equal(vcChat.json.proposedAction, null);
    assert.ok(vcChat.json.readOnlyNotice);

    const vcExecDenied = await apiCall(srv.baseUrl, '/ai/execute', {
      method: 'POST',
      token: vcToken,
      body: {
        actionType: 'CREATE_SUPPORT_TICKET',
        payload: { category: 'LMS Access', priority: 'Low', subject: 'Test', description: 'Should fail for VC.' },
      },
    });
    assert.equal(vcExecDenied.status, 403);
    assert.equal(vcExecDenied.json.error.code, 'FORBIDDEN_READ_ONLY');
  } finally {
    await srv.close();
    if (originalGeminiKey !== undefined) {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    }
  }
});

