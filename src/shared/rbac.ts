import type { RoleAssignment, RoleCode } from './types';

export type PermissionAction =
  | 'course:read'
  | 'course:manage'
  | 'course:publish'
  | 'enrollment:read'
  | 'enrollment:create'
  | 'assignment:submit'
  | 'assignment:create'
  | 'assignment:grade'
  | 'quiz:manage'
  | 'attendance:read'
  | 'attendance:record'
  | 'attendance:request_correction'
  | 'attendance:approve_correction'
  | 'grades:read_own_published'
  | 'grades:edit_draft'
  | 'grades:submit'
  | 'grades:dept_verify'
  | 'grades:exam_validate'
  | 'results:publish'
  | 'results:amend'
  | 'exam:manage_schedule'
  | 'finance:read_own_challans'
  | 'finance:request_challan'
  | 'finance:manage_fees'
  | 'finance:reconcile'
  | 'qec:manage'
  | 'ticket:create_own'
  | 'ticket:manage_queue'
  | 'user:manage_lifecycle'
  | 'audit:read'
  | 'executive:read'
  | 'ai:assist';

export const ROLE_METADATA: Record<
  RoleCode,
  { label: string; shortLabel: string; workspacePath: string; scopeDescription: string }
> = {
  STUDENT: {
    label: 'Student',
    shortLabel: 'Student',
    workspacePath: '/student',
    scopeDescription: 'Own profile, enrolled courses, submissions, attendance, published results & own challans',
  },
  FACULTY: {
    label: 'Faculty Member',
    shortLabel: 'Faculty',
    workspacePath: '/faculty',
    scopeDescription: 'Assigned courses, course builder, attendance recording, rubric grading & draft gradebook',
  },
  HOD: {
    label: 'Head of Department (HOD)',
    shortLabel: 'HOD',
    workspacePath: '/academic-leadership',
    scopeDescription: 'Department courses, workload, attendance correction approvals & dept grade verification',
  },
  DEAN: {
    label: 'Faculty Dean',
    shortLabel: 'Dean',
    workspacePath: '/academic-leadership',
    scopeDescription: 'Faculty-wide academic oversight across departments, workload & escalations',
  },
  CONTROLLER: {
    label: 'Controller of Examinations',
    shortLabel: 'Exam Office',
    workspacePath: '/examinations',
    scopeDescription: 'Exam schedules, eligibility checks, marks validation, moderation & result publication',
  },
  QEC: {
    label: 'Quality Enhancement Cell (QEC)',
    shortLabel: 'QEC',
    workspacePath: '/qec',
    scopeDescription: 'Course surveys, CLO/PLO attainment evidence, program reviews & action plans',
  },
  FINANCE: {
    label: 'Finance Officer',
    shortLabel: 'Finance',
    workspacePath: '/finance',
    scopeDescription: 'Fee heads, digital challans, simulated payment reconciliation & student clearance',
  },
  REGISTRAR: {
    label: 'Registrar / Admin',
    shortLabel: 'Registrar',
    workspacePath: '/finance',
    scopeDescription: 'Student/staff lifecycle, academic calendar & institutional approvals',
  },
  IT_SUPPORT: {
    label: 'IT Support Desk',
    shortLabel: 'IT Support',
    workspacePath: '/support-admin',
    scopeDescription: 'Support ticket triage, SLA tracking, account troubleshooting & audit metadata',
  },
  SYSTEM_ADMIN: {
    label: 'System Administrator',
    shortLabel: 'SysAdmin',
    workspacePath: '/support-admin',
    scopeDescription: 'Identity lifecycle, scoped role grants & append-only audit review',
  },
  VC: {
    label: 'Vice Chancellor (Executive)',
    shortLabel: 'VC Executive',
    workspacePath: '/executive',
    scopeDescription: 'Read-only institutional KPIs, retention, exam turnaround, finance health & exports',
  },
};

export const ROLE_PERMISSIONS: Record<RoleCode, PermissionAction[]> = {
  STUDENT: [
    'course:read',
    'enrollment:read',
    'enrollment:create',
    'assignment:submit',
    'attendance:read',
    'grades:read_own_published',
    'finance:read_own_challans',
    'finance:request_challan',
    'ticket:create_own',
    'ai:assist',
  ],
  FACULTY: [
    'course:read',
    'course:manage',
    'course:publish',
    'assignment:create',
    'assignment:grade',
    'quiz:manage',
    'attendance:read',
    'attendance:record',
    'attendance:request_correction',
    'grades:edit_draft',
    'grades:submit',
    'ticket:create_own',
    'ai:assist',
  ],
  HOD: [
    'course:read',
    'enrollment:read',
    'attendance:read',
    'attendance:approve_correction',
    'grades:dept_verify',
    'qec:manage',
    'ticket:create_own',
    'ai:assist',
  ],
  DEAN: [
    'course:read',
    'enrollment:read',
    'attendance:read',
    'attendance:approve_correction',
    'grades:dept_verify',
    'qec:manage',
    'executive:read',
    'ai:assist',
  ],
  CONTROLLER: [
    'course:read',
    'enrollment:read',
    'exam:manage_schedule',
    'grades:exam_validate',
    'results:publish',
    'results:amend',
    'audit:read',
    'ai:assist',
  ],
  QEC: ['course:read', 'qec:manage', 'executive:read', 'ai:assist'],
  FINANCE: [
    'finance:read_own_challans',
    'finance:manage_fees',
    'finance:reconcile',
    'audit:read',
    'ai:assist',
  ],
  REGISTRAR: [
    'course:read',
    'enrollment:read',
    'user:manage_lifecycle',
    'finance:manage_fees',
    'audit:read',
    'ai:assist',
  ],
  IT_SUPPORT: ['ticket:create_own', 'ticket:manage_queue', 'user:manage_lifecycle', 'audit:read', 'ai:assist'],
  SYSTEM_ADMIN: ['user:manage_lifecycle', 'ticket:manage_queue', 'audit:read', 'executive:read', 'ai:assist'],
  VC: ['executive:read', 'audit:read', 'ai:assist'],
};

export function hasPermission(role: RoleCode, action: PermissionAction): boolean {
  return ROLE_PERMISSIONS[role]?.includes(action) ?? false;
}

export function canAccessDepartment(
  assignment: RoleAssignment,
  targetDepartmentId: string,
  targetFacultyId?: string
): boolean {
  if (assignment.role === 'VC' || assignment.role === 'CONTROLLER' || assignment.role === 'REGISTRAR' || assignment.role === 'QEC') {
    return true;
  }
  if (assignment.role === 'DEAN') {
    return !assignment.facultyId || !targetFacultyId || assignment.facultyId === targetFacultyId;
  }
  if (assignment.role === 'HOD') {
    return !assignment.departmentId || assignment.departmentId === targetDepartmentId;
  }
  return false;
}
