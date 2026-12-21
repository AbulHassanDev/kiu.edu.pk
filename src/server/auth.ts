import crypto from 'crypto';
import type { Request } from 'express';
import type { RoleAssignment, RoleCode, StudentProfile, StaffProfile, User } from '../shared/types.ts';
import type { CampusDatabaseState } from './seedData.ts';
import { hasPermission, type PermissionAction } from '../shared/rbac.ts';

// Never hardcode session secrets; read from process.env or generate ephemeral CSPRNG secret in memory.
const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET
    : crypto.randomBytes(32).toString('hex');

export interface TokenPayload {
  userId: string;
  assignmentId: string;
  iat: number;
  exp: number;
}

export interface CallerContext {
  user: User;
  assignment: RoleAssignment;
  allAssignments: RoleAssignment[];
  studentProfile?: StudentProfile;
  staffProfile?: StaffProfile;
  requestId: string;
}

export function isDemoRoleSwitcherEnabled(): boolean {
  if (process.env.ALLOW_DEMO_ROLE_SWITCHER === 'false') {
    return false;
  }
  if (process.env.ALLOW_DEMO_ROLE_SWITCHER === 'true') {
    return true;
  }
  if (process.env.VERCEL) {
    return true;
  }
  return process.env.NODE_ENV !== 'production';
}

export function signSessionToken(userId: string, assignmentId: string): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: TokenPayload = {
    userId,
    assignmentId,
    iat: nowSec,
    exp: nowSec + 60 * 60 * 12,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    const decoded = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf-8')) as TokenPayload;
    if (!decoded.userId || !decoded.assignmentId || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export class ApiAuthError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(statusCode: number, code: string, message: string, details?: Record<string, unknown>) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function resolveCaller(req: Request, state: CampusDatabaseState, requestId: string): CallerContext {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new ApiAuthError(401, 'UNAUTHORIZED', 'Authentication bearer token is required.');
  }
  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    throw new ApiAuthError(401, 'INVALID_SESSION', 'Session token is invalid or expired.');
  }

  const user = state.users.find((u) => u.id === payload.userId);
  if (!user || user.status !== 'ACTIVE') {
    throw new ApiAuthError(403, 'ACCOUNT_INACTIVE', 'User account is missing or suspended.');
  }

  const allAssignments = state.roleAssignments.filter((ra) => ra.userId === user.id && ra.active);
  const assignment = allAssignments.find((ra) => ra.id === payload.assignmentId);
  if (!assignment) {
    throw new ApiAuthError(403, 'ROLE_REVOKED', 'Assigned institutional role is inactive or revoked.');
  }

  const studentProfile = state.studentProfiles.find((sp) => sp.userId === user.id);
  const staffProfile = state.staffProfiles.find((st) => st.userId === user.id);

  return {
    user,
    assignment,
    allAssignments,
    studentProfile,
    staffProfile,
    requestId,
  };
}

export function requirePermission(caller: CallerContext, action: PermissionAction): void {
  if (!hasPermission(caller.assignment.role, action)) {
    throw new ApiAuthError(
      403,
      'FORBIDDEN_ROLE',
      `Role ${caller.assignment.role} is not authorized to perform ${action}.`
    );
  }
}

export function requireAnyRole(caller: CallerContext, allowedRoles: RoleCode[]): void {
  if (!allowedRoles.includes(caller.assignment.role)) {
    throw new ApiAuthError(
      403,
      'FORBIDDEN_ROLE',
      `Access denied for role ${caller.assignment.role}.`
    );
  }
}

export function assertStudentOwnership(caller: CallerContext, targetStudentUserId: string): void {
  if (caller.assignment.role === 'STUDENT' && caller.user.id !== targetStudentUserId) {
    throw new ApiAuthError(
      403,
      'FORBIDDEN_CROSS_STUDENT',
      'Students cannot access or modify another student’s academic or financial records.'
    );
  }
}

export function assertFacultyAssignedToOffering(
  caller: CallerContext,
  offeringInstructorIds: string[]
): void {
  if (caller.assignment.role === 'FACULTY' && !offeringInstructorIds.includes(caller.user.id)) {
    throw new ApiAuthError(
      403,
      'FORBIDDEN_UNASSIGNED_COURSE',
      'Faculty members can only access or modify courses assigned to them.'
    );
  }
}
