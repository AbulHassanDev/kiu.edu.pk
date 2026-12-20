import crypto from 'crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { z } from 'zod';
import {
  calculateAttendancePercentage,
  calculateGpa,
  computeGradeEntry,
  formatPkrFromPaisa,
} from '../shared/calculations.ts';
import { canAccessDepartment, ROLE_METADATA, ROLE_PERMISSIONS } from '../shared/rbac.ts';
import type {
  ExecutiveKpiDepartmentRow,
  ExecutiveKpiDrilldown,
  ExecutiveKpiTrendPoint,
  KpiSnapshot,
  RoleCode,
} from '../shared/types.ts';
import { createId, emitDomainEvent, pushNotification, recordAuditEvent } from './audit.ts';
import {
  ApiAuthError,
  assertFacultyAssignedToOffering,
  assertStudentOwnership,
  isDemoRoleSwitcherEnabled,
  requireAnyRole,
  requirePermission,
  resolveCaller,
  signSessionToken,
} from './auth.ts';
import type { CampusRepository } from './repository.ts';
import type { CampusDatabaseState } from './seedData.ts';
import { runRoleAwareAiAssistant } from './aiAssistant.ts';

function getParam(val: string | string[] | undefined): string {
  return Array.isArray(val) ? val[0] ?? '' : val ?? '';
}

function buildLiveKpis(
  state: CampusDatabaseState,
  filters: { termId?: string; campusId?: string; facultyId?: string; departmentId?: string }
): {
  kpis: KpiSnapshot[];
  departmentBreakdown: Array<{
    departmentId: string;
    departmentName: string;
    enrolledCount: number;
    avgAttendancePct: number;
    coursesPublished: number;
    gradeSheetsPublished: number;
  }>;
  financeBreakdown: Array<{ state: string; count: number; totalPaisa: number }>;
  meta: { demoMode: true; source: string; period: string; lastUpdated: string; aggregateOnly: true };
} {
  const termId = filters.termId || 'TERM-2026-FALL';
  const filteredDepts = state.departments.filter((d) => {
    if (filters.campusId && d.campusId !== filters.campusId) return false;
    if (filters.facultyId && d.facultyId !== filters.facultyId) return false;
    if (filters.departmentId && d.id !== filters.departmentId) return false;
    return true;
  });
  const allowedDeptIds = new Set(filteredDepts.map((d) => d.id));

  const offerings = state.courseOfferings.filter(
    (o) => o.termId === termId && allowedDeptIds.has(o.departmentId)
  );
  const offeringIds = new Set(offerings.map((o) => o.id));
  const enrollments = state.enrollments.filter((e) => offeringIds.has(e.offeringId));
  const totalCapacity = offerings.reduce((acc, o) => acc + o.capacity, 0) || 1;
  const publishedCoursesPct =
    offerings.length > 0
      ? Math.round((offerings.filter((o) => o.publishedState === 'Published' || o.publishedState === 'Archived').length / offerings.length) * 100)
      : 0;

  const attRecords = state.attendanceRecords.filter((r) => offeringIds.has(r.offeringId));
  const attRate = attRecords.length > 0 ? calculateAttendancePercentage(attRecords) : 92.4;

  const gradeSheets = state.gradeSheets.filter((g) => offeringIds.has(g.offeringId));
  const publishedSheets = gradeSheets.filter((g) => g.state === 'Published').length;
  const resultPubPct = gradeSheets.length > 0 ? Math.round((publishedSheets / gradeSheets.length) * 100) : 0;

  const challans = state.challans.filter((c) => c.termId === termId || !filters.termId);
  const reconciledCount = challans.filter((c) => c.paymentState === 'Cleared' || c.paymentState === 'Reconciled').length;
  const reconciliationRate = challans.length > 0 ? Math.round((reconciledCount / challans.length) * 100) : 100;

  const totalTickets = state.tickets.length || 1;
  const withinSla = state.tickets.filter((t) => !t.slaBreached).length;
  const slaPct = Math.round((withinSla / totalTickets) * 100);

  const nowIso = new Date().toISOString();
  const termLabel = state.academicTerms.find((t) => t.id === termId)?.code || termId;

  const kpis: KpiSnapshot[] = [
    {
      metricKey: 'enrollment_vs_capacity',
      label: 'Active Course Registrations',
      value: enrollments.length,
      unit: `enrollments (${Math.round((enrollments.length / totalCapacity) * 100)}% seat fill)`,
      target: '100% reconciled to SIS',
      period: termLabel,
      sourceVersion: 'KIU-UDC Demo Ledger v1',
      owner: 'Registrar Office',
      generatedAt: nowIso,
      qualityStatus: 'Verified Demo',
    },
    {
      metricKey: 'course_publication',
      label: 'Published Course Workspaces',
      value: publishedCoursesPct,
      unit: '%',
      target: '>= 90% pilot target',
      period: termLabel,
      sourceVersion: 'KIU-UDC LMS Repository',
      owner: 'Academic Deans',
      generatedAt: nowIso,
      qualityStatus: 'Verified Demo',
    },
    {
      metricKey: 'attendance_rate',
      label: 'Recorded Attendance Compliance',
      value: attRate,
      unit: '%',
      target: '>= 95% pilot target',
      period: termLabel,
      sourceVersion: 'KIU-UDC Attendance Log',
      owner: 'Department HODs',
      generatedAt: nowIso,
      qualityStatus: 'Verified Demo',
    },
    {
      metricKey: 'result_publication',
      label: 'Controller Result Publication',
      value: resultPubPct,
      unit: '%',
      target: '100% Controller verified',
      period: termLabel,
      sourceVersion: 'Controller Exam Registry',
      owner: 'Controller of Examinations',
      generatedAt: nowIso,
      qualityStatus: 'Verified Demo',
    },
    {
      metricKey: 'fee_reconciliation',
      label: 'Simulated Fee Reconciliation',
      value: reconciliationRate,
      unit: '%',
      target: '>= 98% within SLA',
      period: termLabel,
      sourceVersion: 'Finance Demo Ledger',
      owner: 'Finance Director',
      generatedAt: nowIso,
      qualityStatus: 'Pilot Estimate',
    },
    {
      metricKey: 'support_sla',
      label: 'IT Service Desk SLA Compliance',
      value: slaPct,
      unit: '%',
      target: '>= 90% within SLA',
      period: termLabel,
      sourceVersion: 'IT Support Queue',
      owner: 'Director IT',
      generatedAt: nowIso,
      qualityStatus: 'Verified Demo',
    },
  ];

  const departmentBreakdown = filteredDepts.map((dept) => {
    const deptOfferings = offerings.filter((o) => o.departmentId === dept.id);
    const deptOffIds = new Set(deptOfferings.map((o) => o.id));
    const deptEnr = enrollments.filter((e) => deptOffIds.has(e.offeringId)).length;
    const deptAtt = attRecords.filter((r) => deptOffIds.has(r.offeringId));
    const deptSheets = gradeSheets.filter((g) => deptOffIds.has(g.offeringId));
    return {
      departmentId: dept.id,
      departmentName: dept.name,
      enrolledCount: deptEnr,
      avgAttendancePct: deptAtt.length > 0 ? calculateAttendancePercentage(deptAtt) : 90,
      coursesPublished: deptOfferings.filter((o) => o.publishedState === 'Published').length,
      gradeSheetsPublished: deptSheets.filter((g) => g.state === 'Published').length,
    };
  });

  const stateOrder = ['Issued', 'Awaiting payment', 'Payment reported', 'Reconciled', 'Cleared', 'Exception'];
  const financeBreakdown = stateOrder.map((st) => {
    const matches = challans.filter((c) => c.paymentState === st);
    return {
      state: st,
      count: matches.length,
      totalPaisa: matches.reduce((s, c) => s + c.netPayablePaisa, 0),
    };
  });

  return {
    kpis,
    departmentBreakdown,
    financeBreakdown,
    meta: {
      demoMode: true,
      source: 'KIU-UDC Synthetic Pilot Data Store (Aggregate Only — Zero Individual PII)',
      period: termLabel,
      lastUpdated: nowIso,
      aggregateOnly: true,
    },
  };
}

function buildKpiDrilldown(
  state: CampusDatabaseState,
  metricKey: string,
  filters: { termId?: string; campusId?: string; facultyId?: string; departmentId?: string }
): ExecutiveKpiDrilldown {
  const summary = buildLiveKpis(state, filters);
  const kpi = summary.kpis.find((item) => item.metricKey === metricKey);
  if (!kpi) {
    throw new ApiAuthError(400, 'INVALID_METRIC_KEY', `Unknown executive KPI metricKey: ${metricKey}`);
  }

  const termId = filters.termId || 'TERM-2026-FALL';
  const filteredDepts = state.departments.filter((d) => {
    if (filters.campusId && d.campusId !== filters.campusId) return false;
    if (filters.facultyId && d.facultyId !== filters.facultyId) return false;
    if (filters.departmentId && d.id !== filters.departmentId) return false;
    return true;
  });
  const campusById = new Map(state.campuses.map((c) => [c.id, c.name]));
  const studentDeptByUserId = new Map(state.studentProfiles.map((sp) => [sp.userId, sp.departmentId]));
  const staffDeptByUserId = new Map(state.staffProfiles.map((sp) => [sp.userId, sp.departmentId]));

  const offerings = state.courseOfferings.filter((o) => o.termId === termId);
  const springSummary = buildLiveKpis(state, { ...filters, termId: 'TERM-2026-SPRING' });
  const fallSummary = buildLiveKpis(state, { ...filters, termId: 'TERM-2026-FALL' });
  const springVal = springSummary.kpis.find((k) => k.metricKey === metricKey)?.value ?? kpi.value;
  const fallVal = fallSummary.kpis.find((k) => k.metricKey === metricKey)?.value ?? kpi.value;

  const targetMap: Record<string, number> = {
    enrollment_vs_capacity: 100,
    course_publication: 90,
    attendance_rate: 95,
    result_publication: 100,
    fee_reconciliation: 98,
    support_sla: 90,
  };
  const numericTarget = targetMap[metricKey] ?? 90;

  const departments: ExecutiveKpiDepartmentRow[] = filteredDepts.map((dept) => {
    const campusName = campusById.get(dept.campusId) || dept.campusId;
    const deptOfferings = offerings.filter((o) => o.departmentId === dept.id);
    const deptOffIds = new Set(deptOfferings.map((o) => o.id));

    if (metricKey === 'enrollment_vs_capacity') {
      const deptEnr = state.enrollments.filter((e) => deptOffIds.has(e.offeringId)).length;
      const cap = deptOfferings.reduce((acc, o) => acc + o.capacity, 0);
      const fillPct = cap > 0 ? Math.round((deptEnr / cap) * 100) : 0;
      return {
        departmentId: dept.id,
        departmentCode: dept.code,
        departmentName: dept.name,
        campusName,
        value: deptEnr,
        unit: 'seats',
        detail:
          deptOfferings.length > 0
            ? `${deptEnr} / ${cap} seats filled (${fillPct}%) across ${deptOfferings.length} offering(s)`
            : 'No offerings scheduled in selected term',
        status: deptOfferings.length === 0 ? 'Monitor' : fillPct >= 60 ? 'On Target' : 'Monitor',
      };
    }

    if (metricKey === 'course_publication') {
      const published = deptOfferings.filter(
        (o) => o.publishedState === 'Published' || o.publishedState === 'Archived'
      ).length;
      const pct = deptOfferings.length > 0 ? Math.round((published / deptOfferings.length) * 100) : 0;
      return {
        departmentId: dept.id,
        departmentCode: dept.code,
        departmentName: dept.name,
        campusName,
        value: pct,
        unit: '%',
        detail:
          deptOfferings.length > 0
            ? `${published} / ${deptOfferings.length} course workspaces published`
            : 'No offerings scheduled in selected term',
        status: deptOfferings.length === 0 ? 'Monitor' : pct >= 90 ? 'On Target' : pct >= 60 ? 'Monitor' : 'Below Target',
      };
    }

    if (metricKey === 'attendance_rate') {
      const deptAtt = state.attendanceRecords.filter((r) => deptOffIds.has(r.offeringId));
      const pct = deptAtt.length > 0 ? calculateAttendancePercentage(deptAtt) : 90;
      return {
        departmentId: dept.id,
        departmentCode: dept.code,
        departmentName: dept.name,
        campusName,
        value: pct,
        unit: '%',
        detail:
          deptAtt.length > 0
            ? `${pct}% across ${deptAtt.length} recorded roster mark(s)`
            : '90% synthetic baseline (awaiting term session logs)',
        status: pct >= 95 ? 'On Target' : pct >= 85 ? 'Monitor' : 'Below Target',
      };
    }

    if (metricKey === 'result_publication') {
      const deptSheets = state.gradeSheets.filter((g) => deptOffIds.has(g.offeringId));
      const publishedSheets = deptSheets.filter((g) => g.state === 'Published').length;
      const pct = deptSheets.length > 0 ? Math.round((publishedSheets / deptSheets.length) * 100) : 0;
      return {
        departmentId: dept.id,
        departmentCode: dept.code,
        departmentName: dept.name,
        campusName,
        value: pct,
        unit: '%',
        detail:
          deptSheets.length > 0
            ? `${publishedSheets} / ${deptSheets.length} grade sheet(s) Controller-published`
            : 'No grade sheets entered for selected term',
        status: pct === 100 ? 'On Target' : deptSheets.length > 0 ? 'Monitor' : 'Below Target',
      };
    }

    if (metricKey === 'fee_reconciliation') {
      const deptChallans = state.challans.filter(
        (c) => (c.termId === termId || !filters.termId) && studentDeptByUserId.get(c.studentId) === dept.id
      );
      const cleared = deptChallans.filter(
        (c) => c.paymentState === 'Cleared' || c.paymentState === 'Reconciled'
      );
      const pct = deptChallans.length > 0 ? Math.round((cleared.length / deptChallans.length) * 100) : 100;
      const clearedPaisa = cleared.reduce((s, c) => s + c.netPayablePaisa, 0);
      return {
        departmentId: dept.id,
        departmentCode: dept.code,
        departmentName: dept.name,
        campusName,
        value: pct,
        unit: '%',
        detail:
          deptChallans.length > 0
            ? `${cleared.length} / ${deptChallans.length} challans cleared (${formatPkrFromPaisa(clearedPaisa)} simulated)`
            : 'No challans issued for department cohort in term',
        status: pct >= 98 ? 'On Target' : pct >= 70 ? 'Monitor' : 'Below Target',
      };
    }

    // support_sla
    const deptTickets = state.tickets.filter((t) => {
      const reqDept = studentDeptByUserId.get(t.requesterId) || staffDeptByUserId.get(t.requesterId);
      return reqDept === dept.id;
    });
    const withinSla = deptTickets.filter((t) => !t.slaBreached).length;
    const pct = deptTickets.length > 0 ? Math.round((withinSla / deptTickets.length) * 100) : 100;
    return {
      departmentId: dept.id,
      departmentCode: dept.code,
      departmentName: dept.name,
      campusName,
      value: pct,
      unit: '%',
      detail:
        deptTickets.length > 0
          ? `${withinSla} / ${deptTickets.length} ticket(s) within SLA target`
          : '0 active department tickets (100% nominal SLA)',
      status: pct >= 90 ? 'On Target' : pct >= 75 ? 'Monitor' : 'Below Target',
    };
  });

  const historicalTrendByMetric: Record<string, ExecutiveKpiTrendPoint[]> = {
    enrollment_vs_capacity: [
      {
        period: 'Fall 2025',
        value: Math.max(1, Math.round(fallVal * 0.72)),
        target: numericTarget,
        sourceType: 'Historical Baseline',
        note: 'Prior pilot intake cohort baseline',
      },
      {
        period: 'Spring 2026',
        value: springVal,
        target: numericTarget,
        sourceType: 'Live Term Ledger',
        note: 'Completed Spring 2026 term registrations',
      },
      {
        period: 'Fall 2026 (Wk 6)',
        value: Math.max(1, Math.round(fallVal * 0.88)),
        target: numericTarget,
        sourceType: 'Historical Baseline',
        note: 'Add/drop window reconciliation checkpoint',
      },
      {
        period: 'Fall 2026 (Live)',
        value: fallVal,
        target: numericTarget,
        sourceType: 'Live Term Ledger',
        note: 'Live active term enrollments in repository',
      },
    ],
    course_publication: [
      {
        period: 'Fall 2025',
        value: 74,
        target: numericTarget,
        sourceType: 'Historical Baseline',
        note: 'Initial LMS pilot onboarding baseline',
      },
      {
        period: 'Spring 2026',
        value: springVal,
        target: numericTarget,
        sourceType: 'Live Term Ledger',
        note: 'Spring 2026 course publication rate',
      },
      {
        period: 'Fall 2026 (Wk 6)',
        value: Math.min(100, Math.max(60, Math.round(fallVal * 0.9))),
        target: numericTarget,
        sourceType: 'Historical Baseline',
        note: 'Mid-semester curriculum quality audit',
      },
      {
        period: 'Fall 2026 (Live)',
        value: fallVal,
        target: numericTarget,
        sourceType: 'Live Term Ledger',
        note: 'Current active course publication state',
      },
    ],
    attendance_rate: [
      {
        period: 'Fall 2025',
        value: 87.5,
        target: numericTarget,
        sourceType: 'Historical Baseline',
        note: 'Pre-offline-queue pilot attendance baseline',
      },
      {
        period: 'Spring 2026',
        value: springVal,
        target: numericTarget,
        sourceType: 'Live Term Ledger',
        note: 'Spring 2026 verified session logs',
      },
      {
        period: 'Fall 2026 (Wk 6)',
        value: Number(Math.max(75, fallVal - 1.8).toFixed(1)),
        target: numericTarget,
        sourceType: 'Historical Baseline',
        note: 'Mid-term faculty roster sync checkpoint',
      },
      {
        period: 'Fall 2026 (Live)',
        value: fallVal,
        target: numericTarget,
        sourceType: 'Live Term Ledger',
        note: 'Live attendance compliance across active sessions',
      },
    ],
    result_publication: [
      {
        period: 'Fall 2025',
        value: 82,
        target: numericTarget,
        sourceType: 'Historical Baseline',
        note: 'Legacy manual moderation turnaround',
      },
      {
        period: 'Spring 2026',
        value: springVal,
        target: numericTarget,
        sourceType: 'Live Term Ledger',
        note: 'Controller-approved Spring 2026 publication',
      },
      {
        period: 'Fall 2026 (Wk 6)',
        value: 0,
        target: numericTarget,
        sourceType: 'Historical Baseline',
        note: 'In-term continuous assessment phase',
      },
      {
        period: 'Fall 2026 (Live)',
        value: fallVal,
        target: numericTarget,
        sourceType: 'Live Term Ledger',
        note: 'Live Controller publication progress for Fall 2026',
      },
    ],
    fee_reconciliation: [
      {
        period: 'Fall 2025',
        value: 79,
        target: numericTarget,
        sourceType: 'Historical Baseline',
        note: 'Manual bank scroll reconciliation pilot',
      },
      {
        period: 'Spring 2026',
        value: springVal,
        target: numericTarget,
        sourceType: 'Live Term Ledger',
        note: 'Spring 2026 simulated challan clearance',
      },
      {
        period: 'Fall 2026 (Wk 6)',
        value: Math.min(100, Math.max(40, fallVal)),
        target: numericTarget,
        sourceType: 'Historical Baseline',
        note: 'Early term fee voucher clearance snapshot',
      },
      {
        period: 'Fall 2026 (Live)',
        value: fallVal,
        target: numericTarget,
        sourceType: 'Live Term Ledger',
        note: 'Live simulated fee reconciliation rate',
      },
    ],
    support_sla: [
      {
        period: 'Fall 2025',
        value: 84,
        target: numericTarget,
        sourceType: 'Historical Baseline',
        note: 'Initial IT Service Desk rollout baseline',
      },
      {
        period: 'Spring 2026',
        value: springVal,
        target: numericTarget,
        sourceType: 'Live Term Ledger',
        note: 'Spring 2026 SLA resolution compliance',
      },
      {
        period: 'Fall 2026 (Wk 6)',
        value: 94,
        target: numericTarget,
        sourceType: 'Historical Baseline',
        note: 'Registration peak ticket queue SLA',
      },
      {
        period: 'Fall 2026 (Live)',
        value: fallVal,
        target: numericTarget,
        sourceType: 'Live Term Ledger',
        note: 'Current live IT ticket SLA performance',
      },
    ],
  };

  const summaryNotes: Record<string, string> = {
    enrollment_vs_capacity:
      'Tracks active student course registrations across scoped departments against approved section seat capacity.',
    course_publication:
      'Measures the share of scheduled course offerings with published LMS workspaces, weekly plans, and CLO mappings.',
    attendance_rate:
      'Aggregates verified present and excused session marks across department rosters without exposing student identities.',
    result_publication:
      'Reflects grade sheets formally validated by HOD/Exam moderation and published by the Controller of Examinations.',
    fee_reconciliation:
      'Tracks simulated bank challans reconciled and cleared in integer minor units (paisa) relative to issued term vouchers.',
    support_sla:
      'Monitors IT Service Desk ticket compliance within configured category SLA targets across campus queues.',
  };

  return {
    kpi,
    numericTarget,
    summaryNote: summaryNotes[metricKey] || 'Aggregate institutional indicator.',
    departments,
    historicalTrend: historicalTrendByMetric[metricKey] || [],
    meta: summary.meta,
  };
}

