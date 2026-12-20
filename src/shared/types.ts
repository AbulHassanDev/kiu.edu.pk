export type RoleCode =
  | 'STUDENT'
  | 'FACULTY'
  | 'HOD'
  | 'DEAN'
  | 'CONTROLLER'
  | 'QEC'
  | 'FINANCE'
  | 'REGISTRAR'
  | 'IT_SUPPORT'
  | 'SYSTEM_ADMIN'
  | 'VC';

export type AccountStatus = 'ACTIVE' | 'SUSPENDED' | 'PENDING_ACTIVATION';

export type CoursePublicationState = 'Draft' | 'Review' | 'Published' | 'Archived';

export type SubmissionWorkflowState =
  | 'Draft'
  | 'Uploading'
  | 'Submitted'
  | 'Late'
  | 'Graded'
  | 'Feedback released';

export type AttendanceStatus = 'Present' | 'Absent' | 'Late' | 'Excused';

export type AttendanceSessionState =
  | 'Open'
  | 'Submitted'
  | 'Correction requested'
  | 'Approved'
  | 'Rejected'
  | 'Locked';

export type GradeSheetState =
  | 'Draft'
  | 'Submitted'
  | 'Department reviewed'
  | 'Exam validated'
  | 'Approved'
  | 'Published'
  | 'Amended';

export type ChallanState =
  | 'Draft'
  | 'Issued'
  | 'Awaiting payment'
  | 'Payment reported'
  | 'Reconciled'
  | 'Cleared'
  | 'Exception'
  | 'Refunded';

export type TicketState =
  | 'Open'
  | 'Triaged'
  | 'Assigned'
  | 'In progress'
  | 'Waiting'
  | 'Resolved'
  | 'Closed'
  | 'Reopened';

export type TicketPriority = 'Low' | 'Medium' | 'High' | 'Urgent';

export type SyncStateLabel =
  | 'Saved on this device'
  | 'Pending sync'
  | 'Syncing'
  | 'Submitted'
  | 'Needs attention'
  | 'Sync failed';

export interface User {
  id: string;
  authUid: string;
  email: string;
  displayName: string;
  status: AccountStatus;
  mfaEnabled: boolean;
  createdAt: string;
  lastLoginAt: string;
}

export interface RoleAssignment {
  id: string;
  userId: string;
  role: RoleCode;
  campusId?: string;
  facultyId?: string;
  departmentId?: string;
  validFrom: string;
  validTo?: string;
  grantedBy: string;
  active: boolean;
}

export interface StudentProfile {
  id: string;
  userId: string;
  studentNumber: string; // e.g., DEMO-2026-001
  programId: string;
  cohortId: string;
  campusId: string;
  departmentId: string;
  semesterNumber: number;
  cgpa: number;
  status: 'Active' | 'Probation' | 'Graduated' | 'Suspended';
}

export interface StaffProfile {
  id: string;
  userId: string;
  staffNumber: string;
  campusId: string;
  facultyId: string;
  departmentId: string;
  designation: string;
  status: 'Active' | 'On Leave' | 'Inactive';
}

export interface Campus {
  id: string;
  code: string;
  name: string;
  location: string;
  active: boolean;
}

export interface FacultyUnit {
  id: string;
  code: string;
  name: string;
  campusId: string;
  deanUserId?: string;
  active: boolean;
}

export interface Department {
  id: string;
  code: string;
  name: string;
  facultyId: string;
  campusId: string;
  hodUserId?: string;
  active: boolean;
}

export interface Program {
  id: string;
  code: string;
  title: string;
  departmentId: string;
  creditHoursRequired: number;
  curriculumVersion: string;
  active: boolean;
}

export interface AcademicTerm {
  id: string;
  code: string;
  year: number;
  semester: 'Fall' | 'Spring' | 'Summer';
  startDate: string;
  endDate: string;
  registrationOpen: boolean;
  status: 'Planned' | 'Active' | 'Completed';
}

export interface Course {
  id: string;
  programId: string;
  departmentId: string;
  courseCode: string;
  title: string;
  creditHours: number;
  prerequisites: string[];
  curriculumVersion: string;
  description: string;
}

export interface WeeklyModule {
  weekNumber: number;
  title: string;
  summary: string;
  closMapped: string[];
}

