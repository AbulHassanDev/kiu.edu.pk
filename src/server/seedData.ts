import type {
  AcademicTerm,
  Assignment,
  AttendanceCorrectionRequest,
  AttendanceRecord,
  AttendanceSession,
  AuditEvent,
  Campus,
  Challan,
  CloPloMapping,
  Course,
  CourseMaterial,
  CourseOffering,
  Department,
  DiscussionPost,
  DomainEventRecord,
  Enrollment,
  Exam,
  FacultyUnit,
  FeeAccount,
  FeeHead,
  GradeSheet,
  LectureItem,
  NotificationItem,
  Program,
  ProgramReview,
  QecSurvey,
  Quiz,
  QuizAttempt,
  ReconciliationRecord,
  ResultAmendmentCase,
  ResultRecord,
  RoleAssignment,
  Rubric,
  StaffProfile,
  StudentProfile,
  Submission,
  SupportTicket,
  TranscriptRequest,
  User,
} from '../shared/types.ts';
import { computeGradeEntry } from '../shared/calculations.ts';

export interface CampusDatabaseState {
  schemaVersion: number;
  users: User[];
  roleAssignments: RoleAssignment[];
  studentProfiles: StudentProfile[];
  staffProfiles: StaffProfile[];
  campuses: Campus[];
  faculties: FacultyUnit[];
  departments: Department[];
  programs: Program[];
  academicTerms: AcademicTerm[];
  courses: Course[];
  courseOfferings: CourseOffering[];
  enrollments: Enrollment[];
  courseMaterials: CourseMaterial[];
  lectures: LectureItem[];
  discussions: DiscussionPost[];
  attendanceSessions: AttendanceSession[];
  attendanceRecords: AttendanceRecord[];
  attendanceCorrectionRequests: AttendanceCorrectionRequest[];
  rubrics: Rubric[];
  assignments: Assignment[];
  submissions: Submission[];
  quizzes: Quiz[];
  quizAttempts: QuizAttempt[];
  gradeSheets: GradeSheet[];
  exams: Exam[];
  results: ResultRecord[];
  resultAmendmentCases: ResultAmendmentCase[];
  feeHeads: FeeHead[];
  feeAccounts: FeeAccount[];
  challans: Challan[];
  reconciliationRecords: ReconciliationRecord[];
  transcriptRequests: TranscriptRequest[];
  qecSurveys: QecSurvey[];
  cloPloMappings: CloPloMapping[];
  programReviews: ProgramReview[];
  tickets: SupportTicket[];
  notifications: NotificationItem[];
  auditEvents: AuditEvent[];
  domainEvents: DomainEventRecord[];
  idempotencyKeys: Record<string, { endpoint: string; response: unknown; createdAt: string }>;
}