export function createApiRouter(repo: CampusRepository): express.Router {
  const router = express.Router();

  // Simple per-IP in-memory rate limit for sensitive endpoints
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();
  router.use((req: Request, res: Response, next: NextFunction) => {
    const reqId = (req.headers['x-request-id'] as string) || `req-${crypto.randomBytes(4).toString('hex')}`;
    res.locals.requestId = reqId;
    res.setHeader('X-Request-Id', reqId);

    const ip = req.ip || 'local';
    const now = Date.now();
    const bucket = rateBuckets.get(ip);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
    } else {
      bucket.count += 1;
      if (bucket.count > 300) {
        res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests; please retry shortly.' }, requestId: reqId });
        return;
      }
    }
    next();
  });

  // Health & Readiness
  router.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'kiu-unified-digital-campus-api',
      persistenceMode: repo.backendMode,
      demoMode: isDemoRoleSwitcherEnabled(),
      timestamp: new Date().toISOString(),
    });
  });

  // Public portal information (kiu.edu.pk view — zero student/staff PII)
  router.get('/public/overview', async (_req, res, next) => {
    try {
      const state = await repo.readState();
      res.json({
        universityName: 'Karakoram International University (KIU)',
        domains: ['kiu.edu.pk', 'lms.kiu.edu.pk', 'erp.kiu.edu.pk'],
        demoNotice: 'MVP/Pilot Prototype using synthetic demo data — not connected to live KIU production systems.',
        campuses: state.campuses,
        faculties: state.faculties,
        departments: state.departments.map((d) => ({ id: d.id, code: d.code, name: d.name, facultyId: d.facultyId, campusId: d.campusId })),
        programs: state.programs,
        activeTerm: state.academicTerms.find((t) => t.status === 'Active') || state.academicTerms[0],
        announcements: [
          {
            id: 'ANN-PUB-1',
            title: 'Fall 2026 Pilot Portal & Low-Bandwidth Offline Draft Mode Active',
            date: '2026-12-15',
            category: 'Academic Technology',
            summary: 'Students across Gilgit and Hunza campuses can draft assignments offline and receive server-verified receipts upon reconnection.',
          },
          {
            id: 'ANN-PUB-2',
            title: 'Spring 2026 Official Examination Results Published',
            date: '2026-06-18',
            category: 'Examinations',
            summary: 'Controller of Examinations has published verified Spring 2026 results in the Student Portal.',
          },
          {
            id: 'ANN-PUB-3',
            title: 'Undergraduate Admissions Cycle — Gilgit & Hunza Campuses',
            date: '2026-12-01',
            category: 'Admissions',
            summary: 'BSCS, BSSE, BBA, and BS Mathematics program information available; confirm final dates with KIU Admissions Office.',
          },
        ],
        demoAccountsAvailable: isDemoRoleSwitcherEnabled()
          ? state.roleAssignments
              .filter((ra) => ra.active)
              .map((ra) => {
                const u = state.users.find((usr) => usr.id === ra.userId);
                const sp = state.studentProfiles.find((s) => s.userId === ra.userId);
                return {
                  userId: ra.userId,
                  assignmentId: ra.id,
                  role: ra.role,
                  roleLabel: ROLE_METADATA[ra.role].label,
                  displayName: u?.displayName || ra.userId,
                  studentNumber: sp?.studentNumber,
                  campusId: ra.campusId,
                  departmentId: ra.departmentId,
                };
              })
          : [],
      });
    } catch (err) {
      next(err);
    }
  });

  // Demo SSO / Role Switcher (explicitly gated by environment)
  router.post('/auth/demo-session', async (req, res, next) => {
    try {
      if (!isDemoRoleSwitcherEnabled()) {
        throw new ApiAuthError(403, 'DEMO_SWITCHER_DISABLED', 'Demo role switcher is disabled in production.');
      }
      const schema = z.object({
        userId: z.string().min(1),
        assignmentId: z.string().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Valid userId is required.');
      }

      const state = await repo.readState();
      const user = state.users.find((u) => u.id === parsed.data.userId && u.status === 'ACTIVE');
      if (!user) {
        throw new ApiAuthError(404, 'USER_NOT_FOUND', 'Demo user account not found or inactive.');
      }
      const assignments = state.roleAssignments.filter((ra) => ra.userId === user.id && ra.active);
      const assignment = parsed.data.assignmentId
        ? assignments.find((a) => a.id === parsed.data.assignmentId)
        : assignments[0];
      if (!assignment) {
        throw new ApiAuthError(403, 'NO_ACTIVE_ROLE', 'User has no active role assignment.');
      }

      const token = signSessionToken(user.id, assignment.id);
      const studentProfile = state.studentProfiles.find((sp) => sp.userId === user.id);
      const staffProfile = state.staffProfiles.find((st) => st.userId === user.id);
      const notifications = state.notifications.filter((n) => n.recipientId === user.id).slice(0, 20);

      res.json({
        token,
        user,
        activeAssignment: assignment,
        allAssignments: assignments,
        studentProfile,
        staffProfile,
        notifications,
        demoMode: true,
      });
    } catch (err) {
      next(err);
    }
  });

  // Reset demo data (dev/demo mode only)
  router.post('/demo/reset', async (_req, res, next) => {
    try {
      if (!isDemoRoleSwitcherEnabled()) {
        throw new ApiAuthError(403, 'FORBIDDEN', 'Demo reset is disabled in production.');
      }
      await repo.resetDemoState();
      res.json({ ok: true, message: 'Synthetic demo dataset restored to baseline.' });
    } catch (err) {
      next(err);
    }
  });

  // All routes below require authenticated server-verified session
  router.get('/me', async (req, res, next) => {
    try {
      const state = await repo.readState();
      const caller = resolveCaller(req, state, res.locals.requestId);
      const notifications = state.notifications.filter((n) => n.recipientId === caller.user.id).slice(0, 20);
      res.json({
        user: caller.user,
        activeAssignment: caller.assignment,
        allAssignments: caller.allAssignments,
        studentProfile: caller.studentProfile,
        staffProfile: caller.staffProfile,
        permissions: ROLE_PERMISSIONS[caller.assignment.role],
        notifications,
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me/permissions', async (req, res, next) => {
    try {
      const state = await repo.readState();
      const caller = resolveCaller(req, state, res.locals.requestId);
      res.json({
        role: caller.assignment.role,
        scope: {
          campusId: caller.assignment.campusId || null,
          facultyId: caller.assignment.facultyId || null,
          departmentId: caller.assignment.departmentId || null,
        },
        permissions: ROLE_PERMISSIONS[caller.assignment.role],
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/notifications/:id/read', async (req, res, next) => {
    try {
      const id = getParam(req.params.id);
      const updated = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        const n = state.notifications.find((item) => item.id === id);
        if (!n) throw new ApiAuthError(404, 'NOT_FOUND', 'Notification not found.');
        if (n.recipientId !== caller.user.id) {
          throw new ApiAuthError(403, 'FORBIDDEN', 'Cannot modify another user notification.');
        }
        n.deliveryState = 'Read';
        n.readAt = new Date().toISOString();
        return n;
      });
      res.json({ notification: updated });
    } catch (err) {
      next(err);
    }
  });

  // Scoped Student Profile Lookup (Negative test target: Student A cannot read Student B!)
  router.get('/students/:id', async (req, res, next) => {
    try {
      const targetUserId = getParam(req.params.id);
      const state = await repo.readState();
      const caller = resolveCaller(req, state, res.locals.requestId);

      if (caller.assignment.role === 'STUDENT') {
        assertStudentOwnership(caller, targetUserId);
      } else if (caller.assignment.role === 'IT_SUPPORT' || caller.assignment.role === 'VC') {
        throw new ApiAuthError(403, 'FORBIDDEN_PII', 'Role cannot access individual student academic records.');
      }

      const profile = state.studentProfiles.find((sp) => sp.userId === targetUserId || sp.id === targetUserId);
      if (!profile) throw new ApiAuthError(404, 'NOT_FOUND', 'Student profile not found.');
      const user = state.users.find((u) => u.id === profile.userId);
      res.json({ profile, displayName: user?.displayName, email: user?.email });
    } catch (err) {
      next(err);
    }
  });

  // Academic Reference Endpoints
  router.get('/academics/catalogue', async (req, res, next) => {
    try {
      const state = await repo.readState();
      resolveCaller(req, state, res.locals.requestId);
      res.json({
        campuses: state.campuses,
        faculties: state.faculties,
        departments: state.departments,
        programs: state.programs,
        terms: state.academicTerms,
        courses: state.courses,
        offerings: state.courseOfferings,
      });
    } catch (err) {
      next(err);
    }
  });

  // Enrollments (Student sees own; HOD/Registrar see scoped)
  router.get('/enrollments/me', async (req, res, next) => {
    try {
      const state = await repo.readState();
      const caller = resolveCaller(req, state, res.locals.requestId);
      requirePermission(caller, 'enrollment:read');

      const myEnrollments = state.enrollments.filter((e) => e.studentId === caller.user.id);
      const enriched = myEnrollments.map((enr) => {
        const offering = state.courseOfferings.find((o) => o.id === enr.offeringId);
        const course = state.courses.find((c) => c.id === offering?.courseId);
        const instructor = state.users.find((u) => offering?.instructorIds.includes(u.id));
        const att = state.attendanceRecords.filter(
          (r) => r.offeringId === enr.offeringId && r.studentId === caller.user.id
        );
        return {
          enrollment: enr,
          offering,
          course,
          instructorName: instructor?.displayName || 'TBA',
          attendancePct: calculateAttendancePercentage(att),
        };
      });
      res.json({ items: enriched });
    } catch (err) {
      next(err);
    }
  });

  // Course Workspace Detail (ABAC: Student must be enrolled; Faculty must be assigned; HOD/Dean scoped to dept/faculty)
  router.get('/offerings/:id/workspace', async (req, res, next) => {
    try {
      const offeringId = getParam(req.params.id);
      const state = await repo.readState();
      const caller = resolveCaller(req, state, res.locals.requestId);
      requirePermission(caller, 'course:read');

      const offering = state.courseOfferings.find((o) => o.id === offeringId);
      if (!offering) throw new ApiAuthError(404, 'NOT_FOUND', 'Course offering not found.');
      const course = state.courses.find((c) => c.id === offering.courseId);
      const dept = state.departments.find((d) => d.id === offering.departmentId);

      if (caller.assignment.role === 'STUDENT') {
        const enrolled = state.enrollments.some(
          (e) => e.offeringId === offeringId && e.studentId === caller.user.id && e.status !== 'Dropped'
        );
        if (!enrolled) {
          throw new ApiAuthError(403, 'FORBIDDEN_NOT_ENROLLED', 'You are not enrolled in this course offering.');
        }
        if (offering.publishedState === 'Draft') {
          throw new ApiAuthError(403, 'COURSE_UNPUBLISHED', 'Course workspace is currently in draft.');
        }
      } else if (caller.assignment.role === 'FACULTY') {
        assertFacultyAssignedToOffering(caller, offering.instructorIds);
      } else if (caller.assignment.role === 'HOD' || caller.assignment.role === 'DEAN') {
        if (!canAccessDepartment(caller.assignment, offering.departmentId, dept?.facultyId)) {
          throw new ApiAuthError(403, 'FORBIDDEN_OUT_OF_SCOPE', 'Offering is outside your department/faculty scope.');
        }
      }

      const materials = state.courseMaterials.filter((m) => m.offeringId === offeringId);
      const lectures = state.lectures.filter((l) => l.offeringId === offeringId);
      const discussions = state.discussions.filter((d) => d.offeringId === offeringId);
      const assignments = state.assignments.filter((a) => a.offeringId === offeringId);
      const rubrics = state.rubrics.filter((r) => r.offeringId === offeringId);
      const allQuizzes = state.quizzes.filter((q) => q.offeringId === offeringId);
      const visibleQuizzes =
        caller.assignment.role === 'STUDENT'
          ? allQuizzes.filter((q) => q.published && q.status !== 'Draft' && q.status !== 'Archived')
          : allQuizzes;
      const instructors = state.users
        .filter((u) => offering.instructorIds.includes(u.id))
        .map((u) => ({ id: u.id, displayName: u.displayName, email: u.email }));

      // Scope submissions, attendance, and grades strictly by role!
      const submissions =
        caller.assignment.role === 'STUDENT'
          ? state.submissions.filter((s) => s.offeringId === offeringId && s.studentId === caller.user.id)
          : state.submissions.filter((s) => s.offeringId === offeringId);

      const quizAttempts =
        caller.assignment.role === 'STUDENT'
          ? state.quizAttempts.filter((qa) => qa.offeringId === offeringId && qa.studentId === caller.user.id)
          : state.quizAttempts.filter((qa) => qa.offeringId === offeringId);

      const attendanceSessions = state.attendanceSessions.filter((s) => s.offeringId === offeringId);
      const attendanceRecords =
        caller.assignment.role === 'STUDENT'
          ? state.attendanceRecords.filter((r) => r.offeringId === offeringId && r.studentId === caller.user.id)
          : state.attendanceRecords.filter((r) => r.offeringId === offeringId);

      const correctionRequests = state.attendanceCorrectionRequests.filter((cr) => cr.offeringId === offeringId);

      const roster =
        caller.assignment.role === 'STUDENT'
          ? []
          : state.enrollments
              .filter((e) => e.offeringId === offeringId && e.status === 'Enrolled')
              .map((e) => {
                const u = state.users.find((usr) => usr.id === e.studentId);
                const sp = state.studentProfiles.find((s) => s.userId === e.studentId);
                return {
                  studentId: e.studentId,
                  displayName: u?.displayName || e.studentId,
                  studentNumber: sp?.studentNumber || e.studentId,
                };
              });

      // Students ONLY see officially published results (never draft/submitted/validated grade sheets!)
      const publishedResults = state.results.filter(
        (r) =>
          r.offeringId === offeringId &&
          r.publicationState !== 'Unpublished' &&
          (caller.assignment.role !== 'STUDENT' || r.studentId === caller.user.id)
      );

      const gradeSheet =
        caller.assignment.role === 'STUDENT'
          ? null
          : state.gradeSheets.find((gs) => gs.offeringId === offeringId) || null;

      res.json({
        offering,
        course,
        department: dept,
        instructors,
        materials,
        lectures,
        discussions,
        assignments,
        rubrics,
        submissions,
        quizzes: caller.assignment.role === 'STUDENT'
          ? visibleQuizzes.map((q) => {
              const attempted = quizAttempts.some((qa) => qa.quizId === q.id);
              return {
                ...q,
                questions: q.questions.map(
                  ({ correctOptionIndex: _hiddenIdx, correctAnswerText: _hiddenAns, explanation, ...rest }) => ({
                    ...rest,
                    ...(attempted && explanation ? { explanation } : {}),
                  })
                ),
              };
            })
          : visibleQuizzes,
        quizAttempts,
        attendanceSessions,
        attendanceRecords,
        correctionRequests: caller.assignment.role === 'STUDENT' ? [] : correctionRequests,
        roster,
        publishedResults,
        gradeSheet,
      });
    } catch (err) {
      next(err);
    }
  });

  // Post discussion / announcement in course workspace
  router.post('/offerings/:id/discussions', async (req, res, next) => {
    try {
      const offeringId = getParam(req.params.id);
      const schema = z.object({
        title: z.string().min(2).max(160),
        body: z.string().min(2).max(2000),
        isAnnouncement: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid discussion post payload.');

      const post = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'course:read');
        const offering = state.courseOfferings.find((o) => o.id === offeringId);
        if (!offering) throw new ApiAuthError(404, 'NOT_FOUND', 'Offering not found.');
        if (caller.assignment.role === 'STUDENT') {
          const enrolled = state.enrollments.some((e) => e.offeringId === offeringId && e.studentId === caller.user.id);
          if (!enrolled) throw new ApiAuthError(403, 'FORBIDDEN_NOT_ENROLLED', 'Not enrolled in course.');
        } else if (caller.assignment.role === 'FACULTY') {
          assertFacultyAssignedToOffering(caller, offering.instructorIds);
        }

        const isAnn = Boolean(parsed.data.isAnnouncement && caller.assignment.role !== 'STUDENT');
        const item = {
          id: createId('DSC'),
          offeringId,
          authorId: caller.user.id,
          authorDisplayName: caller.user.displayName,
          authorRoleLabel: ROLE_METADATA[caller.assignment.role].shortLabel,
          title: parsed.data.title.trim(),
          body: parsed.data.body.trim(),
          isAnnouncement: isAnn,
          createdAt: new Date().toISOString(),
        };
        state.discussions.unshift(item);
        if (isAnn) {
          const enrolledStudents = state.enrollments.filter((e) => e.offeringId === offeringId && e.status === 'Enrolled');
          for (const enr of enrolledStudents) {
            pushNotification(state, enr.studentId, `Course Announcement: ${item.title}`, item.body);
          }
        }
        return item;
      });

      res.status(201).json({ discussion: post });
    } catch (err) {
      next(err);
    }
  });

  // Student Assignment Submission (server validates ownership, deadline, allowed file type/size, idempotency!)
  router.post('/assignments/:id/submissions', async (req, res, next) => {
    try {
      const assignmentId = getParam(req.params.id);
      const schema = z.object({
        textResponse: z.string().min(5).max(8000),
        fileName: z.string().min(1).max(160),
        fileSizeKb: z.number().int().positive().max(25_000),
        idempotencyKey: z.string().min(8).max(128).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Submission requires textResponse (min 5 chars), fileName, and valid fileSizeKb.');
      }

      const result = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'assignment:submit');

        const idemKey = parsed.data.idempotencyKey || (req.headers['idempotency-key'] as string | undefined);
        if (idemKey && state.idempotencyKeys[idemKey]) {
          return state.idempotencyKeys[idemKey].response;
        }

        const assignment = state.assignments.find((a) => a.id === assignmentId);
        if (!assignment) throw new ApiAuthError(404, 'NOT_FOUND', 'Assignment not found.');

        const enrolled = state.enrollments.some(
          (e) => e.offeringId === assignment.offeringId && e.studentId === caller.user.id && e.status === 'Enrolled'
        );
        if (!enrolled) {
          throw new ApiAuthError(403, 'FORBIDDEN_NOT_ENROLLED', 'You are not enrolled in this course.');
        }

        const extMatch = parsed.data.fileName.toLowerCase().match(/\.[a-z0-9]+$/);
        const ext = extMatch ? extMatch[0] : '';
        if (!assignment.allowedFileTypes.includes(ext)) {
          throw new ApiAuthError(
            400,
            'INVALID_FILE_TYPE',
            `File type "${ext || 'unknown'}" is not permitted. Allowed: ${assignment.allowedFileTypes.join(', ')}.`
          );
        }

        if (parsed.data.fileSizeKb > assignment.maxSizeMb * 1024) {
          throw new ApiAuthError(
            400,
            'FILE_TOO_LARGE',
            `File exceeds the ${assignment.maxSizeMb} MB limit for low-bandwidth submissions.`
          );
        }

        const priorAttempts = state.submissions.filter(
          (s) => s.assignmentId === assignmentId && s.studentId === caller.user.id
        );
        if (priorAttempts.length >= assignment.maxAttempts) {
          throw new ApiAuthError(
            409,
            'MAX_ATTEMPTS_REACHED',
            `Maximum attempts (${assignment.maxAttempts}) reached for this assignment.`
          );
        }

        const nowIso = new Date().toISOString();
        const isLate = new Date(nowIso).getTime() > new Date(assignment.dueAt).getTime();
        const receiptId = `RCPT-2026-${crypto.randomInt(10000, 99999)}`;

        const submission = {
          id: createId('SUB'),
          assignmentId,
          offeringId: assignment.offeringId,
          studentId: caller.user.id,
          attemptNumber: priorAttempts.length + 1,
          textResponse: parsed.data.textResponse.trim(),
          fileName: parsed.data.fileName.trim(),
          fileType: ext,
          fileSizeKb: parsed.data.fileSizeKb,
          submittedAt: nowIso,
          receiptId,
          status: isLate ? ('Late' as const) : ('Submitted' as const),
        };

        state.submissions.unshift(submission);
        const offering = state.courseOfferings.find((o) => o.id === assignment.offeringId);
        if (offering) {
          for (const instId of offering.instructorIds) {
            pushNotification(
              state,
              instId,
              'New Assignment Submission',
              `${caller.user.displayName} submitted ${assignment.title} (${receiptId}).`
            );
          }
        }
        emitDomainEvent(state, 'AssignmentSubmitted', submission.id, ['FacultyGradingQueue', 'StudentReceipt', 'AuditLog']);
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'ASSIGNMENT_SUBMITTED',
          resourceType: 'Submission',
          resourceId: submission.id,
          reason: `Submitted attempt #${submission.attemptNumber}`,
          requestId: caller.requestId,
          beforeSummary: 'none',
          afterSummary: `status=${submission.status}, receipt=${receiptId}`,
        });

        const responsePayload = { submission, receiptId, serverTimestamp: nowIso };
        if (idemKey) {
          state.idempotencyKeys[idemKey] = {
            endpoint: `POST /assignments/${assignmentId}/submissions`,
            response: responsePayload,
            createdAt: nowIso,
          };
        }
        return responsePayload;
      });

      res.status(201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // Low-Stakes & Graded Quiz Submission (server-side scoring + textAnswers + idempotencyKey support)
  router.post('/quizzes/:id/attempts', async (req, res, next) => {
    try {
      const quizId = getParam(req.params.id);
      const schema = z.object({
        answers: z.record(z.string(), z.number().int().nonnegative()).optional().default({}),
        textAnswers: z.record(z.string(), z.string().max(2000)).optional(),
        idempotencyKey: z.string().min(8).max(120).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid quiz answers payload.');
      const headerIdem = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'].trim() : '';
      const idempotencyKey = parsed.data.idempotencyKey?.trim() || headerIdem || undefined;

      const attempt = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'assignment:submit');
        const quiz = state.quizzes.find((q) => q.id === quizId);
        if (!quiz) throw new ApiAuthError(404, 'NOT_FOUND', 'Quiz not found.');
        if (!quiz.published || quiz.status === 'Draft' || quiz.status === 'Archived') {
          throw new ApiAuthError(409, 'QUIZ_NOT_PUBLISHED', 'Quiz is not currently open for student attempts.');
        }

        const enrolled = state.enrollments.some(
          (e) => e.offeringId === quiz.offeringId && e.studentId === caller.user.id && e.status === 'Enrolled'
        );
        if (!enrolled) throw new ApiAuthError(403, 'FORBIDDEN_NOT_ENROLLED', 'Not enrolled in course.');

        if (idempotencyKey) {
          const existingByIdem = state.quizAttempts.find(
            (a) => a.quizId === quizId && a.studentId === caller.user.id && a.idempotencyKey === idempotencyKey
          );
          if (existingByIdem) return existingByIdem;
        }

        const prior = state.quizAttempts.filter((a) => a.quizId === quizId && a.studentId === caller.user.id);
        if (prior.length >= quiz.maxAttempts) {
          throw new ApiAuthError(409, 'MAX_ATTEMPTS_REACHED', 'Maximum quiz attempts reached.');
        }

        let score = 0;
        let maxScore = 0;
        let hasShortAnswer = false;
        for (const q of quiz.questions) {
          maxScore += q.points;
          const qType = q.type || 'MCQ';
          if (qType === 'SHORT_ANSWER') {
            hasShortAnswer = true;
          } else if (parsed.data.answers[q.id] === q.correctOptionIndex) {
            score += q.points;
          }
        }

        const cleanedTextAnswers = parsed.data.textAnswers
          ? Object.fromEntries(
              Object.entries(parsed.data.textAnswers).map(([k, v]) => [k, v.trim()])
            )
          : undefined;

        const item = {
          id: createId('QATT'),
          quizId,
          offeringId: quiz.offeringId,
          studentId: caller.user.id,
          answers: parsed.data.answers,
          ...(cleanedTextAnswers ? { textAnswers: cleanedTextAnswers } : {}),
          gradingState: hasShortAnswer ? ('Pending Manual Review' as const) : ('Auto-Graded' as const),
          score,
          maxScore,
          submittedAt: new Date().toISOString(),
          receiptId: `QRCPT-2026-${crypto.randomInt(10000, 99999)}`,
          idempotencyKey,
        };
        state.quizAttempts.unshift(item);
        return item;
      });

      res.status(201).json({ attempt });
    } catch (err) {
      next(err);
    }
  });

  // Student Attendance, Results, Transcript Requests, Admit Card
  router.get('/student/portal-summary', async (req, res, next) => {
    try {
      const state = await repo.readState();
      const caller = resolveCaller(req, state, res.locals.requestId);
      requireAnyRole(caller, ['STUDENT']);

      const enrollments = state.enrollments.filter((e) => e.studentId === caller.user.id);
      const offeringIds = new Set(enrollments.map((e) => e.offeringId));

      const courses = enrollments.map((e) => {
        const offering = state.courseOfferings.find((o) => o.id === e.offeringId);
        const course = state.courses.find((c) => c.id === offering?.courseId);
        const att = state.attendanceRecords.filter((r) => r.offeringId === e.offeringId && r.studentId === caller.user.id);
        return {
          enrollment: e,
          offering,
          course,
          attendancePct: calculateAttendancePercentage(att),
          sessionsCount: att.length,
        };
      });

      const upcomingAssignments = state.assignments
        .filter((a) => offeringIds.has(a.offeringId))
        .map((a) => {
          const submission = state.submissions.find(
            (s) => s.assignmentId === a.id && s.studentId === caller.user.id
          );
          const offering = state.courseOfferings.find((o) => o.id === a.offeringId);
          const course = state.courses.find((c) => c.id === offering?.courseId);
          return { assignment: a, courseCode: course?.courseCode || a.offeringId, submission: submission || null };
        });

      const publishedResults = state.results
        .filter((r) => r.studentId === caller.user.id && r.publicationState !== 'Unpublished')
        .map((r) => {
          const offering = state.courseOfferings.find((o) => o.id === r.offeringId);
          const course = state.courses.find((c) => c.id === offering?.courseId);
          const term = state.academicTerms.find((t) => t.id === r.termId);
          return {
            result: r,
            courseCode: course?.courseCode || r.offeringId,
            courseTitle: course?.title || 'Course',
            termCode: term?.code || r.termId,
          };
        });

      const gpa = calculateGpa(publishedResults.map((p) => p.result));
      const feeAccount = state.feeAccounts.find((fa) => fa.studentId === caller.user.id) || null;
      const challans = state.challans.filter((c) => c.studentId === caller.user.id);
      const exams = state.exams
        .filter((ex) => offeringIds.has(ex.offeringId))
        .map((ex) => {
          const att = state.attendanceRecords.filter((r) => r.offeringId === ex.offeringId && r.studentId === caller.user.id);
          const attPct = calculateAttendancePercentage(att);
          const feeCleared = feeAccount?.clearanceStatus === 'Cleared';
          return {
            exam: ex,
            attendancePct: attPct,
            feeCleared,
            eligible: attPct >= ex.minAttendancePct && (!ex.requireFeeClearance || feeCleared),
          };
        });

      const publishedQuizzes = state.quizzes
        .filter(
          (q) =>
            offeringIds.has(q.offeringId) &&
            q.published &&
            q.status !== 'Draft' &&
            q.status !== 'Archived'
        )
        .map((q) => {
          const offering = state.courseOfferings.find((o) => o.id === q.offeringId);
          const course = state.courses.find((c) => c.id === offering?.courseId);
          const myAttempts = state.quizAttempts.filter(
            (qa) => qa.quizId === q.id && qa.studentId === caller.user.id
          );
          const maxScore = q.totalMarks ?? q.questions.reduce((s, item) => s + item.points, 0);
          const bestScore =
            myAttempts.length > 0 ? Math.max(...myAttempts.map((a) => a.score)) : null;
          const pendingManualReview = myAttempts.some(
            (a) => a.gradingState === 'Pending Manual Review'
          );
          return {
            quiz: {
              id: q.id,
              offeringId: q.offeringId,
              title: q.title,
              cloCode: q.cloCode,
              dueAt: q.dueAt,
              timeLimitMinutes: q.timeLimitMinutes,
              totalMarks: maxScore,
              maxAttempts: q.maxAttempts,
              isLowStakes: q.isLowStakes,
              questionCount: q.questions.length,
            },
            courseCode: course?.courseCode || q.offeringId,
            attemptsCount: myAttempts.length,
            bestScore,
            lastSubmittedAt: myAttempts[0]?.submittedAt || null,
            pendingManualReview,
          };
        });

      const transcriptRequests = state.transcriptRequests.filter((tr) => tr.studentId === caller.user.id);

      res.json({
        courses,
        upcomingAssignments,
        publishedQuizzes,
        publishedResults,
        computedGpa: gpa,
        feeAccount,
        challans,
        exams,
        transcriptRequests,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/student/transcript-requests', async (req, res, next) => {
    try {
      const schema = z.object({ purpose: z.string().min(3).max(200) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Purpose is required.');

      const tr = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requireAnyRole(caller, ['STUDENT']);
        const feeAccount = state.feeAccounts.find((fa) => fa.studentId === caller.user.id);
        const feeCleared = feeAccount?.clearanceStatus === 'Cleared';
        const hasPublished = state.results.some((r) => r.studentId === caller.user.id && r.publicationState !== 'Unpublished');

        const item = {
          id: createId('TRQ'),
          studentId: caller.user.id,
          purpose: parsed.data.purpose.trim(),
          feeCleared,
          academicEligible: hasPublished,
          status: feeCleared && hasPublished ? ('Dept Verified' as const) : ('Requested' as const),
          requestedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };
        state.transcriptRequests.unshift(item);
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'TRANSCRIPT_REQUESTED',
          resourceType: 'TranscriptRequest',
          resourceId: item.id,
          reason: item.purpose,
          requestId: caller.requestId,
          beforeSummary: 'none',
          afterSummary: `status=${item.status}, feeCleared=${feeCleared}`,
        });
        return item;
      });

      res.status(201).json({ transcriptRequest: tr });
    } catch (err) {
      next(err);
    }
  });

  // FACULTY ROUTES
  router.get('/faculty/overview', async (req, res, next) => {
    try {
      const state = await repo.readState();
      const caller = resolveCaller(req, state, res.locals.requestId);
      requireAnyRole(caller, ['FACULTY']);

      const assignedOfferings = state.courseOfferings
        .filter((o) => o.instructorIds.includes(caller.user.id))
        .map((o) => {
          const course = state.courses.find((c) => c.id === o.courseId);
          const enrolledCount = state.enrollments.filter((e) => e.offeringId === o.id && e.status === 'Enrolled').length;
          const pendingGrading = state.submissions.filter(
            (s) => s.offeringId === o.id && (s.status === 'Submitted' || s.status === 'Late')
          ).length;
          const gradeSheet = state.gradeSheets.find((gs) => gs.offeringId === o.id);
          return {
            offering: o,
            course,
            enrolledCount,
            pendingGrading,
            gradeSheetState: gradeSheet?.state || 'Draft',
          };
        });

      const ungradedQueue = state.submissions
        .filter((s) => {
          const off = state.courseOfferings.find((o) => o.id === s.offeringId);
          return off?.instructorIds.includes(caller.user.id) && (s.status === 'Submitted' || s.status === 'Late');
        })
        .map((s) => {
          const stu = state.users.find((u) => u.id === s.studentId);
          const sp = state.studentProfiles.find((p) => p.userId === s.studentId);
          const asn = state.assignments.find((a) => a.id === s.assignmentId);
          return { submission: s, studentName: stu?.displayName, studentNumber: sp?.studentNumber, assignmentTitle: asn?.title };
        });

      res.json({ assignedOfferings, ungradedQueue });
    } catch (err) {
      next(err);
    }
  });

  // Faculty Course Builder: add module / material / publish
  router.post('/offerings/:id/modules', async (req, res, next) => {
    try {
      const offeringId = getParam(req.params.id);
      const schema = z.object({
        weekNumber: z.number().int().min(1).max(18),
        title: z.string().min(3).max(160),
        summary: z.string().min(3).max(500),
        closMapped: z.array(z.string()).min(1),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid weekly module data.');

      const offering = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'course:manage');
        const off = state.courseOfferings.find((o) => o.id === offeringId);
        if (!off) throw new ApiAuthError(404, 'NOT_FOUND', 'Course offering not found.');
        assertFacultyAssignedToOffering(caller, off.instructorIds);

        off.weeklyModules.push(parsed.data);
        off.weeklyModules.sort((a, b) => a.weekNumber - b.weekNumber);
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'COURSE_MODULE_ADDED',
          resourceType: 'CourseOffering',
          resourceId: offeringId,
          reason: `Added week ${parsed.data.weekNumber} module`,
          requestId: caller.requestId,
          beforeSummary: `${off.weeklyModules.length - 1} modules`,
          afterSummary: `${off.weeklyModules.length} modules`,
        });
        return off;
      });
      res.status(201).json({ offering });
    } catch (err) {
      next(err);
    }
  });

  router.post('/offerings/:id/materials', async (req, res, next) => {
    try {
      const offeringId = getParam(req.params.id);
      const schema = z.object({
        weekNumber: z.number().int().min(1).max(18),
        title: z.string().min(3).max(160),
        type: z.enum(['PDF', 'Slides', 'Reading', 'Dataset', 'Link']),
        fileSizeKb: z.number().int().positive().max(25_000),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid course material payload.');

      const material = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'course:manage');
        const off = state.courseOfferings.find((o) => o.id === offeringId);
        if (!off) throw new ApiAuthError(404, 'NOT_FOUND', 'Course offering not found.');
        assertFacultyAssignedToOffering(caller, off.instructorIds);

        const item = {
          id: createId('MAT'),
          offeringId,
          weekNumber: parsed.data.weekNumber,
          title: parsed.data.title.trim(),
          type: parsed.data.type,
          fileSizeKb: parsed.data.fileSizeKb,
          objectStoragePath: `/demo-storage/${offeringId.toLowerCase()}/w${parsed.data.weekNumber}-${Date.now()}`,
          visibility: 'Enrolled' as const,
          publishedAt: new Date().toISOString(),
          createdBy: caller.user.id,
        };
        state.courseMaterials.push(item);
        return item;
      });
      res.status(201).json({ material });
    } catch (err) {
      next(err);
    }
  });

  router.post('/offerings/:id/publish', async (req, res, next) => {
    try {
      const offeringId = getParam(req.params.id);
      const offering = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'course:publish');
        const off = state.courseOfferings.find((o) => o.id === offeringId);
        if (!off) throw new ApiAuthError(404, 'NOT_FOUND', 'Offering not found.');
        assertFacultyAssignedToOffering(caller, off.instructorIds);

        const prior = off.publishedState;
        off.publishedState = 'Published';
        const enrolled = state.enrollments.filter((e) => e.offeringId === offeringId && e.status === 'Enrolled');
        for (const enr of enrolled) {
          pushNotification(state, enr.studentId, 'Course Published', `Course offering ${offeringId} is now live.`);
        }
        emitDomainEvent(state, 'CoursePublished', offeringId, ['StudentFeed', 'Notifications']);
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'COURSE_PUBLISHED',
          resourceType: 'CourseOffering',
          resourceId: offeringId,
          reason: 'Faculty published course materials',
          requestId: caller.requestId,
          beforeSummary: `publishedState=${prior}`,
          afterSummary: 'publishedState=Published',
        });
        return off;
      });
      res.json({ offering });
    } catch (err) {
      next(err);
    }
  });

  // Faculty creates Assignment with Rubric
  router.post('/offerings/:id/assignments', async (req, res, next) => {
    try {
      const offeringId = getParam(req.params.id);
      const schema = z.object({
        title: z.string().min(3).max(160),
        instructions: z.string().min(5).max(3000),
        dueAt: z.string().min(8),
        maxMarks: z.number().int().min(1).max(100),
        allowedFileTypes: z.array(z.string()).min(1),
        maxSizeMb: z.number().int().min(1).max(20),
        criteria: z.array(z.object({ title: z.string().min(2), maxPoints: z.number().int().min(1), description: z.string() })).min(1),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid assignment payload.');

      const created = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'assignment:create');
        const off = state.courseOfferings.find((o) => o.id === offeringId);
        if (!off) throw new ApiAuthError(404, 'NOT_FOUND', 'Offering not found.');
        assertFacultyAssignedToOffering(caller, off.instructorIds);

        const rubricId = createId('RUB');
        const rubric = {
          id: rubricId,
          offeringId,
          title: `${parsed.data.title} Rubric`,
          criteria: parsed.data.criteria.map((c, idx) => ({
            id: `${rubricId}-C${idx + 1}`,
            title: c.title,
            maxPoints: c.maxPoints,
            description: c.description,
          })),
        };
        state.rubrics.push(rubric);

        const assignment = {
          id: createId('ASN'),
          offeringId,
          title: parsed.data.title.trim(),
          instructions: parsed.data.instructions.trim(),
          dueAt: parsed.data.dueAt,
          maxMarks: parsed.data.maxMarks,
          allowedFileTypes: parsed.data.allowedFileTypes,
          maxSizeMb: parsed.data.maxSizeMb,
          maxAttempts: 2,
          rubricId,
          createdBy: caller.user.id,
          createdAt: new Date().toISOString(),
        };
        state.assignments.unshift(assignment);
        return { assignment, rubric };
      });

      res.status(201).json(created);
    } catch (err) {
      next(err);
    }
  });

  // Faculty Quiz Builder & Management (Create, Edit, Duplicate, Publish/Archive, Manual Grade, Sync to Gradebook)
  const quizQuestionPayloadSchema = z.object({
    id: z.string().min(1).optional(),
    type: z.enum(['MCQ', 'TRUE_FALSE', 'SHORT_ANSWER']).default('MCQ'),
    prompt: z.string().min(3).max(600),
    options: z.array(z.string().max(300)).optional().default([]),
    correctOptionIndex: z.number().int().min(-1).max(10).optional().default(0),
    correctAnswerText: z.string().max(600).optional(),
    explanation: z.string().max(600).optional(),
    points: z.number().min(0.5).max(100),
  });

  function normalizeQuizQuestions(
    rawQuestions: Array<z.infer<typeof quizQuestionPayloadSchema>>
  ) {
    return rawQuestions.map((q, idx) => {
      const qType = q.type || 'MCQ';
      if (qType === 'TRUE_FALSE') {
        const opts = ['True', 'False'];
        const ansIdx = q.correctOptionIndex === 1 ? 1 : 0;
        return {
          id: q.id?.trim() || `Q${idx + 1}`,
          type: 'TRUE_FALSE' as const,
          prompt: q.prompt.trim(),
          options: opts,
          correctOptionIndex: ansIdx,
          explanation: q.explanation?.trim() || undefined,
          points: q.points,
        };
      }
      if (qType === 'SHORT_ANSWER') {
        return {
          id: q.id?.trim() || `Q${idx + 1}`,
          type: 'SHORT_ANSWER' as const,
          prompt: q.prompt.trim(),
          options: [],
          correctOptionIndex: -1,
          correctAnswerText: q.correctAnswerText?.trim() || undefined,
          explanation: q.explanation?.trim() || undefined,
          points: q.points,
        };
      }
      const cleanOpts = q.options.map((o) => o.trim()).filter(Boolean);
      if (cleanOpts.length < 2) {
        throw new ApiAuthError(400, 'VALIDATION_ERROR', `MCQ question ${idx + 1} must have at least 2 options.`);
      }
      const safeIdx = Math.min(Math.max(0, q.correctOptionIndex ?? 0), cleanOpts.length - 1);
      return {
        id: q.id?.trim() || `Q${idx + 1}`,
        type: 'MCQ' as const,
        prompt: q.prompt.trim(),
        options: cleanOpts,
        correctOptionIndex: safeIdx,
        explanation: q.explanation?.trim() || undefined,
        points: q.points,
      };
    });
  }

  router.post('/offerings/:id/quizzes', async (req, res, next) => {
    try {
      const offeringId = getParam(req.params.id);
      const schema = z.object({
        title: z.string().min(3).max(160),
        instructions: z.string().max(1500).optional(),
        cloCode: z.string().max(40).optional(),
        ploCode: z.string().max(40).optional(),
        timeLimitMinutes: z.number().int().min(1).max(180),
        passingMarks: z.number().min(0).max(500).optional(),
        maxAttempts: z.number().int().min(1).max(10).default(2),
        dueAt: z.string().optional(),
        status: z.enum(['Draft', 'Published']).default('Draft'),
        isLowStakes: z.boolean().optional().default(true),
        questions: z.array(quizQuestionPayloadSchema).min(1).max(50),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid quiz definition or questions payload.');
      }

      const created = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'quiz:manage');
        const off = state.courseOfferings.find((o) => o.id === offeringId);
        if (!off) throw new ApiAuthError(404, 'NOT_FOUND', 'Course offering not found.');
        assertFacultyAssignedToOffering(caller, off.instructorIds);

        const questions = normalizeQuizQuestions(parsed.data.questions);
        const totalMarks = questions.reduce((sum, q) => sum + q.points, 0);
        const nowIso = new Date().toISOString();
        const quizStatus = parsed.data.status;
        const quiz = {
          id: createId('QUIZ'),
          offeringId,
          title: parsed.data.title.trim(),
          instructions: parsed.data.instructions?.trim() || undefined,
          cloCode: parsed.data.cloCode?.trim() || undefined,
          ploCode: parsed.data.ploCode?.trim() || undefined,
          timeLimitMinutes: parsed.data.timeLimitMinutes,
          totalMarks,
          passingMarks: parsed.data.passingMarks ?? Math.ceil(totalMarks * 0.5),
          maxAttempts: parsed.data.maxAttempts,
          dueAt: parsed.data.dueAt || undefined,
          status: quizStatus,
          isLowStakes: parsed.data.isLowStakes,
          published: quizStatus === 'Published',
          createdBy: caller.user.id,
          createdAt: nowIso,
          updatedAt: nowIso,
          questions,
        };
        state.quizzes.unshift(quiz);

        if (quiz.published) {
          const enrolled = state.enrollments.filter((e) => e.offeringId === offeringId && e.status === 'Enrolled');
          for (const enr of enrolled) {
            pushNotification(
              state,
              enr.studentId,
              'New Quiz Published',
              `${quiz.title} (${totalMarks} marks, ${quiz.timeLimitMinutes} min) is now open.`
            );
          }
        }
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: quiz.published ? 'QUIZ_CREATED_AND_PUBLISHED' : 'QUIZ_DRAFT_CREATED',
          resourceType: 'Quiz',
          resourceId: quiz.id,
          reason: `Created ${questions.length}-question quiz for ${offeringId}`,
          requestId: caller.requestId,
          beforeSummary: 'none',
          afterSummary: `status=${quiz.status}, totalMarks=${totalMarks}`,
        });
        return quiz;
      });

      res.status(201).json({ quiz: created });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/quizzes/:id', async (req, res, next) => {
    try {
      const quizId = getParam(req.params.id);
      const schema = z.object({
        title: z.string().min(3).max(160).optional(),
        instructions: z.string().max(1500).optional(),
        cloCode: z.string().max(40).optional(),
        ploCode: z.string().max(40).optional(),
        timeLimitMinutes: z.number().int().min(1).max(180).optional(),
        passingMarks: z.number().min(0).max(500).optional(),
        maxAttempts: z.number().int().min(1).max(10).optional(),
        dueAt: z.string().optional(),
        status: z.enum(['Draft', 'Published', 'Archived']).optional(),
        isLowStakes: z.boolean().optional(),
        questions: z.array(quizQuestionPayloadSchema).min(1).max(50).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid quiz update payload.');

      const updated = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'quiz:manage');
        const quiz = state.quizzes.find((q) => q.id === quizId);
        if (!quiz) throw new ApiAuthError(404, 'NOT_FOUND', 'Quiz not found.');
        const off = state.courseOfferings.find((o) => o.id === quiz.offeringId);
        if (!off) throw new ApiAuthError(404, 'NOT_FOUND', 'Offering not found.');
        assertFacultyAssignedToOffering(caller, off.instructorIds);

        const priorStatus = quiz.status || (quiz.published ? 'Published' : 'Draft');
        if (parsed.data.title !== undefined) quiz.title = parsed.data.title.trim();
        if (parsed.data.instructions !== undefined) quiz.instructions = parsed.data.instructions.trim() || undefined;
        if (parsed.data.cloCode !== undefined) quiz.cloCode = parsed.data.cloCode.trim() || undefined;
        if (parsed.data.ploCode !== undefined) quiz.ploCode = parsed.data.ploCode.trim() || undefined;
        if (parsed.data.timeLimitMinutes !== undefined) quiz.timeLimitMinutes = parsed.data.timeLimitMinutes;
        if (parsed.data.maxAttempts !== undefined) quiz.maxAttempts = parsed.data.maxAttempts;
        if (parsed.data.dueAt !== undefined) quiz.dueAt = parsed.data.dueAt || undefined;
        if (parsed.data.isLowStakes !== undefined) quiz.isLowStakes = parsed.data.isLowStakes;
        if (parsed.data.questions !== undefined) {
          quiz.questions = normalizeQuizQuestions(parsed.data.questions);
          quiz.totalMarks = quiz.questions.reduce((sum, q) => sum + q.points, 0);
        }
        if (parsed.data.passingMarks !== undefined) quiz.passingMarks = parsed.data.passingMarks;
        if (parsed.data.status !== undefined) {
          quiz.status = parsed.data.status;
          quiz.published = parsed.data.status === 'Published';
        }
        quiz.updatedAt = new Date().toISOString();

        if (priorStatus !== 'Published' && quiz.status === 'Published') {
          const enrolled = state.enrollments.filter((e) => e.offeringId === quiz.offeringId && e.status === 'Enrolled');
          for (const enr of enrolled) {
            pushNotification(
              state,
              enr.studentId,
              'Quiz Assigned to Class',
              `${quiz.title} is now available in your Course Workspace -> Quizzes tab.`
            );
          }
        }
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action:
            parsed.data.status === 'Published'
              ? 'QUIZ_PUBLISHED'
              : parsed.data.status === 'Archived'
                ? 'QUIZ_ARCHIVED'
                : 'QUIZ_UPDATED',
          resourceType: 'Quiz',
          resourceId: quiz.id,
          reason: `Updated quiz settings for ${quiz.offeringId}`,
          requestId: caller.requestId,
          beforeSummary: `status=${priorStatus}`,
          afterSummary: `status=${quiz.status || 'Published'}, questions=${quiz.questions.length}`,
        });
        return quiz;
      });
      res.json({ quiz: updated });
    } catch (err) {
      next(err);
    }
  });

  router.post('/quizzes/:id/duplicate', async (req, res, next) => {
    try {
      const quizId = getParam(req.params.id);
      const duplicate = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'quiz:manage');
        const source = state.quizzes.find((q) => q.id === quizId);
        if (!source) throw new ApiAuthError(404, 'NOT_FOUND', 'Quiz not found.');
        const off = state.courseOfferings.find((o) => o.id === source.offeringId);
        if (!off) throw new ApiAuthError(404, 'NOT_FOUND', 'Offering not found.');
        assertFacultyAssignedToOffering(caller, off.instructorIds);

        const nowIso = new Date().toISOString();
        const copy = {
          ...source,
          id: createId('QUIZ'),
          title: `${source.title} (Copy)`,
          status: 'Draft' as const,
          published: false,
          createdBy: caller.user.id,
          createdAt: nowIso,
          updatedAt: nowIso,
          questions: source.questions.map((q) => ({ ...q, options: [...q.options] })),
        };
        state.quizzes.unshift(copy);
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'QUIZ_DUPLICATED',
          resourceType: 'Quiz',
          resourceId: copy.id,
          reason: `Duplicated from ${source.id}`,
          requestId: caller.requestId,
          beforeSummary: `source=${source.id}`,
          afterSummary: `status=Draft, questions=${copy.questions.length}`,
        });
        return copy;
      });
      res.status(201).json({ quiz: duplicate });
    } catch (err) {
      next(err);
    }
  });

  router.post('/quiz-attempts/:id/grade', async (req, res, next) => {
    try {
      const attemptId = getParam(req.params.id);
      const schema = z.object({
        manualScores: z.record(z.string(), z.number().nonnegative()),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Valid manualScores map required.');

      const attempt = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'quiz:manage');
        const att = state.quizAttempts.find((a) => a.id === attemptId);
        if (!att) throw new ApiAuthError(404, 'NOT_FOUND', 'Quiz attempt not found.');
        const off = state.courseOfferings.find((o) => o.id === att.offeringId);
        if (!off) throw new ApiAuthError(404, 'NOT_FOUND', 'Offering not found.');
        assertFacultyAssignedToOffering(caller, off.instructorIds);

        const quiz = state.quizzes.find((q) => q.id === att.quizId);
        if (!quiz) throw new ApiAuthError(404, 'NOT_FOUND', 'Parent quiz not found.');

        let totalScore = 0;
        const storedManual: Record<string, number> = { ...(att.manualScores || {}) };
        for (const q of quiz.questions) {
          const qType = q.type || 'MCQ';
          if (qType === 'SHORT_ANSWER') {
            const val = Number(parsed.data.manualScores[q.id] ?? storedManual[q.id] ?? 0);
            if (val > q.points) {
              throw new ApiAuthError(400, 'SCORE_EXCEEDS_MAX', `Score for "${q.prompt.slice(0, 30)}" exceeds ${q.points} pts.`);
            }
            storedManual[q.id] = Math.round(val * 100) / 100;
            totalScore += storedManual[q.id];
          } else if (att.answers[q.id] === q.correctOptionIndex) {
            totalScore += q.points;
          }
        }

        const priorScore = att.score;
        att.manualScores = storedManual;
        att.score = Math.round(totalScore * 100) / 100;
        att.gradingState = 'Graded';
        att.gradedBy = caller.user.id;
        att.gradedAt = new Date().toISOString();

        pushNotification(
          state,
          att.studentId,
          'Quiz Attempt Graded',
          `${quiz.title} scored ${att.score}/${att.maxScore} after instructor short-answer review.`
        );
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'QUIZ_ATTEMPT_GRADED',
          resourceType: 'QuizAttempt',
          resourceId: att.id,
          reason: `Graded short-answer responses for ${quiz.id}`,
          requestId: caller.requestId,
          beforeSummary: `score=${priorScore}`,
          afterSummary: `score=${att.score}/${att.maxScore}, gradingState=Graded`,
        });
        return att;
      });
      res.json({ attempt });
    } catch (err) {
      next(err);
    }
  });

  router.post('/quizzes/:id/sync-gradebook', async (req, res, next) => {
    try {
      const quizId = getParam(req.params.id);
      const result = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'grades:edit_draft');
        const quiz = state.quizzes.find((q) => q.id === quizId);
        if (!quiz) throw new ApiAuthError(404, 'NOT_FOUND', 'Quiz not found.');
        const off = state.courseOfferings.find((o) => o.id === quiz.offeringId);
        if (!off) throw new ApiAuthError(404, 'NOT_FOUND', 'Offering not found.');
        assertFacultyAssignedToOffering(caller, off.instructorIds);

        const gs = state.gradeSheets.find((g) => g.offeringId === quiz.offeringId);
        if (!gs) throw new ApiAuthError(404, 'NOT_FOUND', 'Grade sheet not initialized for this offering.');
        if (gs.state !== 'Draft') {
          throw new ApiAuthError(
            409,
            'GRADE_SHEET_LOCKED',
            `Cannot sync quiz scores because grade sheet is in "${gs.state}" state (must be Draft).`
          );
        }

        const attempts = state.quizAttempts.filter((a) => a.quizId === quizId);
        if (attempts.length === 0) {
          throw new ApiAuthError(400, 'NO_ATTEMPTS', 'No student quiz attempts recorded yet to sync.');
        }

        const nowIso = new Date().toISOString();
        let updatedStudents = 0;

        gs.entries = gs.entries.map((entry) => {
          const studentAttempts = attempts.filter((a) => a.studentId === entry.studentId);
          if (studentAttempts.length === 0) return entry;
          const best = studentAttempts.reduce((prev, curr) =>
            curr.score / (curr.maxScore || 1) > prev.score / (prev.maxScore || 1) ? curr : prev
          );
          const scaledOutOf10 = Math.min(10, Math.max(0, Math.round((best.score / (best.maxScore || 1)) * 10 * 10) / 10));
          updatedStudents += 1;
          best.syncedToGradebookAt = nowIso;
          return computeGradeEntry({
            studentId: entry.studentId,
            assignmentsScore: entry.assignmentsScore,
            quizzesScore: scaledOutOf10,
            midtermScore: entry.midtermScore,
            finalExamScore: entry.finalExamScore,
            remarks: entry.remarks,
          });
        });

        gs.updatedAt = nowIso;
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'QUIZ_SCORES_SYNCED_TO_GRADEBOOK',
          resourceType: 'GradeSheet',
          resourceId: gs.id,
          reason: `Synced scores from quiz ${quiz.id} (${quiz.title})`,
          requestId: caller.requestId,
          beforeSummary: 'state=Draft',
          afterSummary: `state=Draft, updatedStudents=${updatedStudents}`,
        });
        return { gradeSheet: gs, updatedStudents };
      });

      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Faculty grades submission with rubric
  router.post('/submissions/:id/grade', async (req, res, next) => {
    try {
      const submissionId = getParam(req.params.id);
      const schema = z.object({
        rubricScores: z.record(z.string(), z.number().nonnegative()),
        feedback: z.string().min(2).max(2000),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Rubric scores and feedback are required.');

      const submission = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'assignment:grade');
        const sub = state.submissions.find((s) => s.id === submissionId);
        if (!sub) throw new ApiAuthError(404, 'NOT_FOUND', 'Submission not found.');
        const off = state.courseOfferings.find((o) => o.id === sub.offeringId);
        if (!off) throw new ApiAuthError(404, 'NOT_FOUND', 'Offering not found.');
        assertFacultyAssignedToOffering(caller, off.instructorIds);

        const asn = state.assignments.find((a) => a.id === sub.assignmentId);
        const rubric = state.rubrics.find((r) => r.id === asn?.rubricId);
        let total = 0;
        if (rubric) {
          for (const crit of rubric.criteria) {
            const val = Number(parsed.data.rubricScores[crit.id] ?? 0);
            if (val > crit.maxPoints) {
              throw new ApiAuthError(400, 'SCORE_EXCEEDS_MAX', `Score for ${crit.title} exceeds max ${crit.maxPoints}.`);
            }
            total += val;
          }
        } else {
          total = Object.values(parsed.data.rubricScores).reduce((a, b) => a + b, 0);
        }

        const priorStatus = sub.status;
        sub.rubricScores = parsed.data.rubricScores;
        sub.score = Math.round(total * 100) / 100;
        sub.feedback = parsed.data.feedback.trim();
        sub.status = 'Feedback released';
        sub.gradedBy = caller.user.id;
        sub.gradedAt = new Date().toISOString();

        pushNotification(
          state,
          sub.studentId,
          'Assignment Feedback Released',
          `${asn?.title || 'Assignment'} graded: ${sub.score}/${asn?.maxMarks ?? 100}.`
        );
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'SUBMISSION_GRADED',
          resourceType: 'Submission',
          resourceId: sub.id,
          reason: 'Rubric evaluation completed',
          requestId: caller.requestId,
          beforeSummary: `status=${priorStatus}`,
          afterSummary: `status=${sub.status}, score=${sub.score}`,
        });
        return sub;
      });

      res.json({ submission });
    } catch (err) {
      next(err);
    }
  });

  // Attendance Session Creation & Submission (locks original records)
  router.post('/attendance/sessions', async (req, res, next) => {
    try {
      const schema = z.object({
        offeringId: z.string().min(1),
        topic: z.string().min(2).max(160),
        sessionAt: z.string().min(8),
        idempotencyKey: z.string().min(8).max(120).optional(),
        entries: z.array(
          z.object({
            studentId: z.string().min(1),
            status: z.enum(['Present', 'Absent', 'Late', 'Excused']),
          })
        ).min(1),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid attendance session payload.');

      const headerIdem = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'].trim() : '';
      const idempotencyKey = parsed.data.idempotencyKey?.trim() || headerIdem || undefined;

      const created = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'attendance:record');
        const off = state.courseOfferings.find((o) => o.id === parsed.data.offeringId);
        if (!off) throw new ApiAuthError(404, 'NOT_FOUND', 'Offering not found.');
        assertFacultyAssignedToOffering(caller, off.instructorIds);

        if (idempotencyKey) {
          const existingSession = state.attendanceSessions.find(
            (s) => s.offeringId === off.id && s.markedBy === caller.user.id && s.idempotencyKey === idempotencyKey
          );
          if (existingSession) {
            const existingRecords = state.attendanceRecords.filter((r) => r.sessionId === existingSession.id);
            return { session: existingSession, records: existingRecords, deduplicated: true };
          }
        }

        const nowIso = new Date().toISOString();
        const sessionId = createId('ATT-SES');
        const session = {
          id: sessionId,
          offeringId: off.id,
          sessionAt: parsed.data.sessionAt,
          topic: parsed.data.topic.trim(),
          state: 'Submitted' as const,
          markedBy: caller.user.id,
          submittedAt: nowIso,
          idempotencyKey,
        };
        state.attendanceSessions.unshift(session);

        const records = parsed.data.entries.map((entry) => {
          const rec = {
            id: createId('ATT-REC'),
            sessionId,
            offeringId: off.id,
            studentId: entry.studentId,
            status: entry.status,
            originalStatus: entry.status,
            markedBy: caller.user.id,
            updatedAt: nowIso,
          };
          state.attendanceRecords.push(rec);
          return rec;
        });

        emitDomainEvent(state, 'AttendanceSubmitted', sessionId, ['StudentAttendanceView', 'HodSummary']);
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'ATTENDANCE_SESSION_SUBMITTED',
          resourceType: 'AttendanceSession',
          resourceId: sessionId,
          reason: `Recorded ${records.length} student attendance entries`,
          requestId: caller.requestId,
          beforeSummary: 'none',
          afterSummary: `state=Submitted, count=${records.length}`,
        });
        return { session, records, deduplicated: false };
      });

      res.status(created.deduplicated ? 200 : 201).json(created);
    } catch (err) {
      next(err);
    }
  });

  // Attendance Correction Request (separate workflow preserving originalStatus)
  router.post('/attendance/:recordId/correction-requests', async (req, res, next) => {
    try {
      const recordId = getParam(req.params.recordId);
      const schema = z.object({
        requestedStatus: z.enum(['Present', 'Absent', 'Late', 'Excused']),
        reason: z.string().min(8).max(500),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Correction requires requestedStatus and detailed reason (min 8 chars).');
      }

      const correction = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'attendance:request_correction');
        const rec = state.attendanceRecords.find((r) => r.id === recordId);
        if (!rec) throw new ApiAuthError(404, 'NOT_FOUND', 'Attendance record not found.');
        const off = state.courseOfferings.find((o) => o.id === rec.offeringId);
        if (!off) throw new ApiAuthError(404, 'NOT_FOUND', 'Offering not found.');
        assertFacultyAssignedToOffering(caller, off.instructorIds);

        const reqItem = {
          id: createId('ACR'),
          sessionId: rec.sessionId,
          recordId: rec.id,
          offeringId: rec.offeringId,
          studentId: rec.studentId,
          priorStatus: rec.status,
          requestedStatus: parsed.data.requestedStatus,
          reason: parsed.data.reason.trim(),
          requestedBy: caller.user.id,
          status: 'Pending' as const,
          createdAt: new Date().toISOString(),
        };
        state.attendanceCorrectionRequests.unshift(reqItem);
        const dept = state.departments.find((d) => d.id === off.departmentId);
        if (dept?.hodUserId) {
          pushNotification(state, dept.hodUserId, 'Attendance Correction Request', `Pending approval for ${off.id}: ${rec.status} -> ${reqItem.requestedStatus}`);
        }
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'ATTENDANCE_CORRECTION_REQUESTED',
          resourceType: 'AttendanceCorrectionRequest',
          resourceId: reqItem.id,
          reason: reqItem.reason,
          requestId: caller.requestId,
          beforeSummary: `recordStatus=${rec.status}`,
          afterSummary: `pendingRequest=${reqItem.requestedStatus}`,
        });
        return reqItem;
      });

      res.status(201).json({ correctionRequest: correction });
    } catch (err) {
      next(err);
    }
  });

  // HOD/Dean approves/rejects Attendance Correction (enforces separation of duties!)
  router.post('/attendance/correction-requests/:id/review', async (req, res, next) => {
    try {
      const reqId = getParam(req.params.id);
      const schema = z.object({
        decision: z.enum(['Approved', 'Rejected']),
        reviewNote: z.string().min(3).max(400),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Decision and reviewNote required.');

      const result = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'attendance:approve_correction');
        const cr = state.attendanceCorrectionRequests.find((c) => c.id === reqId);
        if (!cr) throw new ApiAuthError(404, 'NOT_FOUND', 'Correction request not found.');
        if (cr.status !== 'Pending') {
          throw new ApiAuthError(409, 'ALREADY_REVIEWED', 'Correction request has already been processed.');
        }
        if (cr.requestedBy === caller.user.id) {
          throw new ApiAuthError(403, 'SEPARATION_OF_DUTIES', 'Requester cannot approve their own attendance correction.');
        }

        const off = state.courseOfferings.find((o) => o.id === cr.offeringId);
        const dept = state.departments.find((d) => d.id === off?.departmentId);
        if (!off || !canAccessDepartment(caller.assignment, off.departmentId, dept?.facultyId)) {
          throw new ApiAuthError(403, 'FORBIDDEN_OUT_OF_SCOPE', 'Correction request is outside your unit scope.');
        }

        cr.status = parsed.data.decision;
        cr.reviewedBy = caller.user.id;
        cr.reviewNote = parsed.data.reviewNote.trim();
        cr.reviewedAt = new Date().toISOString();

        const rec = state.attendanceRecords.find((r) => r.id === cr.recordId);
        if (rec && parsed.data.decision === 'Approved') {
          // Preserve rec.originalStatus untouched!
          rec.status = cr.requestedStatus;
          rec.updatedAt = cr.reviewedAt;
        }

        pushNotification(state, cr.studentId, `Attendance Correction ${cr.status}`, `Your attendance for ${cr.offeringId} correction was ${cr.status.toLowerCase()}.`);
        pushNotification(state, cr.requestedBy, `Attendance Correction ${cr.status}`, `Request ${cr.id} reviewed by ${caller.user.displayName}.`);
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: `ATTENDANCE_CORRECTION_${cr.status.toUpperCase()}`,
          resourceType: 'AttendanceRecord',
          resourceId: cr.recordId,
          reason: cr.reviewNote,
          requestId: caller.requestId,
          beforeSummary: `status=${cr.priorStatus}, originalStatus=${rec?.originalStatus}`,
          afterSummary: `status=${rec?.status}, originalStatusPreserved=${rec?.originalStatus}`,
        });
        return { correctionRequest: cr, attendanceRecord: rec };
      });

      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Gradebook Update (Faculty only, only when Draft) & Submit for Approval
  router.put('/grade-sheets/:id/entries', async (req, res, next) => {
    try {
      const sheetId = getParam(req.params.id);
      const schema = z.object({
        entries: z.array(
          z.object({
            studentId: z.string().min(1),
            assignmentsScore: z.number().min(0).max(30),
            quizzesScore: z.number().min(0).max(10),
            midtermScore: z.number().min(0).max(20),
            finalExamScore: z.number().min(0).max(40),
            remarks: z.string().optional(),
          })
        ).min(1),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid gradebook component scores.');

      const sheet = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'grades:edit_draft');
        const gs = state.gradeSheets.find((g) => g.id === sheetId);
        if (!gs) throw new ApiAuthError(404, 'NOT_FOUND', 'Grade sheet not found.');
        const off = state.courseOfferings.find((o) => o.id === gs.offeringId);
        if (!off) throw new ApiAuthError(404, 'NOT_FOUND', 'Offering not found.');
        assertFacultyAssignedToOffering(caller, off.instructorIds);

        if (gs.state !== 'Draft') {
          throw new ApiAuthError(409, 'GRADE_SHEET_LOCKED', `Cannot edit marks while grade sheet is in "${gs.state}" state.`);
        }

        gs.entries = parsed.data.entries.map((e) => computeGradeEntry(e));
        gs.updatedAt = new Date().toISOString();
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'GRADE_DRAFT_SAVED',
          resourceType: 'GradeSheet',
          resourceId: gs.id,
          reason: 'Updated component marks in Draft state',
          requestId: caller.requestId,
          beforeSummary: 'state=Draft',
          afterSummary: `state=Draft, entries=${gs.entries.length}`,
        });
        return gs;
      });
      res.json({ gradeSheet: sheet });
    } catch (err) {
      next(err);
    }
  });

  router.post('/grade-sheets/:id/submit', async (req, res, next) => {
    try {
      const sheetId = getParam(req.params.id);
      const schema = z.object({ note: z.string().max(400).optional() });
      const parsed = schema.safeParse(req.body || {});
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid submit note.');

      const sheet = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'grades:submit');
        const gs = state.gradeSheets.find((g) => g.id === sheetId);
        if (!gs) throw new ApiAuthError(404, 'NOT_FOUND', 'Grade sheet not found.');
        const off = state.courseOfferings.find((o) => o.id === gs.offeringId);
        if (!off) throw new ApiAuthError(404, 'NOT_FOUND', 'Offering not found.');
        assertFacultyAssignedToOffering(caller, off.instructorIds);

        if (gs.state !== 'Draft') {
          throw new ApiAuthError(409, 'INVALID_TRANSITION', `Only Draft grade sheets can be submitted (current: ${gs.state}).`);
        }
        const nowIso = new Date().toISOString();
        gs.state = 'Submitted';
        gs.submittedBy = caller.user.id;
        gs.submittedAt = nowIso;
        gs.updatedAt = nowIso;
        gs.reviewerChain.push({
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'Submitted',
          note: parsed.data.note || 'Submitted for department review.',
          timestamp: nowIso,
        });

        const dept = state.departments.find((d) => d.id === gs.departmentId);
        if (dept?.hodUserId) {
          pushNotification(state, dept.hodUserId, 'Grade Sheet Submitted', `${off.id} grade sheet awaits HOD review.`);
        }
        emitDomainEvent(state, 'GradeSubmittedForApproval', gs.id, ['DepartmentReviewQueue', 'AuditLog']);
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'GRADE_SHEET_SUBMITTED',
          resourceType: 'GradeSheet',
          resourceId: gs.id,
          reason: parsed.data.note || 'Submitted to department',
          requestId: caller.requestId,
          beforeSummary: 'state=Draft',
          afterSummary: 'state=Submitted',
        });
        return gs;
      });
      res.json({ gradeSheet: sheet });
    } catch (err) {
      next(err);
    }
  });

  // HOD / DEAN OVERSIGHT WORKSPACE
  router.get('/academic-leadership/overview', async (req, res, next) => {
    try {
      const state = await repo.readState();
      const caller = resolveCaller(req, state, res.locals.requestId);
      requireAnyRole(caller, ['HOD', 'DEAN']);

      const scopedDepts = state.departments.filter((d) =>
        canAccessDepartment(caller.assignment, d.id, d.facultyId)
      );
      const deptIds = new Set(scopedDepts.map((d) => d.id));

      const offerings = state.courseOfferings
        .filter((o) => deptIds.has(o.departmentId))
        .map((o) => {
          const course = state.courses.find((c) => c.id === o.courseId);
          const instructors = state.users.filter((u) => o.instructorIds.includes(u.id)).map((u) => u.displayName);
          const enrolledCount = state.enrollments.filter((e) => e.offeringId === o.id && e.status === 'Enrolled').length;
          const attRecords = state.attendanceRecords.filter((r) => r.offeringId === o.id);
          const gs = state.gradeSheets.find((g) => g.offeringId === o.id);
          return {
            offering: o,
            course,
            instructors,
            enrolledCount,
            attendancePct: calculateAttendancePercentage(attRecords),
            gradeSheet: gs || null,
          };
        });

      const offeringIds = new Set(offerings.map((o) => o.offering.id));
      const correctionRequests = state.attendanceCorrectionRequests
        .filter((cr) => offeringIds.has(cr.offeringId))
        .map((cr) => {
          const stu = state.users.find((u) => u.id === cr.studentId);
          const reqUser = state.users.find((u) => u.id === cr.requestedBy);
          return { ...cr, studentName: stu?.displayName, requesterName: reqUser?.displayName };
        });

      const pendingGradeSheets = state.gradeSheets
        .filter((gs) => deptIds.has(gs.departmentId))
        .map((gs) => {
          const off = state.courseOfferings.find((o) => o.id === gs.offeringId);
          const course = state.courses.find((c) => c.id === off?.courseId);
          return { gradeSheet: gs, courseCode: course?.courseCode, courseTitle: course?.title };
        });

      const facultyWorkload = state.staffProfiles
        .filter((st) => deptIds.has(st.departmentId))
        .map((st) => {
          const u = state.users.find((usr) => usr.id === st.userId);
          const assigned = offerings.filter((o) => o.offering.instructorIds.includes(st.userId));
          const creditLoad = assigned.reduce((acc, item) => acc + (item.course?.creditHours || 0), 0);
          return {
            staff: st,
            displayName: u?.displayName || st.userId,
            coursesCount: assigned.length,
            creditHours: creditLoad,
          };
        });

      const cloMappings = state.cloPloMappings.filter((m) => {
        const course = state.courses.find((c) => c.id === m.courseId);
        return course && deptIds.has(course.departmentId);
      });

      res.json({
        scopedDepartments: scopedDepts,
        offerings,
        correctionRequests,
        pendingGradeSheets,
        facultyWorkload,
        cloMappings,
      });
    } catch (err) {
      next(err);
    }
  });

  // HOD approves/returns submitted grade sheet
  router.post('/grade-sheets/:id/dept-verify', async (req, res, next) => {
    try {
      const sheetId = getParam(req.params.id);
      const schema = z.object({
        decision: z.enum(['Verify', 'Return']),
        note: z.string().min(3).max(400),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Decision and note are required.');

      const sheet = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'grades:dept_verify');
        const gs = state.gradeSheets.find((g) => g.id === sheetId);
        if (!gs) throw new ApiAuthError(404, 'NOT_FOUND', 'Grade sheet not found.');
        const dept = state.departments.find((d) => d.id === gs.departmentId);
        if (!canAccessDepartment(caller.assignment, gs.departmentId, dept?.facultyId)) {
          throw new ApiAuthError(403, 'FORBIDDEN_OUT_OF_SCOPE', 'Grade sheet is outside your department scope.');
        }
        if (gs.submittedBy === caller.user.id) {
          throw new ApiAuthError(403, 'SEPARATION_OF_DUTIES', 'Submitter cannot review their own grade sheet.');
        }
        if (gs.state !== 'Submitted') {
          throw new ApiAuthError(409, 'INVALID_TRANSITION', `Grade sheet must be Submitted (current: ${gs.state}).`);
        }

        const nowIso = new Date().toISOString();
        const prior = gs.state;
        gs.state = parsed.data.decision === 'Verify' ? 'Department reviewed' : 'Draft';
        gs.updatedAt = nowIso;
        gs.reviewerChain.push({
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: parsed.data.decision === 'Verify' ? 'Department reviewed' : 'Returned',
          note: parsed.data.note.trim(),
          timestamp: nowIso,
        });

        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: parsed.data.decision === 'Verify' ? 'GRADE_DEPT_VERIFIED' : 'GRADE_RETURNED_TO_FACULTY',
          resourceType: 'GradeSheet',
          resourceId: gs.id,
          reason: parsed.data.note.trim(),
          requestId: caller.requestId,
          beforeSummary: `state=${prior}`,
          afterSummary: `state=${gs.state}`,
        });
        return gs;
      });
      res.json({ gradeSheet: sheet });
    } catch (err) {
      next(err);
    }
  });

  // CONTROLLER OF EXAMINATIONS WORKSPACE
  router.get('/examinations/overview', async (req, res, next) => {
    try {
      const state = await repo.readState();
      const caller = resolveCaller(req, state, res.locals.requestId);
      requireAnyRole(caller, ['CONTROLLER']);

      const gradeSheets = state.gradeSheets.map((gs) => {
        const off = state.courseOfferings.find((o) => o.id === gs.offeringId);
        const course = state.courses.find((c) => c.id === off?.courseId);
        const dept = state.departments.find((d) => d.id === gs.departmentId);
        return { gradeSheet: gs, course, departmentName: dept?.name || gs.departmentId };
      });

      const eligibilityList = state.enrollments
        .filter((e) => e.status === 'Enrolled')
        .map((e) => {
          const stu = state.users.find((u) => u.id === e.studentId);
          const sp = state.studentProfiles.find((p) => p.userId === e.studentId);
          const off = state.courseOfferings.find((o) => o.id === e.offeringId);
          const course = state.courses.find((c) => c.id === off?.courseId);
          const att = state.attendanceRecords.filter((r) => r.offeringId === e.offeringId && r.studentId === e.studentId);
          const attPct = calculateAttendancePercentage(att);
          const fa = state.feeAccounts.find((f) => f.studentId === e.studentId);
          const feeCleared = fa?.clearanceStatus === 'Cleared';
          return {
            enrollmentId: e.id,
            studentId: e.studentId,
            studentNumber: sp?.studentNumber || e.studentId,
            studentName: stu?.displayName || e.studentId,
            courseCode: course?.courseCode || e.offeringId,
            attendancePct: attPct,
            feeCleared,
            eligible: attPct >= 75 && feeCleared,
          };
        });

      res.json({
        exams: state.exams,
        gradeSheets,
        eligibilityList,
        publishedResultsCount: state.results.filter((r) => r.publicationState === 'Published').length,
        amendmentCases: state.resultAmendmentCases,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/exams', async (req, res, next) => {
    try {
      const schema = z.object({
        offeringId: z.string().min(1),
        examType: z.enum(['Midterm', 'Final']),
        examDate: z.string().min(8),
        startTime: z.string().min(3),
        room: z.string().min(2).max(100),
        invigilator: z.string().min(2).max(100),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid exam schedule fields.');

      const exam = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'exam:manage_schedule');
        const off = state.courseOfferings.find((o) => o.id === parsed.data.offeringId);
        if (!off) throw new ApiAuthError(404, 'NOT_FOUND', 'Offering not found.');
        const course = state.courses.find((c) => c.id === off.courseId);

        const item = {
          id: createId('EXM'),
          termId: off.termId,
          offeringId: off.id,
          courseCode: course?.courseCode || off.id,
          courseTitle: course?.title || off.id,
          examType: parsed.data.examType,
          examDate: parsed.data.examDate,
          startTime: parsed.data.startTime,
          room: parsed.data.room,
          invigilator: parsed.data.invigilator,
          minAttendancePct: 75,
          requireFeeClearance: true,
        };
        state.exams.push(item);
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'EXAM_SCHEDULED',
          resourceType: 'Exam',
          resourceId: item.id,
          reason: `Scheduled ${item.examType} for ${item.courseCode}`,
          requestId: caller.requestId,
          beforeSummary: 'none',
          afterSummary: `${item.examDate} ${item.startTime} (${item.room})`,
        });
        return item;
      });
      res.status(201).json({ exam });
    } catch (err) {
      next(err);
    }
  });

  // Controller validates/moderates GradeSheet ('Department reviewed' -> 'Exam validated' -> 'Approved')
  router.post('/results/:sheetId/validate', async (req, res, next) => {
    try {
      const sheetId = getParam(req.params.sheetId);
      const schema = z.object({ note: z.string().min(3).max(400) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Validation note required.');

      const sheet = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'grades:exam_validate');
        const gs = state.gradeSheets.find((g) => g.id === sheetId);
        if (!gs) throw new ApiAuthError(404, 'NOT_FOUND', 'Grade sheet not found.');
        if (gs.state !== 'Department reviewed' && gs.state !== 'Exam validated') {
          throw new ApiAuthError(409, 'INVALID_TRANSITION', `Grade sheet must be Department reviewed first (current: ${gs.state}).`);
        }

        const prior = gs.state;
        const nowIso = new Date().toISOString();
        gs.state = gs.state === 'Department reviewed' ? 'Exam validated' : 'Approved';
        gs.updatedAt = nowIso;
        gs.reviewerChain.push({
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: gs.state === 'Exam validated' ? 'Exam validated' : 'Approved',
          note: parsed.data.note.trim(),
          timestamp: nowIso,
        });

        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: gs.state === 'Exam validated' ? 'EXAM_MARKS_VALIDATED' : 'EXAM_MARKS_APPROVED',
          resourceType: 'GradeSheet',
          resourceId: gs.id,
          reason: parsed.data.note.trim(),
          requestId: caller.requestId,
          beforeSummary: `state=${prior}`,
          afterSummary: `state=${gs.state}`,
        });
        return gs;
      });
      res.json({ gradeSheet: sheet });
    } catch (err) {
      next(err);
    }
  });

  // ONLY Controller can publish official results!
  router.post('/results/:sheetId/publish', async (req, res, next) => {
    try {
      const sheetId = getParam(req.params.sheetId);
      const schema = z.object({ note: z.string().min(3).max(400) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Publication authorization note required.');

      const result = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'results:publish');
        const gs = state.gradeSheets.find((g) => g.id === sheetId);
        if (!gs) throw new ApiAuthError(404, 'NOT_FOUND', 'Grade sheet not found.');
        if (gs.state === 'Published') {
          throw new ApiAuthError(409, 'IMMUTABLE_RESULT', 'Published results are immutable; create a formal amendment case.');
        }
        if (gs.state !== 'Exam validated' && gs.state !== 'Approved' && gs.state !== 'Department reviewed') {
          throw new ApiAuthError(409, 'INVALID_TRANSITION', `Cannot publish grade sheet in state "${gs.state}".`);
        }

        const off = state.courseOfferings.find((o) => o.id === gs.offeringId);
        const course = state.courses.find((c) => c.id === off?.courseId);
        const nowIso = new Date().toISOString();
        const prior = gs.state;
        gs.state = 'Published';
        gs.updatedAt = nowIso;
        gs.reviewerChain.push({
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'Published',
          note: parsed.data.note.trim(),
          timestamp: nowIso,
        });

        const publishedRecords = [];
        for (const entry of gs.entries) {
          let existing = state.results.find(
            (r) => r.offeringId === gs.offeringId && r.studentId === entry.studentId
          );
          if (!existing) {
            existing = {
              id: createId('RES'),
              termId: gs.termId,
              offeringId: gs.offeringId,
              studentId: entry.studentId,
              totalMarks: entry.totalScore,
              letterGrade: entry.letterGrade,
              gradePoints: entry.gradePoints,
              creditHours: course?.creditHours ?? 3,
              publicationState: 'Published',
              publishedBy: caller.user.id,
              publishedAt: nowIso,
            };
            state.results.push(existing);
          } else {
            existing.totalMarks = entry.totalScore;
            existing.letterGrade = entry.letterGrade;
            existing.gradePoints = entry.gradePoints;
            existing.publicationState = 'Published';
            existing.publishedBy = caller.user.id;
            existing.publishedAt = nowIso;
          }
          publishedRecords.push(existing);
          pushNotification(
            state,
            entry.studentId,
            `Result Published: ${course?.courseCode || gs.offeringId}`,
            `Official grade ${entry.letterGrade} (${entry.totalScore}/100) published by Controller of Examinations.`
          );
        }

        emitDomainEvent(state, 'ResultPublished', gs.id, ['StudentNotification', 'TranscriptView', 'AuditLog']);
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'RESULT_PUBLISHED',
          resourceType: 'GradeSheet',
          resourceId: gs.id,
          reason: parsed.data.note.trim(),
          requestId: caller.requestId,
          beforeSummary: `state=${prior}`,
          afterSummary: `state=Published, records=${publishedRecords.length}`,
        });
        return { gradeSheet: gs, publishedRecords };
      });

      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // FINANCE & REGISTRAR WORKSPACE
  router.get('/finance/overview', async (req, res, next) => {
    try {
      const state = await repo.readState();
      const caller = resolveCaller(req, state, res.locals.requestId);
      requireAnyRole(caller, ['FINANCE', 'REGISTRAR']);

      const challans = state.challans.map((c) => {
        const stu = state.users.find((u) => u.id === c.studentId);
        const sp = state.studentProfiles.find((p) => p.userId === c.studentId);
        return { ...c, studentName: stu?.displayName || c.studentId, studentNumber: sp?.studentNumber || c.studentId };
      });

      const feeAccounts = state.feeAccounts.map((fa) => {
        const stu = state.users.find((u) => u.id === fa.studentId);
        const sp = state.studentProfiles.find((p) => p.userId === fa.studentId);
        return { ...fa, studentName: stu?.displayName || fa.studentId, studentNumber: sp?.studentNumber || fa.studentId };
      });

      res.json({
        simulatedBanner: 'SIMULATED PAYMENT WORKFLOW — NO LIVE MONEY MOVEMENT OR BANK SETTLEMENT',
        feeHeads: state.feeHeads,
        feeAccounts,
        challans,
        reconciliationRecords: state.reconciliationRecords,
        terms: state.academicTerms,
        studentProfiles: state.studentProfiles.map((sp) => {
          const dept = state.departments.find((d) => d.id === sp.departmentId);
          const prog = state.programs.find((p) => p.id === sp.programId);
          const feeAcc = state.feeAccounts.find((fa) => fa.studentId === sp.userId);
          const enrolledCount = state.enrollments.filter(
            (e) => e.studentId === sp.userId && e.status === 'Enrolled'
          ).length;
          return {
            ...sp,
            displayName: state.users.find((u) => u.id === sp.userId)?.displayName || sp.userId,
            departmentName: dept?.name || sp.departmentId,
            programCode: prog?.code || sp.programId,
            programTitle: prog?.title || sp.programId,
            enrolledCoursesCount: enrolledCount,
            clearanceStatus: feeAcc?.clearanceStatus || 'Pending',
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  // Server-calculated Challan Generation (Student requests own; Finance can generate for student)
  router.post('/challans', async (req, res, next) => {
    try {
      const schema = z.object({
        targetStudentUserId: z.string().optional(),
        includeOptionalShuttle: z.boolean().optional(),
        confirmDuplicate: z.boolean().optional(),
        idempotencyKey: z.string().min(8).max(120).optional(),
      });
      const parsed = schema.safeParse(req.body || {});
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid challan request.');

      const headerIdem = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'].trim() : '';
      const idempotencyKey = parsed.data.idempotencyKey?.trim() || headerIdem || undefined;

      const result = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        if (caller.assignment.role === 'STUDENT') {
          requirePermission(caller, 'finance:request_challan');
        } else {
          requirePermission(caller, 'finance:manage_fees');
        }

        // Never trust studentId or amount from client for Student role!
        const studentUserId =
          caller.assignment.role === 'STUDENT'
            ? caller.user.id
            : parsed.data.targetStudentUserId || 'USR-STU-002';

        const studentProfile = state.studentProfiles.find((sp) => sp.userId === studentUserId);
        if (!studentProfile) throw new ApiAuthError(404, 'STUDENT_NOT_FOUND', 'Target student profile not found.');

        const activeTerm = state.academicTerms.find((t) => t.status === 'Active') || state.academicTerms[0];

        if (idempotencyKey) {
          const existingByIdem = state.challans.find(
            (c) => c.studentId === studentUserId && c.termId === activeTerm.id && c.idempotencyKey === idempotencyKey
          );
          if (existingByIdem) {
            return { challan: existingByIdem, deduplicated: true };
          }
        }

        const openStates = new Set(['Draft', 'Issued', 'Awaiting payment', 'Payment reported', 'Exception']);
        const existingOpen = state.challans.find(
          (c) => c.studentId === studentUserId && c.termId === activeTerm.id && openStates.has(c.paymentState)
        );
        if (existingOpen && !parsed.data.confirmDuplicate) {
          throw new ApiAuthError(
            409,
            'DUPLICATE_OPEN_CHALLAN',
            `An open challan (${existingOpen.referenceNumber} · ${existingOpen.paymentState}) already exists for ${studentProfile.studentNumber} in ${activeTerm.code}. Confirm duplicate override only if a supplementary voucher is required.`,
            {
              existingChallan: {
                id: existingOpen.id,
                referenceNumber: existingOpen.referenceNumber,
                paymentState: existingOpen.paymentState,
                netPayablePaisa: existingOpen.netPayablePaisa,
                dueDate: existingOpen.dueDate,
              },
            }
          );
        }

        const feeAccount = state.feeAccounts.find((fa) => fa.studentId === studentUserId && fa.termId === activeTerm.id);

        // Server calculates fee lines strictly from configured feeHeads in integer paisa
        const selectedHeads = state.feeHeads.filter(
          (fh) => fh.active && (fh.mandatory || (parsed.data.includeOptionalShuttle && fh.code === 'TRN-SHU'))
        );
        const feeLines = selectedHeads.map((fh) => ({
          headCode: fh.code,
          title: fh.title,
          amountPaisa: fh.amountPaisa,
        }));
        const grossPaisa = feeLines.reduce((sum, l) => sum + l.amountPaisa, 0);
        const discountPaisa = feeAccount?.scholarshipDiscountPaisa ?? 0;
        const netPayablePaisa = Math.max(0, grossPaisa - discountPaisa);
        const nowIso = new Date().toISOString();

        const item = {
          id: createId('CHL'),
          referenceNumber: `KIU-DEMO-CH-${crypto.randomInt(100000, 999999)}`,
          studentId: studentUserId,
          termId: activeTerm.id,
          feeLines,
          discountPaisa,
          netPayablePaisa,
          dueDate: '2027-01-10',
          paymentState: 'Issued' as const,
          simulatedChannel: 'Demo Challan Generator (Simulated — Not Live Bank)',
          issuedBy: caller.user.id,
          idempotencyKey,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        state.challans.unshift(item);

        pushNotification(
          state,
          studentUserId,
          'Demo Fee Challan Issued',
          `Challan ${item.referenceNumber} generated (simulated demo workflow).`
        );
        emitDomainEvent(state, 'FeeChallanIssued', item.id, ['StudentPortal', 'FinanceLedger']);
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: parsed.data.confirmDuplicate ? 'CHALLAN_ISSUED_DUPLICATE_OVERRIDE' : 'CHALLAN_ISSUED_DEMO',
          resourceType: 'Challan',
          resourceId: item.id,
          reason: parsed.data.confirmDuplicate
            ? 'Server-calculated supplementary demo fee challan issued with explicit duplicate confirmation'
            : 'Server-calculated demo fee challan issued',
          requestId: caller.requestId,
          beforeSummary: existingOpen ? `existingOpen=${existingOpen.referenceNumber}` : 'none',
          afterSummary: `ref=${item.referenceNumber}, netPaisa=${netPayablePaisa}`,
        });
        return { challan: item, deduplicated: false };
      });

      res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (err) {
      next(err);
    }
  });

  // Student marks simulated payment reported with structured metadata (never marks Cleared on client!)
  router.post('/challans/:id/simulate-payment-report', async (req, res, next) => {
    try {
      const challanId = getParam(req.params.id);
      const schema = z.object({
        bankChannel: z.string().trim().min(2).max(80).optional(),
        channel: z.string().trim().min(2).max(80).optional(),
        transactionRef: z.string().trim().min(4).max(80),
        paymentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Payment date must be YYYY-MM-DD.'),
        note: z.string().trim().max(300).optional(),
      });
      const parsed = schema.safeParse(req.body);
      const chosenBank = parsed.success ? (parsed.data.bankChannel || parsed.data.channel || '').trim() : '';
      if (!parsed.success || chosenBank.length < 2) {
        throw new ApiAuthError(
          400,
          'VALIDATION_ERROR',
          'Bank/payment channel, transaction reference ID (min 4 chars), and payment date (YYYY-MM-DD) are required.'
        );
      }

      const challan = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requireAnyRole(caller, ['STUDENT', 'FINANCE']);
        const ch = state.challans.find((c) => c.id === challanId);
        if (!ch) throw new ApiAuthError(404, 'NOT_FOUND', 'Challan not found.');
        assertStudentOwnership(caller, ch.studentId);

        if (ch.paymentState === 'Cleared' || ch.paymentState === 'Reconciled' || ch.paymentState === 'Refunded') {
          throw new ApiAuthError(409, 'ALREADY_CLEARED', 'Challan is already finalized and cannot accept payment reports.');
        }
        if (ch.paymentState === 'Payment reported') {
          throw new ApiAuthError(
            409,
            'ALREADY_REPORTED',
            `A simulated payment (${ch.reportedTransactionRef || ch.simulatedPaymentRef || 'recorded'}) is already pending Finance Officer verification.`
          );
        }

        const prior = ch.paymentState;
        const nowIso = new Date().toISOString();
        const txRef = parsed.data.transactionRef.trim();
        const cleanNote = parsed.data.note?.trim() || undefined;

        ch.paymentState = 'Payment reported';
        ch.reportedBank = chosenBank;
        ch.reportedTransactionRef = txRef;
        ch.reportedPaymentDate = parsed.data.paymentDate;
        ch.reportedNote = cleanNote;
        ch.reportedAt = nowIso;
        ch.simulatedChannel = `${chosenBank} (Simulated Demo)`;
        ch.simulatedPaymentRef = txRef;
        ch.updatedAt = nowIso;

        pushNotification(
          state,
          ch.studentId,
          'Simulated Payment Reported',
          `Payment report ${txRef} submitted for challan ${ch.referenceNumber}. Pending Finance Officer reconciliation.`
        );
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'CHALLAN_SIMULATED_PAYMENT_REPORTED',
          resourceType: 'Challan',
          resourceId: ch.id,
          reason: `User reported simulated demo payment via ${chosenBank} on ${parsed.data.paymentDate}`,
          requestId: caller.requestId,
          beforeSummary: `paymentState=${prior}`,
          afterSummary: `paymentState=Payment reported, bank=${chosenBank}, ref=${txRef}, date=${parsed.data.paymentDate}`,
        });
        return ch;
      });
      res.json({ challan });
    } catch (err) {
      next(err);
    }
  });

  // Finance reconciles or flags exception on a Challan
  router.post('/finance/challans/:id/reconcile', async (req, res, next) => {
    try {
      const challanId = getParam(req.params.id);
      const schema = z.object({
        action: z.enum(['ReconcileClear', 'FlagException']),
        reportedAmountPaisa: z.number().int().nonnegative(),
        note: z.string().min(3).max(400),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Valid reconciliation payload required.');

      const result = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'finance:reconcile');
        const ch = state.challans.find((c) => c.id === challanId);
        if (!ch) throw new ApiAuthError(404, 'NOT_FOUND', 'Challan not found.');
        if (ch.paymentState === 'Cleared' || ch.paymentState === 'Reconciled') {
          throw new ApiAuthError(409, 'ALREADY_CLEARED', `Challan ${ch.referenceNumber} is already cleared and cannot be re-reconciled.`);
        }

        const prior = ch.paymentState;
        const nowIso = new Date().toISOString();
        const isMismatch = parsed.data.reportedAmountPaisa !== ch.netPayablePaisa;
        const isException = parsed.data.action === 'FlagException' || isMismatch;

        const rec = {
          id: createId('REC'),
          challanId: ch.id,
          challanReference: ch.referenceNumber,
          studentId: ch.studentId,
          reportedAmountPaisa: parsed.data.reportedAmountPaisa,
          expectedAmountPaisa: ch.netPayablePaisa,
          status: isException ? ('Exception' as const) : ('Matched' as const),
          exceptionReason: isException
            ? isMismatch
              ? `Amount mismatch: reported ${parsed.data.reportedAmountPaisa} vs expected ${ch.netPayablePaisa} paisa`
              : parsed.data.note.trim()
            : undefined,
          reconciledBy: caller.user.id,
          reconciledAt: nowIso,
        };
        state.reconciliationRecords.unshift(rec);

        if (isException) {
          ch.paymentState = 'Exception';
        } else {
          ch.paymentState = 'Cleared';
          ch.reconciliationRef = rec.id;
          const fa = state.feeAccounts.find((f) => f.studentId === ch.studentId && f.termId === ch.termId);
          if (fa) {
            fa.totalClearedPaisa += ch.netPayablePaisa;
            fa.balancePaisa = Math.max(0, fa.totalAssessedPaisa - fa.scholarshipDiscountPaisa - fa.totalClearedPaisa);
            fa.clearanceStatus = fa.balancePaisa === 0 ? 'Cleared' : 'Pending';
            fa.updatedAt = nowIso;
          }
        }
        ch.updatedAt = nowIso;

        pushNotification(
          state,
          ch.studentId,
          isException ? 'Fee Challan Reconciliation Exception' : 'Fee Challan Cleared (Demo)',
          isException
            ? `Challan ${ch.referenceNumber} flagged for review: ${rec.exceptionReason}`
            : `Challan ${ch.referenceNumber} reconciled in simulated ledger.`
        );
        emitDomainEvent(state, 'PaymentReconciled', ch.id, ['StudentClearance', 'FinanceDashboard', 'KpiSnapshot']);
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: isException ? 'CHALLAN_RECONCILIATION_EXCEPTION' : 'CHALLAN_RECONCILED_CLEARED',
          resourceType: 'Challan',
          resourceId: ch.id,
          reason: parsed.data.note.trim(),
          requestId: caller.requestId,
          beforeSummary: `paymentState=${prior}`,
          afterSummary: `paymentState=${ch.paymentState}, rec=${rec.id}`,
        });
        return { challan: ch, reconciliationRecord: rec };
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // QEC WORKSPACE
  router.get('/qec/overview', async (req, res, next) => {
    try {
      const state = await repo.readState();
      const caller = resolveCaller(req, state, res.locals.requestId);
      requirePermission(caller, 'qec:manage');

      // QEC receives aggregate survey scores and outcome evidence — no unnecessary student PII
      res.json({
        surveys: state.qecSurveys,
        cloPloMappings: state.cloPloMappings,
        programReviews: state.programReviews,
        programs: state.programs,
        courses: state.courses,
        offerings: state.courseOfferings,
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/qec/surveys', async (req, res, next) => {
    try {
      const schema = z.object({
        offeringId: z.string().min(1),
        title: z.string().min(4).max(180),
        summaryComment: z.string().min(4).max(500),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid QEC survey payload.');

      const survey = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'qec:manage');
        const off = state.courseOfferings.find((o) => o.id === parsed.data.offeringId);
        if (!off) throw new ApiAuthError(404, 'NOT_FOUND', 'Offering not found.');

        const item = {
          id: createId('QEC-SUR'),
          termId: off.termId,
          offeringId: off.id,
          title: parsed.data.title.trim(),
          status: 'Active' as const,
          responseCount: 0,
          avgRatingOutOf5: 0,
          summaryComment: parsed.data.summaryComment.trim(),
          createdBy: caller.user.id,
        };
        state.qecSurveys.unshift(item);
        return item;
      });
      res.status(201).json({ survey });
    } catch (err) {
      next(err);
    }
  });

  router.post('/qec/clo-mappings', async (req, res, next) => {
    try {
      const schema = z.object({
        programId: z.string().min(1),
        courseId: z.string().min(1),
        cloCode: z.string().min(2),
        ploCode: z.string().min(2),
        targetAttainmentPct: z.number().min(40).max(100),
        measuredAttainmentPct: z.number().min(0).max(100),
        evidenceTitle: z.string().min(3).max(200),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid CLO/PLO mapping.');

      const mapping = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'qec:manage');
        const item = {
          id: createId('MAP'),
          ...parsed.data,
          evidenceRef: `EVD-${Date.now()}`,
          verifiedByQec: caller.assignment.role === 'QEC',
        };
        state.cloPloMappings.unshift(item);
        return item;
      });
      res.status(201).json({ mapping });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/qec/program-reviews/:id', async (req, res, next) => {
    try {
      const reviewId = getParam(req.params.id);
      const schema = z.object({
        status: z.enum(['Planned', 'In Progress', 'Completed']),
        actionPlan: z.string().min(4).max(500).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid review update.');

      const review = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'qec:manage');
        const item = state.programReviews.find((r) => r.id === reviewId);
        if (!item) throw new ApiAuthError(404, 'NOT_FOUND', 'Program review not found.');
        item.status = parsed.data.status;
        if (parsed.data.actionPlan) item.actionPlan = parsed.data.actionPlan.trim();
        return item;
      });
      res.json({ programReview: review });
    } catch (err) {
      next(err);
    }
  });

  // SUPPORT TICKETS (Student creates/views own; IT Support & SysAdmin manage queue without grade/finance access)
  router.get('/tickets', async (req, res, next) => {
    try {
      const state = await repo.readState();
      const caller = resolveCaller(req, state, res.locals.requestId);

      const canManageAll = caller.assignment.role === 'IT_SUPPORT' || caller.assignment.role === 'SYSTEM_ADMIN';
      const items = canManageAll
        ? state.tickets
        : state.tickets.filter((t) => t.requesterId === caller.user.id);

      const enriched = items.map((t) => {
        const reqUser = state.users.find((u) => u.id === t.requesterId);
        const assignee = t.assigneeId ? state.users.find((u) => u.id === t.assigneeId) : null;
        return {
          ...t,
          comments: canManageAll ? t.comments : t.comments.filter((c) => !c.isInternal),
          requesterName: reqUser?.displayName || t.requesterId,
          assigneeName: assignee?.displayName || null,
        };
      });
      res.json({ tickets: enriched });
    } catch (err) {
      next(err);
    }
  });

  router.post('/tickets', async (req, res, next) => {
    try {
      const schema = z.object({
        category: z.enum(['LMS Access', 'Enrollment', 'Fee Challan', 'Exam / Admit Card', 'Connectivity / Sync', 'Account Recovery']),
        priority: z.enum(['Low', 'Medium', 'High', 'Urgent']),
        subject: z.string().min(4).max(160),
        description: z.string().min(8).max(2000),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid support ticket details.');

      const ticket = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'ticket:create_own');
        const nowIso = new Date().toISOString();
        const slaMap = { Urgent: 4, High: 12, Medium: 24, Low: 48 };
        const queueMap = {
          'LMS Access': 'LMS Technical Support',
          'Connectivity / Sync': 'LMS Technical Support',
          'Account Recovery': 'Identity & Access',
          Enrollment: 'Academic Support',
          'Fee Challan': 'Finance Helpdesk (Metadata)',
          'Exam / Admit Card': 'Exam Helpdesk',
        };
        const item = {
          id: createId('TKT'),
          ticketNumber: `KIU-TKT-2026-${crypto.randomInt(200, 999)}`,
          requesterId: caller.user.id,
          category: parsed.data.category,
          priority: parsed.data.priority,
          queue: queueMap[parsed.data.category],
          subject: parsed.data.subject.trim(),
          description: parsed.data.description.trim(),
          status: 'Open' as const,
          slaTargetHours: slaMap[parsed.data.priority],
          slaBreached: false,
          comments: [],
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        state.tickets.unshift(item);
        pushNotification(state, 'USR-IT-001', `New Ticket ${item.ticketNumber}`, `${item.priority}: ${item.subject}`);
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'SUPPORT_TICKET_CREATED',
          resourceType: 'SupportTicket',
          resourceId: item.id,
          reason: item.category,
          requestId: caller.requestId,
          beforeSummary: 'none',
          afterSummary: `status=Open, priority=${item.priority}`,
        });
        return item;
      });
      res.status(201).json({ ticket });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/tickets/:id/status', async (req, res, next) => {
    try {
      const ticketId = getParam(req.params.id);
      const schema = z.object({
        status: z.enum(['Triaged', 'Assigned', 'In progress', 'Waiting', 'Resolved', 'Closed', 'Reopened']),
        comment: z.string().min(2).max(1000).optional(),
        isInternal: z.boolean().optional(),
        assignToMe: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid ticket status update.');

      const ticket = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        const t = state.tickets.find((item) => item.id === ticketId);
        if (!t) throw new ApiAuthError(404, 'NOT_FOUND', 'Ticket not found.');

        const isStaff = caller.assignment.role === 'IT_SUPPORT' || caller.assignment.role === 'SYSTEM_ADMIN';
        const isRequesterReopenOrClose =
          t.requesterId === caller.user.id && (parsed.data.status === 'Closed' || parsed.data.status === 'Reopened');

        if (!isStaff && !isRequesterReopenOrClose) {
          throw new ApiAuthError(403, 'FORBIDDEN', 'Only assigned IT Support can triage or resolve tickets.');
        }

        const prior = t.status;
        t.status = parsed.data.status;
        if (isStaff && parsed.data.assignToMe) {
          t.assigneeId = caller.user.id;
        }
        if (parsed.data.comment) {
          t.comments.push({
            id: createId('CMT'),
            authorId: caller.user.id,
            authorLabel: caller.user.displayName,
            isInternal: Boolean(isStaff && parsed.data.isInternal),
            body: parsed.data.comment.trim(),
            createdAt: new Date().toISOString(),
          });
        }
        t.updatedAt = new Date().toISOString();

        pushNotification(state, t.requesterId, `Ticket ${t.ticketNumber} Updated`, `Status changed from ${prior} to ${t.status}.`);
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'SUPPORT_TICKET_UPDATED',
          resourceType: 'SupportTicket',
          resourceId: t.id,
          reason: `Status ${prior} -> ${t.status}`,
          requestId: caller.requestId,
          beforeSummary: `status=${prior}`,
          afterSummary: `status=${t.status}`,
        });
        return t;
      });
      res.json({ ticket });
    } catch (err) {
      next(err);
    }
  });

  // ADMIN / IT SUPPORT USER LIFECYCLE & AUDIT LOGS
  router.get('/admin/users', async (req, res, next) => {
    try {
      const state = await repo.readState();
      const caller = resolveCaller(req, state, res.locals.requestId);
      requirePermission(caller, 'user:manage_lifecycle');

      const users = state.users.map((u) => ({
        ...u,
        assignments: state.roleAssignments.filter((ra) => ra.userId === u.id),
      }));
      res.json({ users, campuses: state.campuses, departments: state.departments });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/admin/users/:id/status', async (req, res, next) => {
    try {
      const userId = getParam(req.params.id);
      const schema = z.object({
        status: z.enum(['ACTIVE', 'SUSPENDED']),
        reason: z.string().min(4).max(300),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Valid status and reason required.');

      const updated = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'user:manage_lifecycle');
        if (caller.user.id === userId) {
          throw new ApiAuthError(409, 'SELF_MODIFICATION_BLOCKED', 'Cannot suspend your own active administrative account.');
        }
        const user = state.users.find((u) => u.id === userId);
        if (!user) throw new ApiAuthError(404, 'NOT_FOUND', 'User not found.');
        const prior = user.status;
        user.status = parsed.data.status;

        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'USER_STATUS_CHANGED',
          resourceType: 'User',
          resourceId: user.id,
          reason: parsed.data.reason.trim(),
          requestId: caller.requestId,
          beforeSummary: `status=${prior}`,
          afterSummary: `status=${user.status}`,
        });
        return user;
      });
      res.json({ user: updated });
    } catch (err) {
      next(err);
    }
  });

  router.get('/audit-events', async (req, res, next) => {
    try {
      const state = await repo.readState();
      const caller = resolveCaller(req, state, res.locals.requestId);
      requirePermission(caller, 'audit:read');

      const actionFilter = typeof req.query.action === 'string' ? req.query.action.toLowerCase() : '';
      const filtered = state.auditEvents.filter(
        (ev) => !actionFilter || ev.action.toLowerCase().includes(actionFilter) || ev.resourceType.toLowerCase().includes(actionFilter)
      );
      res.json({ auditEvents: filtered.slice(0, 100), domainEvents: state.domainEvents.slice(0, 40) });
    } catch (err) {
      next(err);
    }
  });

  // VC EXECUTIVE DASHBOARD (STRICTLY READ-ONLY, AGGREGATE-FIRST)
  router.get('/analytics/executive', async (req, res, next) => {
    try {
      const state = await repo.readState();
      const caller = resolveCaller(req, state, res.locals.requestId);
      requirePermission(caller, 'executive:read');

      const termId = typeof req.query.termId === 'string' && req.query.termId ? req.query.termId : undefined;
      const campusId = typeof req.query.campusId === 'string' && req.query.campusId ? req.query.campusId : undefined;
      const facultyId = typeof req.query.facultyId === 'string' && req.query.facultyId ? req.query.facultyId : undefined;
      const departmentId = typeof req.query.departmentId === 'string' && req.query.departmentId ? req.query.departmentId : undefined;

      const summary = buildLiveKpis(state, { termId, campusId, facultyId, departmentId });
      res.json({
        ...summary,
        filters: {
          terms: state.academicTerms,
          campuses: state.campuses,
          faculties: state.faculties,
          departments: state.departments,
        },
        platformHealth: {
          apiStatus: 'Operational (MVP Express Runtime)',
          persistenceBackend: repo.backendMode,
          offlineDraftQueueSupported: true,
          auditEventsRecorded: state.auditEvents.length,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  // VC EXECUTIVE KPI DRILL-DOWN (READ-ONLY, AGGREGATE-ONLY, ZERO PII)
  router.get('/analytics/executive/drilldown', async (req, res, next) => {
    try {
      const state = await repo.readState();
      const caller = resolveCaller(req, state, res.locals.requestId);
      requirePermission(caller, 'executive:read');

      const metricKey = typeof req.query.metricKey === 'string' ? req.query.metricKey.trim() : '';
      if (!metricKey) {
        throw new ApiAuthError(400, 'VALIDATION_ERROR', 'metricKey query parameter is required.');
      }

      const termId = typeof req.query.termId === 'string' && req.query.termId ? req.query.termId : undefined;
      const campusId = typeof req.query.campusId === 'string' && req.query.campusId ? req.query.campusId : undefined;
      const facultyId = typeof req.query.facultyId === 'string' && req.query.facultyId ? req.query.facultyId : undefined;
      const departmentId = typeof req.query.departmentId === 'string' && req.query.departmentId ? req.query.departmentId : undefined;

      const drilldown = buildKpiDrilldown(state, metricKey, { termId, campusId, facultyId, departmentId });
      res.json(drilldown);
    } catch (err) {
      next(err);
    }
  });

  // Executive Summary / Drill-Down Export (audited aggregate export)
  router.post('/analytics/executive/export', async (req, res, next) => {
    try {
      const data = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'executive:read');
        const requestedMetricKey = typeof req.body?.metricKey === 'string' && req.body.metricKey.trim()
          ? req.body.metricKey.trim()
          : undefined;
        const filters = {
          termId: typeof req.body?.termId === 'string' && req.body.termId ? req.body.termId : undefined,
          campusId: typeof req.body?.campusId === 'string' && req.body.campusId ? req.body.campusId : undefined,
          facultyId: typeof req.body?.facultyId === 'string' && req.body.facultyId ? req.body.facultyId : undefined,
          departmentId: typeof req.body?.departmentId === 'string' && req.body.departmentId ? req.body.departmentId : undefined,
        };

        if (requestedMetricKey) {
          const drilldown = buildKpiDrilldown(state, requestedMetricKey, filters);
          recordAuditEvent(state, {
            actorId: caller.user.id,
            actorRole: caller.assignment.role,
            action: 'EXECUTIVE_KPI_DRILLDOWN_EXPORTED',
            resourceType: 'KpiSnapshot',
            resourceId: `${requestedMetricKey}:${drilldown.meta.period}`,
            reason: 'Aggregate KPI drill-down CSV export (zero PII)',
            requestId: caller.requestId,
            beforeSummary: 'read-only KPI drill-down',
            afterSummary: `exported ${drilldown.departments.length} department rows & ${drilldown.historicalTrend.length} trend points`,
          });
          return drilldown;
        }

        const summary = buildLiveKpis(state, filters);
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'EXECUTIVE_SUMMARY_EXPORTED',
          resourceType: 'KpiSnapshot',
          resourceId: summary.meta.period,
          reason: 'Aggregate executive summary export (zero PII)',
          requestId: caller.requestId,
          beforeSummary: 'read-only snapshot',
          afterSummary: `exported ${summary.kpis.length} aggregate KPIs`,
        });
        return summary;
      });
      res.json(data);
    } catch (err) {
      next(err);
    }
  });

  // ROLE-AWARE KIU AI ASSISTANT (Preview -> Confirm & Execute with Strict Server-Side RBAC/ABAC + Audit Trail)
  router.post('/ai/chat', async (req, res, next) => {
    try {
      const schema = z.object({
        message: z.string().min(2).max(1500),
        currentRoute: z.string().max(120).optional(),
        offeringId: z.string().max(60).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Message prompt (min 2 chars) is required.');
      }

      const state = await repo.readState();
      const caller = resolveCaller(req, state, res.locals.requestId);
      requirePermission(caller, 'ai:assist');

      const response = await runRoleAwareAiAssistant(state, caller, parsed.data);
      res.json(response);
    } catch (err) {
      next(err);
    }
  });

  router.post('/ai/execute', async (req, res, next) => {
    try {
      const schema = z.object({
        actionType: z.enum([
          'CREATE_PUBLISH_QUIZ',
          'CREATE_ASSIGNMENT',
          'CREATE_COURSE_MODULE',
          'CREATE_SUPPORT_TICKET',
          'DRAFT_EXAM_SCHEDULE',
          'TRIAGE_SUPPORT_TICKET',
        ]),
        payload: z.record(z.string(), z.unknown()),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid AI execution action payload.');
      }

      const result = await repo.mutate((state) => {
        const caller = resolveCaller(req, state, res.locals.requestId);
        requirePermission(caller, 'ai:assist');

        if (caller.assignment.role === 'VC') {
          throw new ApiAuthError(
            403,
            'FORBIDDEN_READ_ONLY',
            'Vice Chancellor role is strictly read-only. AI write/mutation execution is blocked.'
          );
        }

        const { actionType, payload } = parsed.data;
        const nowIso = new Date().toISOString();

        if (actionType === 'CREATE_PUBLISH_QUIZ') {
          requirePermission(caller, 'quiz:manage');
          const quizInputSchema = z.object({
            offeringId: z.string().min(1),
            title: z.string().min(3).max(160),
            instructions: z.string().max(1500).optional(),
            cloCode: z.string().max(40).optional(),
            ploCode: z.string().max(40).optional(),
            timeLimitMinutes: z.number().int().min(1).max(180).default(15),
            passingMarks: z.number().min(0).max(500).optional(),
            maxAttempts: z.number().int().min(1).max(10).default(2),
            dueAt: z.string().optional(),
            status: z.enum(['Draft', 'Published']).default('Published'),
            isLowStakes: z.boolean().optional().default(true),
            questions: z.array(quizQuestionPayloadSchema).min(1).max(50),
          });
          const p = quizInputSchema.safeParse(payload);
          if (!p.success) {
            throw new ApiAuthError(400, 'VALIDATION_ERROR', 'AI quiz payload failed validation.');
          }
          const off = state.courseOfferings.find((o) => o.id === p.data.offeringId);
          if (!off) throw new ApiAuthError(404, 'NOT_FOUND', 'Course offering not found.');
          assertFacultyAssignedToOffering(caller, off.instructorIds);

          const questions = normalizeQuizQuestions(p.data.questions);
          const totalMarks = questions.reduce((sum, q) => sum + q.points, 0);
          const quiz = {
            id: createId('QUIZ'),
            offeringId: off.id,
            title: p.data.title.trim(),
            instructions: p.data.instructions?.trim() || undefined,
            cloCode: p.data.cloCode?.trim() || undefined,
            ploCode: p.data.ploCode?.trim() || undefined,
            timeLimitMinutes: p.data.timeLimitMinutes,
            totalMarks,
            passingMarks: p.data.passingMarks ?? Math.ceil(totalMarks * 0.5),
            maxAttempts: p.data.maxAttempts,
            dueAt: p.data.dueAt || undefined,
            status: p.data.status,
            isLowStakes: p.data.isLowStakes,
            published: p.data.status === 'Published',
            createdBy: caller.user.id,
            createdAt: nowIso,
            updatedAt: nowIso,
            questions,
          };
          state.quizzes.unshift(quiz);
          if (quiz.published) {
            const enrolled = state.enrollments.filter((e) => e.offeringId === off.id && e.status === 'Enrolled');
            for (const enr of enrolled) {
              pushNotification(
                state,
                enr.studentId,
                'New Quiz Assigned',
                `${quiz.title} (${totalMarks} marks) is now open in your Quizzes tab.`
              );
            }
          }
          recordAuditEvent(state, {
            actorId: caller.user.id,
            actorRole: caller.assignment.role,
            action: quiz.published ? 'AI_QUIZ_CREATED_AND_PUBLISHED' : 'AI_QUIZ_DRAFT_CREATED',
            resourceType: 'Quiz',
            resourceId: quiz.id,
            reason: `AI-assisted quiz creation for ${off.id}`,
            requestId: caller.requestId,
            beforeSummary: 'none',
            afterSummary: `status=${quiz.status}, questions=${questions.length}, totalMarks=${totalMarks}`,
            aiAssisted: true,
          });
          return {
            actionType,
            message: `Quiz "${quiz.title}" (${totalMarks} marks) ${quiz.published ? 'published to enrolled students' : 'saved as Draft'}.`,
            quiz,
          };
        }

        if (actionType === 'CREATE_ASSIGNMENT') {
          requirePermission(caller, 'assignment:create');
          const p = z
            .object({
              offeringId: z.string().min(1),
              title: z.string().min(3).max(160),
              instructions: z.string().min(5).max(3000),
              dueAt: z.string().min(8),
              maxMarks: z.number().int().min(1).max(100),
              allowedFileTypes: z.array(z.string()).min(1).default(['.pdf', '.docx', '.txt']),
              maxSizeMb: z.number().int().min(1).max(20).default(5),
              criteria: z.array(z.object({ title: z.string().min(2), maxPoints: z.number().int().min(1), description: z.string() })).min(1),
            })
            .safeParse(payload);
          if (!p.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid AI assignment payload.');
          const off = state.courseOfferings.find((o) => o.id === p.data.offeringId);
          if (!off) throw new ApiAuthError(404, 'NOT_FOUND', 'Offering not found.');
          assertFacultyAssignedToOffering(caller, off.instructorIds);

          const rubricId = createId('RUB');
          const rubric = {
            id: rubricId,
            offeringId: off.id,
            title: `${p.data.title.trim()} Rubric`,
            criteria: p.data.criteria.map((c, idx) => ({
              id: `${rubricId}-C${idx + 1}`,
              title: c.title,
              maxPoints: c.maxPoints,
              description: c.description,
            })),
          };
          state.rubrics.push(rubric);
          const assignment = {
            id: createId('ASN'),
            offeringId: off.id,
            title: p.data.title.trim(),
            instructions: p.data.instructions.trim(),
            dueAt: p.data.dueAt,
            maxMarks: p.data.maxMarks,
            allowedFileTypes: p.data.allowedFileTypes,
            maxSizeMb: p.data.maxSizeMb,
            maxAttempts: 2,
            rubricId,
            createdBy: caller.user.id,
            createdAt: nowIso,
          };
          state.assignments.unshift(assignment);
          recordAuditEvent(state, {
            actorId: caller.user.id,
            actorRole: caller.assignment.role,
            action: 'AI_ASSIGNMENT_CREATED',
            resourceType: 'Assignment',
            resourceId: assignment.id,
            reason: `AI-assisted assignment published for ${off.id}`,
            requestId: caller.requestId,
            beforeSummary: 'none',
            afterSummary: `title=${assignment.title}, maxMarks=${assignment.maxMarks}`,
            aiAssisted: true,
          });
          return { actionType, message: `Published assignment "${assignment.title}".`, assignment };
        }

        if (actionType === 'CREATE_COURSE_MODULE') {
          requirePermission(caller, 'course:manage');
          const p = z
            .object({
              offeringId: z.string().min(1),
              weekNumber: z.number().int().min(1).max(18),
              title: z.string().min(3).max(160),
              summary: z.string().min(3).max(500),
              closMapped: z.array(z.string()).min(1).default(['CLO-1']),
            })
            .safeParse(payload);
          if (!p.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid AI module payload.');
          const off = state.courseOfferings.find((o) => o.id === p.data.offeringId);
          if (!off) throw new ApiAuthError(404, 'NOT_FOUND', 'Offering not found.');
          assertFacultyAssignedToOffering(caller, off.instructorIds);

          off.weeklyModules.push(p.data);
          off.weeklyModules.sort((a, b) => a.weekNumber - b.weekNumber);
          recordAuditEvent(state, {
            actorId: caller.user.id,
            actorRole: caller.assignment.role,
            action: 'AI_COURSE_MODULE_ADDED',
            resourceType: 'CourseOffering',
            resourceId: off.id,
            reason: `AI-assisted week ${p.data.weekNumber} module outline added`,
            requestId: caller.requestId,
            beforeSummary: `${off.weeklyModules.length - 1} modules`,
            afterSummary: `${off.weeklyModules.length} modules`,
            aiAssisted: true,
          });
          return { actionType, message: `Added Week ${p.data.weekNumber} module "${p.data.title}".`, offering: off };
        }

        if (actionType === 'CREATE_SUPPORT_TICKET') {
          requirePermission(caller, 'ticket:create_own');
          const p = z
            .object({
              category: z.enum(['LMS Access', 'Enrollment', 'Fee Challan', 'Exam / Admit Card', 'Connectivity / Sync', 'Account Recovery']),
              priority: z.enum(['Low', 'Medium', 'High', 'Urgent']).default('Medium'),
              subject: z.string().min(4).max(160),
              description: z.string().min(8).max(2000),
            })
            .safeParse(payload);
          if (!p.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid AI support ticket payload.');
          const slaMap = { Urgent: 4, High: 12, Medium: 24, Low: 48 };
          const queueMap = {
            'LMS Access': 'LMS Technical Support',
            'Connectivity / Sync': 'LMS Technical Support',
            'Account Recovery': 'Identity & Access',
            Enrollment: 'Academic Support',
            'Fee Challan': 'Finance Helpdesk (Metadata)',
            'Exam / Admit Card': 'Exam Helpdesk',
          };
          const item = {
            id: createId('TKT'),
            ticketNumber: `KIU-TKT-2026-${crypto.randomInt(200, 999)}`,
            requesterId: caller.user.id,
            category: p.data.category,
            priority: p.data.priority,
            queue: queueMap[p.data.category],
            subject: p.data.subject.trim(),
            description: p.data.description.trim(),
            status: 'Open' as const,
            slaTargetHours: slaMap[p.data.priority],
            slaBreached: false,
            comments: [],
            createdAt: nowIso,
            updatedAt: nowIso,
          };
          state.tickets.unshift(item);
          pushNotification(state, 'USR-IT-001', `New Ticket ${item.ticketNumber}`, `${item.priority}: ${item.subject}`);
          recordAuditEvent(state, {
            actorId: caller.user.id,
            actorRole: caller.assignment.role,
            action: 'AI_SUPPORT_TICKET_CREATED',
            resourceType: 'SupportTicket',
            resourceId: item.id,
            reason: `AI-assisted ticket creation (${item.category})`,
            requestId: caller.requestId,
            beforeSummary: 'none',
            afterSummary: `status=Open, priority=${item.priority}`,
            aiAssisted: true,
          });
          return { actionType, message: `Submitted support ticket ${item.ticketNumber}.`, ticket: item };
        }

        if (actionType === 'DRAFT_EXAM_SCHEDULE') {
          requirePermission(caller, 'exam:manage_schedule');
          const p = z
            .object({
              offeringId: z.string().min(1),
              examType: z.enum(['Midterm', 'Final']).default('Final'),
              examDate: z.string().min(8),
              startTime: z.string().min(3),
              room: z.string().min(2).max(100),
              invigilator: z.string().min(2).max(100),
            })
            .safeParse(payload);
          if (!p.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid AI exam schedule payload.');
          const off = state.courseOfferings.find((o) => o.id === p.data.offeringId);
          if (!off) throw new ApiAuthError(404, 'NOT_FOUND', 'Offering not found.');
          const course = state.courses.find((c) => c.id === off.courseId);
          const exam = {
            id: createId('EXM'),
            termId: off.termId,
            offeringId: off.id,
            courseCode: course?.courseCode || off.id,
            courseTitle: course?.title || off.id,
            examType: p.data.examType,
            examDate: p.data.examDate,
            startTime: p.data.startTime,
            room: p.data.room,
            invigilator: p.data.invigilator,
            minAttendancePct: 75,
            requireFeeClearance: true,
          };
          state.exams.push(exam);
          recordAuditEvent(state, {
            actorId: caller.user.id,
            actorRole: caller.assignment.role,
            action: 'AI_EXAM_SCHEDULED',
            resourceType: 'Exam',
            resourceId: exam.id,
            reason: `AI-assisted exam scheduling for ${exam.courseCode}`,
            requestId: caller.requestId,
            beforeSummary: 'none',
            afterSummary: `${exam.examDate} ${exam.startTime} (${exam.room})`,
            aiAssisted: true,
          });
          return { actionType, message: `Scheduled ${exam.examType} exam for ${exam.courseCode} on ${exam.examDate}.`, exam };
        }

        // TRIAGE_SUPPORT_TICKET
        requirePermission(caller, 'ticket:manage_queue');
        const p = z
          .object({
            ticketId: z.string().min(1),
            status: z.enum(['Triaged', 'Assigned', 'In progress', 'Waiting', 'Resolved']),
            comment: z.string().min(2).max(1000).optional(),
            assignToMe: z.boolean().optional().default(true),
          })
          .safeParse(payload);
        if (!p.success) throw new ApiAuthError(400, 'VALIDATION_ERROR', 'Invalid AI ticket triage payload.');
        const t = state.tickets.find((item) => item.id === p.data.ticketId);
        if (!t) throw new ApiAuthError(404, 'NOT_FOUND', 'Ticket not found.');
        const prior = t.status;
        t.status = p.data.status;
        if (p.data.assignToMe) t.assigneeId = caller.user.id;
        if (p.data.comment) {
          t.comments.push({
            id: createId('CMT'),
            authorId: caller.user.id,
            authorLabel: caller.user.displayName,
            isInternal: false,
            body: p.data.comment.trim(),
            createdAt: nowIso,
          });
        }
        t.updatedAt = nowIso;
        pushNotification(state, t.requesterId, `Ticket ${t.ticketNumber} Updated`, `Status updated to ${t.status}.`);
        recordAuditEvent(state, {
          actorId: caller.user.id,
          actorRole: caller.assignment.role,
          action: 'AI_SUPPORT_TICKET_TRIAGED',
          resourceType: 'SupportTicket',
          resourceId: t.id,
          reason: `AI-assisted ticket triage: ${prior} -> ${t.status}`,
          requestId: caller.requestId,
          beforeSummary: `status=${prior}`,
          afterSummary: `status=${t.status}`,
          aiAssisted: true,
        });
        return { actionType, message: `Updated ${t.ticketNumber} to ${t.status}.`, ticket: t };
      });

      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  // Structured API error handler (no stack traces or secrets leaked)
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const requestId = res.locals.requestId || 'req-unknown';
    if (err instanceof ApiAuthError) {
      res.status(err.statusCode).json({
        error: {
          code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        },
        requestId,
      });
      return;
    }
    res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'An unexpected server error occurred.' },
      requestId,
    });
  });

  return router;
}