export interface CourseOffering {
  id: string;
  courseId: string;
  termId: string;
  campusId: string;
  departmentId: string;
  section: string;
  instructorIds: string[];
  capacity: number;
  scheduleSlot: string;
  room: string;
  publishedState: CoursePublicationState;
  weeklyModules: WeeklyModule[];
  clos: Array<{ code: string; statement: string; ploCode: string }>;
}

export interface Enrollment {
  id: string;
  studentId: string;
  offeringId: string;
  termId: string;
  status: 'Enrolled' | 'Waitlisted' | 'Dropped' | 'Completed';
  enrolledAt: string;
  sourceSystemId: string;
}

export interface CourseMaterial {
  id: string;
  offeringId: string;
  weekNumber: number;
  title: string;
  type: 'PDF' | 'Slides' | 'Reading' | 'Dataset' | 'Link';
  fileSizeKb: number;
  objectStoragePath: string;
  visibility: 'Enrolled' | 'Draft';
  publishedAt: string;
  createdBy: string;
}

export interface LectureItem {
  id: string;
  offeringId: string;
  weekNumber: number;
  title: string;
  durationMinutes: number;
  lowBandwidthSizeMb: number;
  hdAvailable: boolean;
  transcriptAvailable: boolean;
  publishedAt: string;
}

export interface DiscussionPost {
  id: string;
  offeringId: string;
  authorId: string;
  authorDisplayName: string;
  authorRoleLabel: string;
  title: string;
  body: string;
  isAnnouncement: boolean;
  createdAt: string;
}

export interface AttendanceSession {
  id: string;
  offeringId: string;
  sessionAt: string;
  topic: string;
  state: AttendanceSessionState;
  markedBy: string;
  submittedAt?: string;
  idempotencyKey?: string;
}

export interface AttendanceRecord {
  id: string;
  sessionId: string;
  offeringId: string;
  studentId: string;
  status: AttendanceStatus;
  originalStatus: AttendanceStatus;
  markedBy: string;
  updatedAt: string;
}

export interface AttendanceCorrectionRequest {
  id: string;
  sessionId: string;
  recordId: string;
  offeringId: string;
  studentId: string;
  priorStatus: AttendanceStatus;
  requestedStatus: AttendanceStatus;
  reason: string;
  requestedBy: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  reviewedBy?: string;
  reviewNote?: string;
  createdAt: string;
  reviewedAt?: string;
}

export interface RubricCriterion {
  id: string;
  title: string;
  maxPoints: number;
  description: string;
}

export interface Rubric {
  id: string;
  offeringId: string;
  title: string;
  criteria: RubricCriterion[];
}

export interface Assignment {
  id: string;
  offeringId: string;
  title: string;
  instructions: string;
  dueAt: string;
  maxMarks: number;
  allowedFileTypes: string[];
  maxSizeMb: number;
  maxAttempts: number;
  rubricId: string;
  createdBy: string;
  createdAt: string;
}

export interface Submission {
  id: string;
  assignmentId: string;
  offeringId: string;
  studentId: string;
  attemptNumber: number;
  textResponse: string;
  fileName: string;
  fileType: string;
  fileSizeKb: number;
  submittedAt: string;
  receiptId: string;
  status: SubmissionWorkflowState;
  rubricScores?: Record<string, number>;
  score?: number;
  feedback?: string;
  gradedBy?: string;
  gradedAt?: string;
}

export type QuizQuestionType = 'MCQ' | 'TRUE_FALSE' | 'SHORT_ANSWER';
export type QuizStatus = 'Draft' | 'Published' | 'Archived';

export interface QuizQuestion {
  id: string;
  type?: QuizQuestionType;
  prompt: string;
  options: string[];
  correctOptionIndex: number;
  correctAnswerText?: string;
  explanation?: string;
  points: number;
}

export interface Quiz {
  id: string;
  offeringId: string;
  title: string;
  instructions?: string;
  cloCode?: string;
  ploCode?: string;
  timeLimitMinutes: number;
  totalMarks?: number;
  passingMarks?: number;
  maxAttempts: number;
  dueAt?: string;
  status?: QuizStatus;
  isLowStakes: boolean;
  published: boolean;
  createdBy?: string;
  createdAt?: string;
  updatedAt?: string;
  questions: QuizQuestion[];
}