export function createSeedDatabase(): CampusDatabaseState {
  const now = '2026-12-15T09:00:00.000Z';

  const campuses: Campus[] = [
    { id: 'CMP-GILGIT', code: 'GLT', name: 'Main Campus Gilgit', location: 'University Road, Gilgit', active: true },
    { id: 'CMP-HUNZA', code: 'HNZ', name: 'Hunza Sub-Campus', location: 'Karimabad, Hunza', active: true },
  ];

  const faculties: FacultyUnit[] = [
    { id: 'FAC-CSIT', code: 'FCSIT', name: 'Faculty of Computing & Information Sciences', campusId: 'CMP-GILGIT', deanUserId: 'USR-DEAN-001', active: true },
    { id: 'FAC-MGMT', code: 'FMSS', name: 'Faculty of Management & Social Sciences', campusId: 'CMP-HUNZA', active: true },
    { id: 'FAC-NAT', code: 'FNS', name: 'Faculty of Natural Sciences', campusId: 'CMP-GILGIT', active: true },
  ];

  const departments: Department[] = [
    { id: 'DEPT-CS', code: 'CS', name: 'Computer Science', facultyId: 'FAC-CSIT', campusId: 'CMP-GILGIT', hodUserId: 'USR-HOD-001', active: true },
    { id: 'DEPT-SE', code: 'SE', name: 'Software Engineering', facultyId: 'FAC-CSIT', campusId: 'CMP-GILGIT', hodUserId: 'USR-HOD-001', active: true },
    { id: 'DEPT-BBA', code: 'BBA', name: 'Business Administration', facultyId: 'FAC-MGMT', campusId: 'CMP-HUNZA', active: true },
    { id: 'DEPT-MATH', code: 'MATH', name: 'Mathematics', facultyId: 'FAC-NAT', campusId: 'CMP-GILGIT', active: true },
    { id: 'DEPT-ENV', code: 'ENV', name: 'Environmental Sciences', facultyId: 'FAC-NAT', campusId: 'CMP-GILGIT', active: true },
  ];

  const programs: Program[] = [
    { id: 'PRG-BSCS', code: 'BSCS', title: 'BS Computer Science', departmentId: 'DEPT-CS', creditHoursRequired: 132, curriculumVersion: '2024-v2', active: true },
    { id: 'PRG-BSSE', code: 'BSSE', title: 'BS Software Engineering', departmentId: 'DEPT-SE', creditHoursRequired: 134, curriculumVersion: '2024-v2', active: true },
    { id: 'PRG-BBA', code: 'BBA', title: 'Bachelor of Business Administration', departmentId: 'DEPT-BBA', creditHoursRequired: 128, curriculumVersion: '2023-v1', active: true },
    { id: 'PRG-BSMATH', code: 'BS-MATH', title: 'BS Mathematics', departmentId: 'DEPT-MATH', creditHoursRequired: 130, curriculumVersion: '2024-v1', active: true },
  ];

  const academicTerms: AcademicTerm[] = [
    { id: 'TERM-2026-FALL', code: 'FALL-2026', year: 2026, semester: 'Fall', startDate: '2026-09-01', endDate: '2027-01-15', registrationOpen: true, status: 'Active' },
    { id: 'TERM-2026-SPRING', code: 'SPRING-2026', year: 2026, semester: 'Spring', startDate: '2026-02-01', endDate: '2026-06-20', registrationOpen: false, status: 'Completed' },
  ];

  const users: User[] = [
    { id: 'USR-STU-001', authUid: 'demo-auth-stu-001', email: 'amina.karim.demo@kiu.edu.pk', displayName: 'Amina Karim (Demo)', status: 'ACTIVE', mfaEnabled: false, createdAt: now, lastLoginAt: now },
    { id: 'USR-STU-002', authUid: 'demo-auth-stu-002', email: 'tariq.mahmood.demo@kiu.edu.pk', displayName: 'Tariq Mahmood (Demo)', status: 'ACTIVE', mfaEnabled: false, createdAt: now, lastLoginAt: now },
    { id: 'USR-STU-003', authUid: 'demo-auth-stu-003', email: 'zoya.ali.demo@kiu.edu.pk', displayName: 'Zoya Ali (Demo)', status: 'ACTIVE', mfaEnabled: false, createdAt: now, lastLoginAt: now },
    { id: 'USR-FAC-001', authUid: 'demo-auth-fac-001', email: 'salman.abbas.demo@kiu.edu.pk', displayName: 'Dr. Salman Abbas (Demo)', status: 'ACTIVE', mfaEnabled: true, createdAt: now, lastLoginAt: now },
    { id: 'USR-FAC-002', authUid: 'demo-auth-fac-002', email: 'mehreen.jahan.demo@kiu.edu.pk', displayName: 'Ms. Mehreen Jahan (Demo)', status: 'ACTIVE', mfaEnabled: true, createdAt: now, lastLoginAt: now },
    { id: 'USR-HOD-001', authUid: 'demo-auth-hod-001', email: 'nadia.baig.demo@kiu.edu.pk', displayName: 'Prof. Dr. Nadia Baig (Demo)', status: 'ACTIVE', mfaEnabled: true, createdAt: now, lastLoginAt: now },
    { id: 'USR-DEAN-001', authUid: 'demo-auth-dean-001', email: 'farooq.hussain.demo@kiu.edu.pk', displayName: 'Prof. Dr. Farooq Hussain (Demo)', status: 'ACTIVE', mfaEnabled: true, createdAt: now, lastLoginAt: now },
    { id: 'USR-CTRL-001', authUid: 'demo-auth-ctrl-001', email: 'controller.demo@kiu.edu.pk', displayName: 'Tariq Aziz — Controller (Demo)', status: 'ACTIVE', mfaEnabled: true, createdAt: now, lastLoginAt: now },
    { id: 'USR-QEC-001', authUid: 'demo-auth-qec-001', email: 'saima.mir.demo@kiu.edu.pk', displayName: 'Dr. Saima Mir — QEC (Demo)', status: 'ACTIVE', mfaEnabled: true, createdAt: now, lastLoginAt: now },
    { id: 'USR-FIN-001', authUid: 'demo-auth-fin-001', email: 'kamran.ali.demo@kiu.edu.pk', displayName: 'Kamran Ali — Finance (Demo)', status: 'ACTIVE', mfaEnabled: true, createdAt: now, lastLoginAt: now },
    { id: 'USR-REG-001', authUid: 'demo-auth-reg-001', email: 'zubair.shah.demo@kiu.edu.pk', displayName: 'Zubair Shah — Registrar (Demo)', status: 'ACTIVE', mfaEnabled: true, createdAt: now, lastLoginAt: now },
    { id: 'USR-IT-001', authUid: 'demo-auth-it-001', email: 'bilal.karim.demo@kiu.edu.pk', displayName: 'Bilal Karim — IT Desk (Demo)', status: 'ACTIVE', mfaEnabled: true, createdAt: now, lastLoginAt: now },
    { id: 'USR-SYS-001', authUid: 'demo-auth-sys-001', email: 'imran.raza.demo@kiu.edu.pk', displayName: 'Imran Raza — SysAdmin (Demo)', status: 'ACTIVE', mfaEnabled: true, createdAt: now, lastLoginAt: now },
    { id: 'USR-VC-001', authUid: 'demo-auth-vc-001', email: 'vc.demo@kiu.edu.pk', displayName: 'Prof. Dr. Aslam Khan — VC (Demo)', status: 'ACTIVE', mfaEnabled: true, createdAt: now, lastLoginAt: now },
  ];

  const roleAssignments: RoleAssignment[] = [
    { id: 'RA-001', userId: 'USR-STU-001', role: 'STUDENT', campusId: 'CMP-GILGIT', departmentId: 'DEPT-CS', validFrom: '2024-09-01', grantedBy: 'USR-REG-001', active: true },
    { id: 'RA-002', userId: 'USR-STU-002', role: 'STUDENT', campusId: 'CMP-HUNZA', departmentId: 'DEPT-BBA', validFrom: '2025-09-01', grantedBy: 'USR-REG-001', active: true },
    { id: 'RA-003', userId: 'USR-STU-003', role: 'STUDENT', campusId: 'CMP-GILGIT', departmentId: 'DEPT-CS', validFrom: '2024-09-01', grantedBy: 'USR-REG-001', active: true },
    { id: 'RA-004', userId: 'USR-FAC-001', role: 'FACULTY', campusId: 'CMP-GILGIT', facultyId: 'FAC-CSIT', departmentId: 'DEPT-CS', validFrom: '2022-01-01', grantedBy: 'USR-REG-001', active: true },
    { id: 'RA-005', userId: 'USR-FAC-002', role: 'FACULTY', campusId: 'CMP-HUNZA', facultyId: 'FAC-MGMT', departmentId: 'DEPT-BBA', validFrom: '2023-01-01', grantedBy: 'USR-REG-001', active: true },
    { id: 'RA-006', userId: 'USR-HOD-001', role: 'HOD', campusId: 'CMP-GILGIT', facultyId: 'FAC-CSIT', departmentId: 'DEPT-CS', validFrom: '2024-01-01', grantedBy: 'USR-REG-001', active: true },
    { id: 'RA-007', userId: 'USR-DEAN-001', role: 'DEAN', campusId: 'CMP-GILGIT', facultyId: 'FAC-CSIT', validFrom: '2023-06-01', grantedBy: 'USR-VC-001', active: true },
    { id: 'RA-008', userId: 'USR-CTRL-001', role: 'CONTROLLER', campusId: 'CMP-GILGIT', validFrom: '2023-01-01', grantedBy: 'USR-VC-001', active: true },
    { id: 'RA-009', userId: 'USR-QEC-001', role: 'QEC', campusId: 'CMP-GILGIT', validFrom: '2023-01-01', grantedBy: 'USR-VC-001', active: true },
    { id: 'RA-010', userId: 'USR-FIN-001', role: 'FINANCE', campusId: 'CMP-GILGIT', validFrom: '2023-01-01', grantedBy: 'USR-VC-001', active: true },
    { id: 'RA-011', userId: 'USR-REG-001', role: 'REGISTRAR', campusId: 'CMP-GILGIT', validFrom: '2023-01-01', grantedBy: 'USR-VC-001', active: true },
    { id: 'RA-012', userId: 'USR-IT-001', role: 'IT_SUPPORT', campusId: 'CMP-GILGIT', validFrom: '2024-01-01', grantedBy: 'USR-SYS-001', active: true },
    { id: 'RA-013', userId: 'USR-SYS-001', role: 'SYSTEM_ADMIN', campusId: 'CMP-GILGIT', validFrom: '2022-01-01', grantedBy: 'USR-VC-001', active: true },
    { id: 'RA-014', userId: 'USR-VC-001', role: 'VC', campusId: 'CMP-GILGIT', validFrom: '2022-01-01', grantedBy: 'USR-SYS-001', active: true },
  ];

  const studentProfiles: StudentProfile[] = [
    { id: 'SP-001', userId: 'USR-STU-001', studentNumber: 'DEMO-2026-001', programId: 'PRG-BSCS', cohortId: 'FA24-CS', campusId: 'CMP-GILGIT', departmentId: 'DEPT-CS', semesterNumber: 5, cgpa: 3.65, status: 'Active' },
    { id: 'SP-002', userId: 'USR-STU-002', studentNumber: 'DEMO-2026-002', programId: 'PRG-BBA', cohortId: 'FA25-BBA', campusId: 'CMP-HUNZA', departmentId: 'DEPT-BBA', semesterNumber: 3, cgpa: 3.18, status: 'Active' },
    { id: 'SP-003', userId: 'USR-STU-003', studentNumber: 'DEMO-2026-003', programId: 'PRG-BSCS', cohortId: 'FA24-CS', campusId: 'CMP-GILGIT', departmentId: 'DEPT-CS', semesterNumber: 5, cgpa: 3.42, status: 'Active' },
  ];

  const staffProfiles: StaffProfile[] = [
    { id: 'STF-001', userId: 'USR-FAC-001', staffNumber: 'STF-DEMO-101', campusId: 'CMP-GILGIT', facultyId: 'FAC-CSIT', departmentId: 'DEPT-CS', designation: 'Assistant Professor', status: 'Active' },
    { id: 'STF-002', userId: 'USR-FAC-002', staffNumber: 'STF-DEMO-102', campusId: 'CMP-HUNZA', facultyId: 'FAC-MGMT', departmentId: 'DEPT-BBA', designation: 'Lecturer', status: 'Active' },
    { id: 'STF-003', userId: 'USR-HOD-001', staffNumber: 'STF-DEMO-103', campusId: 'CMP-GILGIT', facultyId: 'FAC-CSIT', departmentId: 'DEPT-CS', designation: 'Professor & HOD', status: 'Active' },
    { id: 'STF-004', userId: 'USR-DEAN-001', staffNumber: 'STF-DEMO-104', campusId: 'CMP-GILGIT', facultyId: 'FAC-CSIT', departmentId: 'DEPT-CS', designation: 'Dean FCSIT', status: 'Active' },
  ];

  const courses: Course[] = [
    {
      id: 'CRS-CS301',
      programId: 'PRG-BSCS',
      departmentId: 'DEPT-CS',
      courseCode: 'CS-301',
      title: 'Distributed Systems & Cloud Computing',
      creditHours: 3,
      prerequisites: ['CS-201'],
      curriculumVersion: '2024-v2',
      description: 'Consensus, replication, fault tolerance, and low-bandwidth resilient distributed services.',
    },
    {
      id: 'CRS-CS305',
      programId: 'PRG-BSCS',
      departmentId: 'DEPT-CS',
      courseCode: 'CS-305',
      title: 'Database Management Systems',
      creditHours: 4,
      prerequisites: ['CS-202'],
      curriculumVersion: '2024-v2',
      description: 'Relational algebra, normalization, ACID transactions, indexing, and query optimization.',
    },
    {
      id: 'CRS-SE302',
      programId: 'PRG-BSSE',
      departmentId: 'DEPT-SE',
      courseCode: 'SE-302',
      title: 'Software Quality Assurance',
      creditHours: 3,
      prerequisites: ['SE-201'],
      curriculumVersion: '2024-v2',
      description: 'Verification, test automation, accessibility auditing, and institutional compliance.',
    },
    {
      id: 'CRS-BBA204',
      programId: 'PRG-BBA',
      departmentId: 'DEPT-BBA',
      courseCode: 'BBA-204',
      title: 'Mountain Tourism & Sustainable Enterprise',
      creditHours: 3,
      prerequisites: ['BBA-101'],
      curriculumVersion: '2023-v1',
      description: 'Regional enterprise economics, hospitality supply chains, and sustainability in Gilgit-Baltistan.',
    },
    {
      id: 'CRS-CS201',
      programId: 'PRG-BSCS',
      departmentId: 'DEPT-CS',
      courseCode: 'CS-201',
      title: 'Data Structures & Algorithms',
      creditHours: 4,
      prerequisites: ['CS-102'],
      curriculumVersion: '2024-v2',
      description: 'Trees, graphs, asymptotic analysis, and algorithmic problem solving.',
    },
  ];

  const courseOfferings: CourseOffering[] = [
    {
      id: 'OFF-CS301-FA26',
      courseId: 'CRS-CS301',
      termId: 'TERM-2026-FALL',
      campusId: 'CMP-GILGIT',
      departmentId: 'DEPT-CS',
      section: 'A',
      instructorIds: ['USR-FAC-001'],
      capacity: 45,
      scheduleSlot: 'Mon / Wed · 09:00 - 10:30',
      room: 'Academic Block B-204',
      publishedState: 'Published',
      clos: [
        { code: 'CLO-1', statement: 'Model consistency and failure modes in distributed networks', ploCode: 'PLO-2' },
        { code: 'CLO-2', statement: 'Design offline-resilient client-server synchronization protocols', ploCode: 'PLO-3' },
      ],
      weeklyModules: [
        { weekNumber: 1, title: 'Foundations & Network Partitions', summary: 'Partial failures, clock skew, and latency budgets in regional networks.', closMapped: ['CLO-1'] },
        { weekNumber: 2, title: 'Replication & Idempotent APIs', summary: 'Leader-follower replication, idempotency keys, and retry safety.', closMapped: ['CLO-1', 'CLO-2'] },
        { weekNumber: 3, title: 'Consensus & Raft State Machines', summary: 'Leader election, log replication, and safety invariants.', closMapped: ['CLO-1'] },
      ],
    },
    {
      id: 'OFF-CS305-FA26',
      courseId: 'CRS-CS305',
      termId: 'TERM-2026-FALL',
      campusId: 'CMP-GILGIT',
      departmentId: 'DEPT-CS',
      section: 'A',
      instructorIds: ['USR-FAC-001'],
      capacity: 50,
      scheduleSlot: 'Tue / Thu · 11:00 - 12:30',
      room: 'CS Lab 02',
      publishedState: 'Published',
      clos: [
        { code: 'CLO-1', statement: 'Normalize relational schemas to BCNF with referential integrity', ploCode: 'PLO-2' },
        { code: 'CLO-2', statement: 'Implement ACID transactions and audit trails in PostgreSQL', ploCode: 'PLO-4' },
      ],
      weeklyModules: [
        { weekNumber: 1, title: 'Relational Model & Foreign Keys', summary: 'Keys, constraints, and institutional data modeling.', closMapped: ['CLO-1'] },
        { weekNumber: 2, title: 'Transactions & Isolation Levels', summary: 'Concurrency anomalies, locks, and MVCC.', closMapped: ['CLO-2'] },
      ],
    },
    {
      id: 'OFF-SE302-FA26',
      courseId: 'CRS-SE302',
      termId: 'TERM-2026-FALL',
      campusId: 'CMP-GILGIT',
      departmentId: 'DEPT-SE',
      section: 'A',
      instructorIds: ['USR-FAC-001'],
      capacity: 40,
      scheduleSlot: 'Fri · 09:00 - 12:00',
      room: 'SE Seminar Room 101',
      publishedState: 'Published',
      clos: [
        { code: 'CLO-1', statement: 'Execute RBAC/ABAC negative authorization test suites', ploCode: 'PLO-5' },
      ],
      weeklyModules: [
        { weekNumber: 1, title: 'Verification Pyramid & Negative Testing', summary: 'Unit, integration, E2E, and security gate testing.', closMapped: ['CLO-1'] },
      ],
    },
    {
      id: 'OFF-BBA204-FA26',
      courseId: 'CRS-BBA204',
      termId: 'TERM-2026-FALL',
      campusId: 'CMP-HUNZA',
      departmentId: 'DEPT-BBA',
      section: 'A',
      instructorIds: ['USR-FAC-002'],
      capacity: 35,
      scheduleSlot: 'Mon / Wed · 14:00 - 15:30',
      room: 'Hunza Block H-12',
      publishedState: 'Published',
      clos: [
        { code: 'CLO-1', statement: 'Evaluate regional enterprise value chains', ploCode: 'PLO-1' },
      ],
      weeklyModules: [
        { weekNumber: 1, title: 'Karakoram Regional Enterprise Overview', summary: 'Supply chain resilience in high-altitude corridors.', closMapped: ['CLO-1'] },
      ],
    },
    {
      id: 'OFF-CS201-SP26',
      courseId: 'CRS-CS201',
      termId: 'TERM-2026-SPRING',
      campusId: 'CMP-GILGIT',
      departmentId: 'DEPT-CS',
      section: 'A',
      instructorIds: ['USR-FAC-001'],
      capacity: 50,
      scheduleSlot: 'Completed · Spring 2026',
      room: 'Academic Block B-102',
      publishedState: 'Archived',
      clos: [{ code: 'CLO-1', statement: 'Analyze time/space trade-offs in tree and graph algorithms', ploCode: 'PLO-1' }],
      weeklyModules: [{ weekNumber: 1, title: 'Asymptotic Complexity & Recursion', summary: 'Completed archive.', closMapped: ['CLO-1'] }],
    },
  ];

  const enrollments: Enrollment[] = [
    { id: 'ENR-001', studentId: 'USR-STU-001', offeringId: 'OFF-CS301-FA26', termId: 'TERM-2026-FALL', status: 'Enrolled', enrolledAt: '2026-09-02T08:00:00.000Z', sourceSystemId: 'KIU-PILOT-SEED' },
    { id: 'ENR-002', studentId: 'USR-STU-001', offeringId: 'OFF-CS305-FA26', termId: 'TERM-2026-FALL', status: 'Enrolled', enrolledAt: '2026-09-02T08:00:00.000Z', sourceSystemId: 'KIU-PILOT-SEED' },
    { id: 'ENR-003', studentId: 'USR-STU-001', offeringId: 'OFF-SE302-FA26', termId: 'TERM-2026-FALL', status: 'Enrolled', enrolledAt: '2026-09-02T08:00:00.000Z', sourceSystemId: 'KIU-PILOT-SEED' },
    { id: 'ENR-004', studentId: 'USR-STU-003', offeringId: 'OFF-CS301-FA26', termId: 'TERM-2026-FALL', status: 'Enrolled', enrolledAt: '2026-09-02T08:05:00.000Z', sourceSystemId: 'KIU-PILOT-SEED' },
    { id: 'ENR-005', studentId: 'USR-STU-003', offeringId: 'OFF-CS305-FA26', termId: 'TERM-2026-FALL', status: 'Enrolled', enrolledAt: '2026-09-02T08:05:00.000Z', sourceSystemId: 'KIU-PILOT-SEED' },
    { id: 'ENR-006', studentId: 'USR-STU-002', offeringId: 'OFF-BBA204-FA26', termId: 'TERM-2026-FALL', status: 'Enrolled', enrolledAt: '2026-09-02T08:10:00.000Z', sourceSystemId: 'KIU-PILOT-SEED' },
    { id: 'ENR-007', studentId: 'USR-STU-001', offeringId: 'OFF-CS201-SP26', termId: 'TERM-2026-SPRING', status: 'Completed', enrolledAt: '2026-02-02T08:00:00.000Z', sourceSystemId: 'KIU-PILOT-SEED' },
    { id: 'ENR-008', studentId: 'USR-STU-003', offeringId: 'OFF-CS201-SP26', termId: 'TERM-2026-SPRING', status: 'Completed', enrolledAt: '2026-02-02T08:00:00.000Z', sourceSystemId: 'KIU-PILOT-SEED' },
  ];

  const courseMaterials: CourseMaterial[] = [
    { id: 'MAT-001', offeringId: 'OFF-CS301-FA26', weekNumber: 1, title: 'Week 1 Lecture Notes — Network Partitions & Timeouts (Compressed PDF)', type: 'PDF', fileSizeKb: 340, objectStoragePath: '/demo-storage/cs301/w1-notes.pdf', visibility: 'Enrolled', publishedAt: '2026-09-04T09:00:00.000Z', createdBy: 'USR-FAC-001' },
    { id: 'MAT-002', offeringId: 'OFF-CS301-FA26', weekNumber: 2, title: 'Idempotency Keys & Retry Queues Slides', type: 'Slides', fileSizeKb: 480, objectStoragePath: '/demo-storage/cs301/w2-idempotency.pdf', visibility: 'Enrolled', publishedAt: '2026-09-11T09:00:00.000Z', createdBy: 'USR-FAC-001' },
    { id: 'MAT-003', offeringId: 'OFF-CS305-FA26', weekNumber: 1, title: 'PostgreSQL Relational Modeling & Audit Trail Patterns', type: 'Reading', fileSizeKb: 290, objectStoragePath: '/demo-storage/cs305/w1-relational.pdf', visibility: 'Enrolled', publishedAt: '2026-09-05T10:00:00.000Z', createdBy: 'USR-FAC-001' },
    { id: 'MAT-004', offeringId: 'OFF-SE302-FA26', weekNumber: 1, title: 'OWASP ASVS 5.0 & RBAC Negative Test Matrix', type: 'PDF', fileSizeKb: 220, objectStoragePath: '/demo-storage/se302/w1-asvs.pdf', visibility: 'Enrolled', publishedAt: '2026-09-06T10:00:00.000Z', createdBy: 'USR-FAC-001' },
    { id: 'MAT-005', offeringId: 'OFF-BBA204-FA26', weekNumber: 1, title: 'Hunza Valley Cooperative Supply Case Study', type: 'Reading', fileSizeKb: 195, objectStoragePath: '/demo-storage/bba204/w1-case.pdf', visibility: 'Enrolled', publishedAt: '2026-09-06T11:00:00.000Z', createdBy: 'USR-FAC-002' },
  ];

  const lectures: LectureItem[] = [
    { id: 'LEC-001', offeringId: 'OFF-CS301-FA26', weekNumber: 1, title: '01. Designing for Unstable Links in Mountain Regions', durationMinutes: 34, lowBandwidthSizeMb: 14, hdAvailable: true, transcriptAvailable: true, publishedAt: '2026-09-04T12:00:00.000Z' },
    { id: 'LEC-002', offeringId: 'OFF-CS301-FA26', weekNumber: 2, title: '02. Queued Sync & Server Acknowledgement Receipts', durationMinutes: 41, lowBandwidthSizeMb: 18, hdAvailable: true, transcriptAvailable: true, publishedAt: '2026-09-11T12:00:00.000Z' },
    { id: 'LEC-003', offeringId: 'OFF-CS305-FA26', weekNumber: 1, title: '01. Immutable Ledgers & Integer Minor Units', durationMinutes: 29, lowBandwidthSizeMb: 11, hdAvailable: false, transcriptAvailable: true, publishedAt: '2026-09-05T14:00:00.000Z' },
  ];

  const discussions: DiscussionPost[] = [
    { id: 'DSC-001', offeringId: 'OFF-CS301-FA26', authorId: 'USR-FAC-001', authorDisplayName: 'Dr. Salman Abbas (Demo)', authorRoleLabel: 'Instructor', title: 'Low-Bandwidth Assignment Submission Window', body: 'Students connecting from Upper Hunza or Skardu with intermittent 3G/4G can compose drafts offline in the Assignments tab. Your draft saves locally and queues safely until server receipt confirmation.', isAnnouncement: true, createdAt: '2026-12-10T08:30:00.000Z' },
    { id: 'DSC-002', offeringId: 'OFF-CS301-FA26', authorId: 'USR-STU-001', authorDisplayName: 'Amina Karim (Demo)', authorRoleLabel: 'Student', title: 'Clarification on Idempotency Key Format', body: 'Should our Assignment 2 design include client-generated UUIDv4 idempotency headers on retry?', isAnnouncement: false, createdAt: '2026-12-11T14:15:00.000Z' },
  ];

  const attendanceSessions: AttendanceSession[] = [
    { id: 'ATT-SES-001', offeringId: 'OFF-CS301-FA26', sessionAt: '2026-12-08T09:00:00.000Z', topic: 'Consensus & Raft Leader Election', state: 'Submitted', markedBy: 'USR-FAC-001', submittedAt: '2026-12-08T10:35:00.000Z' },
    { id: 'ATT-SES-002', offeringId: 'OFF-CS301-FA26', sessionAt: '2026-12-10T09:00:00.000Z', topic: 'Idempotent Retry Queues Lab', state: 'Submitted', markedBy: 'USR-FAC-001', submittedAt: '2026-12-10T10:32:00.000Z' },
    { id: 'ATT-SES-003', offeringId: 'OFF-CS305-FA26', sessionAt: '2026-12-09T11:00:00.000Z', topic: 'ACID Isolation & Audit Logging', state: 'Submitted', markedBy: 'USR-FAC-001', submittedAt: '2026-12-09T12:30:00.000Z' },
  ];

  const attendanceRecords: AttendanceRecord[] = [
    { id: 'ATT-REC-001', sessionId: 'ATT-SES-001', offeringId: 'OFF-CS301-FA26', studentId: 'USR-STU-001', status: 'Present', originalStatus: 'Present', markedBy: 'USR-FAC-001', updatedAt: '2026-12-08T10:35:00.000Z' },
    { id: 'ATT-REC-002', sessionId: 'ATT-SES-001', offeringId: 'OFF-CS301-FA26', studentId: 'USR-STU-003', status: 'Absent', originalStatus: 'Absent', markedBy: 'USR-FAC-001', updatedAt: '2026-12-08T10:35:00.000Z' },
    { id: 'ATT-REC-003', sessionId: 'ATT-SES-002', offeringId: 'OFF-CS301-FA26', studentId: 'USR-STU-001', status: 'Present', originalStatus: 'Present', markedBy: 'USR-FAC-001', updatedAt: '2026-12-10T10:32:00.000Z' },
    { id: 'ATT-REC-004', sessionId: 'ATT-SES-002', offeringId: 'OFF-CS301-FA26', studentId: 'USR-STU-003', status: 'Late', originalStatus: 'Late', markedBy: 'USR-FAC-001', updatedAt: '2026-12-10T10:32:00.000Z' },
    { id: 'ATT-REC-005', sessionId: 'ATT-SES-003', offeringId: 'OFF-CS305-FA26', studentId: 'USR-STU-001', status: 'Present', originalStatus: 'Present', markedBy: 'USR-FAC-001', updatedAt: '2026-12-09T12:30:00.000Z' },
    { id: 'ATT-REC-006', sessionId: 'ATT-SES-003', offeringId: 'OFF-CS305-FA26', studentId: 'USR-STU-003', status: 'Present', originalStatus: 'Present', markedBy: 'USR-FAC-001', updatedAt: '2026-12-09T12:30:00.000Z' },
  ];

  const attendanceCorrectionRequests: AttendanceCorrectionRequest[] = [
    {
      id: 'ACR-001',
      sessionId: 'ATT-SES-001',
      recordId: 'ATT-REC-002',
      offeringId: 'OFF-CS301-FA26',
      studentId: 'USR-STU-003',
      priorStatus: 'Absent',
      requestedStatus: 'Excused',
      reason: 'Student represented KIU CS Dept at Gilgit-Baltistan Hackathon; official duty slip verified.',
      requestedBy: 'USR-FAC-001',
      status: 'Pending',
      createdAt: '2026-12-12T11:00:00.000Z',
    },
  ];

  const rubrics: Rubric[] = [
    {
      id: 'RUB-001',
      offeringId: 'OFF-CS301-FA26',
      title: 'Distributed Sync Architecture Rubric (15 Marks)',
      criteria: [
        { id: 'CRIT-1', title: 'Protocol Correctness & Idempotency', maxPoints: 6, description: 'Handles retries without duplicate state mutation.' },
        { id: 'CRIT-2', title: 'Low-Bandwidth Payload Discipline', maxPoints: 5, description: 'Minimizes round trips and payload size.' },
        { id: 'CRIT-3', title: 'Clarity & Failure Analysis', maxPoints: 4, description: 'Documents conflict states and recovery.' },
      ],
    },
    {
      id: 'RUB-002',
      offeringId: 'OFF-CS305-FA26',
      title: 'Relational Schema & Audit Design Rubric (15 Marks)',
      criteria: [
        { id: 'CRIT-4', title: '3NF/BCNF Normalization & Keys', maxPoints: 8, description: 'Proper foreign keys and integer minor unit money columns.' },
        { id: 'CRIT-5', title: 'Audit Log Immutability', maxPoints: 7, description: 'Append-only before/after tracking.' },
      ],
    },
  ];

  const assignments: Assignment[] = [
    {
      id: 'ASN-001',
      offeringId: 'OFF-CS301-FA26',
      title: 'Assignment 1: Offline-Resilient Sync Protocol Design',
      instructions: 'Specify how a mobile student client queues assignment drafts under intermittent connectivity in Gilgit-Baltistan and ensures receipt confirmation only on server acknowledgement.',
      dueAt: '2026-12-28T23:59:00.000Z',
      maxMarks: 15,
      allowedFileTypes: ['.pdf', '.docx', '.md', '.txt'],
      maxSizeMb: 5,
      maxAttempts: 2,
      rubricId: 'RUB-001',
      createdBy: 'USR-FAC-001',
      createdAt: '2026-12-01T09:00:00.000Z',
    },
    {
      id: 'ASN-002',
      offeringId: 'OFF-CS305-FA26',
      title: 'Lab 2: University Fee Ledger Schema (Integer Paisa)',
      instructions: 'Design a relational PostgreSQL schema for fee heads, challans, and reconciliation records using integer minor units (paisa) and immutable audit events.',
      dueAt: '2026-12-22T23:59:00.000Z',
      maxMarks: 15,
      allowedFileTypes: ['.sql', '.pdf', '.txt'],
      maxSizeMb: 5,
      maxAttempts: 2,
      rubricId: 'RUB-002',
      createdBy: 'USR-FAC-001',
      createdAt: '2026-12-03T09:00:00.000Z',
    },
  ];

  const submissions: Submission[] = [
    {
      id: 'SUB-001',
      assignmentId: 'ASN-002',
      offeringId: 'OFF-CS305-FA26',
      studentId: 'USR-STU-001',
      attemptNumber: 1,
      textResponse: 'Implemented integer minor unit BIGINT columns (amount_paisa) with CHECK constraints and an append-only audit_events trigger.',
      fileName: 'amina_fee_ledger_schema.sql',
      fileType: '.sql',
      fileSizeKb: 42,
      submittedAt: '2026-12-13T16:20:00.000Z',
      receiptId: 'RCPT-2026-88412',
      status: 'Submitted',
    },
    {
      id: 'SUB-002',
      assignmentId: 'ASN-001',
      offeringId: 'OFF-CS301-FA26',
      studentId: 'USR-STU-003',
      attemptNumber: 1,
      textResponse: 'Proposed idempotent POST with client_request_id and local IndexedDB draft buffer.',
      fileName: 'zoya_sync_protocol.pdf',
      fileType: '.pdf',
      fileSizeKb: 318,
      submittedAt: '2026-12-14T10:12:00.000Z',
      receiptId: 'RCPT-2026-88504',
      status: 'Submitted',
    },
  ];

  const quizzes: Quiz[] = [
    {
      id: 'QUIZ-001',
      offeringId: 'OFF-CS301-FA26',
      title: 'Low-Stakes Check: Offline Sync & CAP Trade-offs',
      instructions: 'Answer all questions carefully. Partial drafts save automatically on your device for low-bandwidth regions.',
      cloCode: 'CLO-2',
      ploCode: 'PLO-3',
      timeLimitMinutes: 15,
      totalMarks: 10,
      passingMarks: 6,
      maxAttempts: 2,
      dueAt: '2026-12-29T23:59:00.000Z',
      status: 'Published',
      isLowStakes: true,
      published: true,
      createdBy: 'USR-FAC-001',
      createdAt: '2026-12-05T09:00:00.000Z',
      updatedAt: '2026-12-05T09:00:00.000Z',
      questions: [
        {
          id: 'Q1',
          type: 'MCQ',
          prompt: 'When a student client saves a draft while offline in Gilgit-Baltistan, what status label MUST the UI display?',
          options: ['Submitted successfully', 'Saved on this device (not yet on KIU servers)', 'Graded by Faculty', 'Cleared'],
          correctOptionIndex: 1,
          explanation: 'Offline saves must honestly state local device status until KIU server receipt confirmation arrives.',
          points: 5,
        },
        {
          id: 'Q2',
          type: 'MCQ',
          prompt: 'Which mechanism prevents duplicate submission records when a flaky network retries a POST request?',
          options: ['Client-side alert()', 'Idempotency key verified on the server', 'Storing passwords in localStorage', 'Disabling TLS'],
          correctOptionIndex: 1,
          explanation: 'Server-verified idempotency keys deduplicate retried submissions safely.',
          points: 5,
        },
      ],
    },
  ];

  const quizAttempts: QuizAttempt[] = [];

  const gradeSheets: GradeSheet[] = [
    {
      id: 'GS-CS301-FA26',
      offeringId: 'OFF-CS301-FA26',
      termId: 'TERM-2026-FALL',
      departmentId: 'DEPT-CS',
      state: 'Draft',
      entries: [
        computeGradeEntry({ studentId: 'USR-STU-001', assignmentsScore: 26, quizzesScore: 9, midtermScore: 17, finalExamScore: 34, remarks: 'Strong protocol analysis' }),
        computeGradeEntry({ studentId: 'USR-STU-003', assignmentsScore: 24, quizzesScore: 8, midtermScore: 15, finalExamScore: 31, remarks: 'Good effort' }),
      ],
      updatedAt: '2026-12-14T12:00:00.000Z',
      reviewerChain: [],
    },
    {
      id: 'GS-CS305-FA26',
      offeringId: 'OFF-CS305-FA26',
      termId: 'TERM-2026-FALL',
      departmentId: 'DEPT-CS',
      state: 'Submitted',
      submittedBy: 'USR-FAC-001',
      submittedAt: '2026-12-13T17:00:00.000Z',
      entries: [
        computeGradeEntry({ studentId: 'USR-STU-001', assignmentsScore: 27, quizzesScore: 9, midtermScore: 18, finalExamScore: 36, remarks: 'Excellent relational design' }),
        computeGradeEntry({ studentId: 'USR-STU-003', assignmentsScore: 23, quizzesScore: 8, midtermScore: 16, finalExamScore: 30 }),
      ],
      reviewerChain: [
        { actorId: 'USR-FAC-001', actorRole: 'FACULTY', action: 'Submitted', note: 'Submitted Fall 2026 CS-305 gradebook for HOD verification.', timestamp: '2026-12-13T17:00:00.000Z' },
      ],
      updatedAt: '2026-12-13T17:00:00.000Z',
    },
    {
      id: 'GS-SE302-FA26',
      offeringId: 'OFF-SE302-FA26',
      termId: 'TERM-2026-FALL',
      departmentId: 'DEPT-SE',
      state: 'Department reviewed',
      submittedBy: 'USR-FAC-001',
      submittedAt: '2026-12-12T10:00:00.000Z',
      entries: [
        computeGradeEntry({ studentId: 'USR-STU-001', assignmentsScore: 25, quizzesScore: 9, midtermScore: 17, finalExamScore: 35 }),
      ],
      reviewerChain: [
        { actorId: 'USR-FAC-001', actorRole: 'FACULTY', action: 'Submitted', note: 'Submitted for department review.', timestamp: '2026-12-12T10:00:00.000Z' },
        { actorId: 'USR-HOD-001', actorRole: 'HOD', action: 'Department reviewed', note: 'Verified rubric alignment and attendance eligibility.', timestamp: '2026-12-13T11:30:00.000Z' },
      ],
      updatedAt: '2026-12-13T11:30:00.000Z',
    },
    {
      id: 'GS-CS201-SP26',
      offeringId: 'OFF-CS201-SP26',
      termId: 'TERM-2026-SPRING',
      departmentId: 'DEPT-CS',
      state: 'Published',
      submittedBy: 'USR-FAC-001',
      submittedAt: '2026-06-15T10:00:00.000Z',
      entries: [
        computeGradeEntry({ studentId: 'USR-STU-001', assignmentsScore: 27, quizzesScore: 9, midtermScore: 18, finalExamScore: 35 }),
        computeGradeEntry({ studentId: 'USR-STU-003', assignmentsScore: 24, quizzesScore: 8, midtermScore: 16, finalExamScore: 32 }),
      ],
      reviewerChain: [
        { actorId: 'USR-FAC-001', actorRole: 'FACULTY', action: 'Submitted', note: 'Spring 2026 final marks.', timestamp: '2026-06-15T10:00:00.000Z' },
        { actorId: 'USR-HOD-001', actorRole: 'HOD', action: 'Department reviewed', note: 'Checked.', timestamp: '2026-06-16T09:00:00.000Z' },
        { actorId: 'USR-CTRL-001', actorRole: 'CONTROLLER', action: 'Published', note: 'Official Controller publication.', timestamp: '2026-06-18T15:00:00.000Z' },
      ],
      updatedAt: '2026-06-18T15:00:00.000Z',
    },
  ];

  const exams: Exam[] = [
    { id: 'EXM-001', termId: 'TERM-2026-FALL', offeringId: 'OFF-CS301-FA26', courseCode: 'CS-301', courseTitle: 'Distributed Systems & Cloud Computing', examType: 'Final', examDate: '2027-01-05', startTime: '09:30 AM', room: 'Main Examination Hall A', invigilator: 'Dr. Salman Abbas (Demo)', minAttendancePct: 75, requireFeeClearance: true },
    { id: 'EXM-002', termId: 'TERM-2026-FALL', offeringId: 'OFF-CS305-FA26', courseCode: 'CS-305', courseTitle: 'Database Management Systems', examType: 'Final', examDate: '2027-01-08', startTime: '09:30 AM', room: 'Main Examination Hall B', invigilator: 'Prof. Nadia Baig (Demo)', minAttendancePct: 75, requireFeeClearance: true },
    { id: 'EXM-003', termId: 'TERM-2026-FALL', offeringId: 'OFF-SE302-FA26', courseCode: 'SE-302', courseTitle: 'Software Quality Assurance', examType: 'Final', examDate: '2027-01-11', startTime: '02:00 PM', room: 'SE Hall 104', invigilator: 'Dr. Salman Abbas (Demo)', minAttendancePct: 75, requireFeeClearance: true },
  ];

  const results: ResultRecord[] = [
    {
      id: 'RES-CS201-STU001',
      termId: 'TERM-2026-SPRING',
      offeringId: 'OFF-CS201-SP26',
      studentId: 'USR-STU-001',
      totalMarks: 89,
      letterGrade: 'A',
      gradePoints: 4.0,
      creditHours: 4,
      publicationState: 'Published',
      publishedBy: 'USR-CTRL-001',
      publishedAt: '2026-06-18T15:00:00.000Z',
    },
    {
      id: 'RES-CS201-STU003',
      termId: 'TERM-2026-SPRING',
      offeringId: 'OFF-CS201-SP26',
      studentId: 'USR-STU-003',
      totalMarks: 80,
      letterGrade: 'A-',
      gradePoints: 3.7,
      creditHours: 4,
      publicationState: 'Published',
      publishedBy: 'USR-CTRL-001',
      publishedAt: '2026-06-18T15:00:00.000Z',
    },
    // Unpublished draft result in Fall 2026 — MUST NOT be visible to Student!
    {
      id: 'RES-CS305-STU001',
      termId: 'TERM-2026-FALL',
      offeringId: 'OFF-CS305-FA26',
      studentId: 'USR-STU-001',
      totalMarks: 90,
      letterGrade: 'A',
      gradePoints: 4.0,
      creditHours: 4,
      publicationState: 'Unpublished',
    },
  ];

  const resultAmendmentCases: ResultAmendmentCase[] = [];

  const feeHeads: FeeHead[] = [
    { id: 'FH-TUI', code: 'TUI-SEM', title: 'Semester Tuition Fee (Undergraduate)', amountPaisa: 3200000, mandatory: true, termApplicable: true, active: true },
    { id: 'FH-LAB', code: 'LAB-CS', title: 'Computing & Network Lab Fee', amountPaisa: 450000, mandatory: true, termApplicable: true, active: true },
    { id: 'FH-EXM', code: 'EXM-FEE', title: 'Semester Examination Fee', amountPaisa: 250000, mandatory: true, termApplicable: true, active: true },
    { id: 'FH-LIB', code: 'LIB-DIG', title: 'Digital Library & LMS Access', amountPaisa: 150000, mandatory: true, termApplicable: true, active: true },
    { id: 'FH-TRN', code: 'TRN-SHU', title: 'Campus Shuttle Pass (Optional)', amountPaisa: 300000, mandatory: false, termApplicable: true, active: true },
  ];

  const feeAccounts: FeeAccount[] = [
    { id: 'FA-001', studentId: 'USR-STU-001', termId: 'TERM-2026-FALL', totalAssessedPaisa: 4050000, scholarshipDiscountPaisa: 800000, totalClearedPaisa: 3250000, balancePaisa: 0, clearanceStatus: 'Cleared', updatedAt: '2026-09-15T10:00:00.000Z' },
    { id: 'FA-002', studentId: 'USR-STU-002', termId: 'TERM-2026-FALL', totalAssessedPaisa: 4050000, scholarshipDiscountPaisa: 0, totalClearedPaisa: 0, balancePaisa: 4050000, clearanceStatus: 'Pending', updatedAt: '2026-09-10T10:00:00.000Z' },
    { id: 'FA-003', studentId: 'USR-STU-003', termId: 'TERM-2026-FALL', totalAssessedPaisa: 4050000, scholarshipDiscountPaisa: 0, totalClearedPaisa: 0, balancePaisa: 4050000, clearanceStatus: 'Pending', updatedAt: '2026-09-10T10:00:00.000Z' },
  ];

  const challans: Challan[] = [
    {
      id: 'CHL-2026-001',
      referenceNumber: 'KIU-DEMO-CH-2026-001',
      studentId: 'USR-STU-001',
      termId: 'TERM-2026-FALL',
      feeLines: [
        { headCode: 'TUI-SEM', title: 'Semester Tuition Fee (Undergraduate)', amountPaisa: 3200000 },
        { headCode: 'LAB-CS', title: 'Computing & Network Lab Fee', amountPaisa: 450000 },
        { headCode: 'EXM-FEE', title: 'Semester Examination Fee', amountPaisa: 250000 },
        { headCode: 'LIB-DIG', title: 'Digital Library & LMS Access', amountPaisa: 150000 },
      ],
      discountPaisa: 800000,
      netPayablePaisa: 3250000,
      dueDate: '2026-09-25',
      paymentState: 'Cleared',
      simulatedChannel: 'Demo Bank Voucher (Simulated)',
      simulatedPaymentRef: 'SIM-BNK-771204',
      reconciliationRef: 'REC-2026-001',
      issuedBy: 'USR-FIN-001',
      createdAt: '2026-09-05T09:00:00.000Z',
      updatedAt: '2026-09-15T10:00:00.000Z',
    },
    {
      id: 'CHL-2026-002',
      referenceNumber: 'KIU-DEMO-CH-2026-002',
      studentId: 'USR-STU-003',
      termId: 'TERM-2026-FALL',
      feeLines: [
        { headCode: 'TUI-SEM', title: 'Semester Tuition Fee (Undergraduate)', amountPaisa: 3200000 },
        { headCode: 'LAB-CS', title: 'Computing & Network Lab Fee', amountPaisa: 450000 },
        { headCode: 'EXM-FEE', title: 'Semester Examination Fee', amountPaisa: 250000 },
        { headCode: 'LIB-DIG', title: 'Digital Library & LMS Access', amountPaisa: 150000 },
      ],
      discountPaisa: 0,
      netPayablePaisa: 4050000,
      dueDate: '2026-12-28',
      paymentState: 'Payment reported',
      simulatedChannel: '1Link Demo Gateway (Simulated)',
      simulatedPaymentRef: 'SIM-1LINK-99301',
      issuedBy: 'USR-FIN-001',
      createdAt: '2026-12-01T09:00:00.000Z',
      updatedAt: '2026-12-14T11:00:00.000Z',
    },
  ];

  const reconciliationRecords: ReconciliationRecord[] = [
    {
      id: 'REC-2026-001',
      challanId: 'CHL-2026-001',
      challanReference: 'KIU-DEMO-CH-2026-001',
      studentId: 'USR-STU-001',
      reportedAmountPaisa: 3250000,
      expectedAmountPaisa: 3250000,
      status: 'Matched',
      reconciledBy: 'USR-FIN-001',
      reconciledAt: '2026-09-15T10:00:00.000Z',
    },
  ];

  const transcriptRequests: TranscriptRequest[] = [];

  const qecSurveys: QecSurvey[] = [
    { id: 'QEC-SUR-001', termId: 'TERM-2026-FALL', offeringId: 'OFF-CS301-FA26', title: 'Mid-Semester Course & Bandwidth Accessibility Evaluation (CS-301)', status: 'Active', responseCount: 38, avgRatingOutOf5: 4.5, summaryComment: 'Low-bandwidth lecture downloads and offline drafts rated highly by Hunza/Skardu students.', createdBy: 'USR-QEC-001' },
    { id: 'QEC-SUR-002', termId: 'TERM-2026-FALL', offeringId: 'OFF-CS305-FA26', title: 'Course Delivery & Lab Infrastructure Survey (CS-305)', status: 'Active', responseCount: 41, avgRatingOutOf5: 4.3, summaryComment: 'Students requested additional lab hours prior to finals.', createdBy: 'USR-QEC-001' },
  ];

  const cloPloMappings: CloPloMapping[] = [
    { id: 'MAP-001', programId: 'PRG-BSCS', courseId: 'CRS-CS301', cloCode: 'CLO-1', ploCode: 'PLO-2 (Problem Analysis)', targetAttainmentPct: 75, measuredAttainmentPct: 82, evidenceTitle: 'Assignment 1 Protocol Specifications & Quiz Scores', evidenceRef: 'EVD-CS301-2026-01', verifiedByQec: true },
    { id: 'MAP-002', programId: 'PRG-BSCS', courseId: 'CRS-CS305', cloCode: 'CLO-2', ploCode: 'PLO-4 (Design/Development)', targetAttainmentPct: 75, measuredAttainmentPct: 79, evidenceTitle: 'Lab 2 Integer Paisa Ledger Implementation', evidenceRef: 'EVD-CS305-2026-02', verifiedByQec: true },
    { id: 'MAP-003', programId: 'PRG-BSSE', courseId: 'CRS-SE302', cloCode: 'CLO-1', ploCode: 'PLO-5 (Modern Tool Usage & Security)', targetAttainmentPct: 80, measuredAttainmentPct: 74, evidenceTitle: 'RBAC Negative Authorization Matrix', evidenceRef: 'EVD-SE302-2026-01', verifiedByQec: false },
  ];

  const programReviews: ProgramReview[] = [
    { id: 'PRV-001', programId: 'PRG-BSCS', departmentId: 'DEPT-CS', reviewCycle: 'SAR Cycle 2026-27', findingTitle: 'Low-bandwidth LMS access in remote valleys', actionPlan: 'Deploy PWA offline draft caching and <20MB lecture audio/slide packs across all CS offerings.', ownerRole: 'HOD Computer Science', dueDate: '2027-02-15', status: 'In Progress' },
    { id: 'PRV-002', programId: 'PRG-BSSE', departmentId: 'DEPT-SE', reviewCycle: 'SAR Cycle 2026-27', findingTitle: 'CLO-1 attainment 6% below 80% target', actionPlan: 'Add guided RBAC test lab in Week 4 and reassess prior to finals.', ownerRole: 'Program Coordinator SE', dueDate: '2027-01-20', status: 'Planned' },
  ];

  const tickets: SupportTicket[] = [
    {
      id: 'TKT-001',
      ticketNumber: 'KIU-TKT-2026-104',
      requesterId: 'USR-STU-001',
      category: 'Connectivity / Sync',
      priority: 'High',
      queue: 'LMS Technical Support',
      subject: 'Verify offline draft sync behavior on slow 3G in Danyor',
      description: 'Draft saved locally during power outage; need confirmation that receipt RCPT-2026-88412 was stored on server.',
      status: 'In progress',
      assigneeId: 'USR-IT-001',
      slaTargetHours: 24,
      slaBreached: false,
      comments: [
        { id: 'CMT-001', authorId: 'USR-IT-001', authorLabel: 'Bilal Karim — IT Desk (Demo)', isInternal: false, body: 'Server receipt RCPT-2026-88412 is verified in the submission log. Please test the online sync indicator after reconnecting.', createdAt: '2026-12-14T13:00:00.000Z' },
      ],
      createdAt: '2026-12-14T11:30:00.000Z',
      updatedAt: '2026-12-14T13:00:00.000Z',
    },
    {
      id: 'TKT-002',
      ticketNumber: 'KIU-TKT-2026-105',
      requesterId: 'USR-STU-002',
      category: 'Account Recovery',
      priority: 'Medium',
      queue: 'Identity & Access',
      subject: 'Single-use activation link expired before first login (Hunza Campus)',
      description: 'Requested replacement single-use onboarding token instead of shared default password.',
      status: 'Triaged',
      slaTargetHours: 12,
      slaBreached: false,
      comments: [],
      createdAt: '2026-12-15T07:45:00.000Z',
      updatedAt: '2026-12-15T08:00:00.000Z',
    },
  ];

  const notifications: NotificationItem[] = [
    { id: 'NOT-001', recipientId: 'USR-STU-001', channel: 'In-App', title: 'Spring 2026 Result Published', message: 'CS-201 Data Structures official result published by Controller of Examinations.', deliveryState: 'Delivered', createdAt: '2026-06-18T15:05:00.000Z' },
    { id: 'NOT-002', recipientId: 'USR-STU-001', channel: 'In-App', title: 'Fall 2026 Exam Schedule Posted', message: 'Final examination dates for CS-301, CS-305, and SE-302 are available.', deliveryState: 'Delivered', createdAt: '2026-12-10T09:00:00.000Z' },
    { id: 'NOT-003', recipientId: 'USR-HOD-001', channel: 'In-App', title: 'Gradebook & Attendance Queues Pending', message: '1 attendance correction request (CS-301) and 1 submitted grade sheet (CS-305) await department review.', deliveryState: 'Delivered', createdAt: '2026-12-13T17:05:00.000Z' },
  ];

  const auditEvents: AuditEvent[] = [
    {
      id: 'AUD-001',
      actorId: 'USR-CTRL-001',
      actorRole: 'CONTROLLER',
      action: 'RESULT_PUBLISHED',
      resourceType: 'GradeSheet',
      resourceId: 'GS-CS201-SP26',
      timestamp: '2026-06-18T15:00:00.000Z',
      reason: 'Official Spring 2026 result publication after Controller validation',
      requestId: 'req-seed-001',
      beforeSummary: 'state=Approved, 2 records Unpublished',
      afterSummary: 'state=Published, 2 records Published',
    },
    {
      id: 'AUD-002',
      actorId: 'USR-FIN-001',
      actorRole: 'FINANCE',
      action: 'PAYMENT_RECONCILED_SIMULATED',
      resourceType: 'Challan',
      resourceId: 'CHL-2026-001',
      timestamp: '2026-09-15T10:00:00.000Z',
      reason: 'Matched simulated bank voucher SIM-BNK-771204',
      requestId: 'req-seed-002',
      beforeSummary: 'paymentState=Payment reported',
      afterSummary: 'paymentState=Cleared, clearanceStatus=Cleared',
    },
  ];

  const domainEvents: DomainEventRecord[] = [
    { id: 'EVT-001', eventType: 'ResultPublished', resourceId: 'GS-CS201-SP26', emittedAt: '2026-06-18T15:00:00.000Z', consumersNotified: ['StudentNotification', 'TranscriptView', 'AuditLog'], status: 'Processed' },
    { id: 'EVT-002', eventType: 'PaymentReconciled', resourceId: 'CHL-2026-001', emittedAt: '2026-09-15T10:00:00.000Z', consumersNotified: ['StudentClearance', 'FinanceDashboard', 'KpiSnapshot'], status: 'Processed' },
  ];

  return {
    schemaVersion: 1,
    users,
    roleAssignments,
    studentProfiles,
    staffProfiles,
    campuses,
    faculties,
    departments,
    programs,
    academicTerms,
    courses,
    courseOfferings,
    enrollments,
    courseMaterials,
    lectures,
    discussions,
    attendanceSessions,
    attendanceRecords,
    attendanceCorrectionRequests,
    rubrics,
    assignments,
    submissions,
    quizzes,
    quizAttempts,
    gradeSheets,
    exams,
    results,
    resultAmendmentCases,
    feeHeads,
    feeAccounts,
    challans,
    reconciliationRecords,
    transcriptRequests,
    qecSurveys,
    cloPloMappings,
    programReviews,
    tickets,
    notifications,
    auditEvents,
    domainEvents,
    idempotencyKeys: {},
  };
}