export interface QuizAttempt {
  id: string;
  quizId: string;
  offeringId: string;
  studentId: string;
  answers: Record<string, number>;
  textAnswers?: Record<string, string>;
  manualScores?: Record<string, number>;
  gradingState?: 'Auto-Graded' | 'Pending Manual Review' | 'Graded';
  gradedBy?: string;
  gradedAt?: string;
  syncedToGradebookAt?: string;
  score: number;
  maxScore: number;
  submittedAt: string;
  receiptId: string;
  idempotencyKey?: string;
}

export interface GradeComponentScore {
  studentId: string;
  assignmentsScore: number; // out of 30
  quizzesScore: number; // out of 10
  midtermScore: number; // out of 20
  finalExamScore: number; // out of 40
  totalScore: number; // out of 100
  letterGrade: string;
  gradePoints: number;
  remarks?: string;
}

export interface GradeApprovalStep {
  actorId: string;
  actorRole: RoleCode;
  action: 'Submitted' | 'Department reviewed' | 'Exam validated' | 'Approved' | 'Published' | 'Returned';
  note: string;
  timestamp: string;
}

export interface GradeSheet {
  id: string;
  offeringId: string;
  termId: string;
  departmentId: string;
  state: GradeSheetState;
  entries: GradeComponentScore[];
  submittedBy?: string;
  submittedAt?: string;
  reviewerChain: GradeApprovalStep[];
  updatedAt: string;
}

export interface Exam {
  id: string;
  termId: string;
  offeringId: string;
  courseCode: string;
  courseTitle: string;
  examType: 'Midterm' | 'Final';
  examDate: string;
  startTime: string;
  room: string;
  invigilator: string;
  minAttendancePct: number;
  requireFeeClearance: boolean;
}

export interface ResultRecord {
  id: string;
  termId: string;
  offeringId: string;
  studentId: string;
  totalMarks: number;
  letterGrade: string;
  gradePoints: number;
  creditHours: number;
  publicationState: 'Unpublished' | 'Published' | 'Amended';
  publishedBy?: string;
  publishedAt?: string;
  amendmentCaseId?: string;
}

export interface ResultAmendmentCase {
  id: string;
  resultId: string;
  offeringId: string;
  studentId: string;
  priorMarks: number;
  requestedMarks: number;
  reason: string;
  requestedBy: string;
  status: 'Pending' | 'Approved' | 'Rejected';
  approvedBy?: string;
  createdAt: string;
  resolvedAt?: string;
}

export interface FeeHead {
  id: string;
  code: string;
  title: string;
  amountPaisa: number; // Integer minor units (1 PKR = 100 paisa)
  mandatory: boolean;
  termApplicable: boolean;
  active: boolean;
}

export interface FeeAccount {
  id: string;
  studentId: string;
  termId: string;
  totalAssessedPaisa: number;
  scholarshipDiscountPaisa: number;
  totalClearedPaisa: number;
  balancePaisa: number;
  clearanceStatus: 'Cleared' | 'Pending' | 'Blocked';
  updatedAt: string;
}

export interface Challan {
  id: string;
  referenceNumber: string;
  studentId: string;
  termId: string;
  feeLines: Array<{ headCode: string; title: string; amountPaisa: number }>;
  discountPaisa: number;
  netPayablePaisa: number;
  dueDate: string;
  paymentState: ChallanState;
  simulatedChannel?: string;
  simulatedPaymentRef?: string;
  reportedBank?: string;
  reportedTransactionRef?: string;
  reportedPaymentDate?: string;
  reportedNote?: string;
  reportedAt?: string;
  reconciliationRef?: string;
  issuedBy: string;
  idempotencyKey?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReconciliationRecord {
  id: string;
  challanId: string;
  challanReference: string;
  studentId: string;
  reportedAmountPaisa: number;
  expectedAmountPaisa: number;
  status: 'Matched' | 'Exception' | 'Resolved';
  exceptionReason?: string;
  reconciledBy: string;
  reconciledAt: string;
}

export interface TranscriptRequest {
  id: string;
  studentId: string;
  purpose: string;
  feeCleared: boolean;
  academicEligible: boolean;
  status: 'Requested' | 'Dept Verified' | 'Exam Approved' | 'Issued';
  documentRef?: string;
  requestedAt: string;
  updatedAt: string;
}

export interface QecSurvey {
  id: string;
  termId: string;
  offeringId: string;
  title: string;
  status: 'Active' | 'Closed';
  responseCount: number;
  avgRatingOutOf5: number;
  summaryComment: string;
  createdBy: string;
}

export interface CloPloMapping {
  id: string;
  programId: string;
  courseId: string;
  cloCode: string;
  ploCode: string;
  targetAttainmentPct: number;
  measuredAttainmentPct: number;
  evidenceTitle: string;
  evidenceRef: string;
  verifiedByQec: boolean;
}

export interface ProgramReview {
  id: string;
  programId: string;
  departmentId: string;
  reviewCycle: string;
  findingTitle: string;
  actionPlan: string;
  ownerRole: string;
  dueDate: string;
  status: 'Planned' | 'In Progress' | 'Completed';
}

export interface SupportTicket {
  id: string;
  ticketNumber: string;
  requesterId: string;
  category: 'LMS Access' | 'Enrollment' | 'Fee Challan' | 'Exam / Admit Card' | 'Connectivity / Sync' | 'Account Recovery';
  priority: TicketPriority;
  queue: string;
  subject: string;
  description: string;
  status: TicketState;
  assigneeId?: string;
  slaTargetHours: number;
  slaBreached: boolean;
  comments: Array<{
    id: string;
    authorId: string;
    authorLabel: string;
    isInternal: boolean;
    body: string;
    createdAt: string;
  }>;
  resolutionFeedback?: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationItem {
  id: string;
  recipientId: string;
  channel: 'In-App' | 'Email-Adapter' | 'SMS-Adapter';
  title: string;
  message: string;
  deliveryState: 'Delivered' | 'Queued' | 'Read';
  createdAt: string;
  readAt?: string;
}

export interface AuditEvent {
  id: string;
  actorId: string;
  actorRole: RoleCode;
  action: string;
  resourceType: string;
  resourceId: string;
  timestamp: string;
  reason: string;
  requestId: string;
  beforeSummary: string;
  afterSummary: string;
  aiAssisted?: boolean;
}

export interface DomainEventRecord {
  id: string;
  eventType:
    | 'StudentEnrolled'
    | 'CoursePublished'
    | 'AssignmentSubmitted'
    | 'AttendanceSubmitted'
    | 'GradeSubmittedForApproval'
    | 'ResultPublished'
    | 'FeeChallanIssued'
    | 'PaymentReconciled';
  resourceId: string;
  emittedAt: string;
  consumersNotified: string[];
  status: 'Processed';
}

export interface KpiSnapshot {
  metricKey: string;
  label: string;
  value: number;
  unit: string;
  target: string;
  period: string;
  sourceVersion: string;
  owner: string;
  generatedAt: string;
  qualityStatus: 'Verified Demo' | 'Pilot Estimate';
}

export interface ExecutiveKpiDepartmentRow {
  departmentId: string;
  departmentCode: string;
  departmentName: string;
  campusName: string;
  value: number;
  unit: string;
  detail: string;
  status: 'On Target' | 'Monitor' | 'Below Target';
}

export interface ExecutiveKpiTrendPoint {
  period: string;
  value: number;
  target: number;
  sourceType: 'Historical Baseline' | 'Live Term Ledger';
  note: string;
}

export interface ExecutiveKpiDrilldown {
  kpi: KpiSnapshot;
  numericTarget: number;
  summaryNote: string;
  departments: ExecutiveKpiDepartmentRow[];
  historicalTrend: ExecutiveKpiTrendPoint[];
  meta: {
    demoMode: true;
    aggregateOnly: true;
    source: string;
    period: string;
    lastUpdated: string;
  };
}

export type AiActionType =
  | 'CREATE_PUBLISH_QUIZ'
  | 'CREATE_ASSIGNMENT'
  | 'CREATE_COURSE_MODULE'
  | 'CREATE_SUPPORT_TICKET'
  | 'DRAFT_EXAM_SCHEDULE'
  | 'TRIAGE_SUPPORT_TICKET';

export interface AiProposedAction {
  actionType: AiActionType;
  title: string;
  summary: string;
  targetLabel: string;
  confirmLabel: string;
  payload: Record<string, unknown>;
}

export interface AiChatResponse {
  reply: string;
  insights?: string[];
  proposedAction?: AiProposedAction | null;
  readOnlyNotice?: string;
  mode: 'gemini' | 'structured-fallback';
}

export interface AuthenticatedSession {
  token: string;
  user: User;
  activeAssignment: RoleAssignment;
  allAssignments: RoleAssignment[];
  studentProfile?: StudentProfile;
  staffProfile?: StaffProfile;
  notifications?: NotificationItem[];
  demoMode: boolean;
}
