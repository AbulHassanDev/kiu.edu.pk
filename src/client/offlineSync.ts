import type { AttendanceStatus, SyncStateLabel } from '../shared/types';
import { ApiClientError, apiRequest } from './apiClient';

export interface AssignmentDraft {
  assignmentId: string;
  studentUserId: string;
  textResponse: string;
  fileName: string;
  fileSizeKb: number;
  syncState: SyncStateLabel;
  idempotencyKey: string;
  receiptId?: string;
  errorMessage?: string;
  conflictType?: 'validation' | 'network' | 'state';
  updatedAt: string;
}

export interface OfflineAttendanceSession {
  localId: string;
  facultyUserId: string;
  offeringId: string;
  courseCode?: string;
  topic: string;
  sessionAt: string;
  entries: Array<{ studentId: string; status: AttendanceStatus }>;
  syncState: SyncStateLabel;
  idempotencyKey: string;
  serverSessionId?: string;
  errorMessage?: string;
  updatedAt: string;
}

const DRAFT_PREFIX = 'kiu_udc_draft_v1:';
const ATT_QUEUE_PREFIX = 'kiu_udc_att_queue_v1:';
const CACHE_PREFIX = 'kiu_udc_ro_cache_v1:';

function draftKey(studentUserId: string, assignmentId: string): string {
  return `${DRAFT_PREFIX}${studentUserId}:${assignmentId}`;
}

export function loadAssignmentDraft(studentUserId: string, assignmentId: string): AssignmentDraft | null {
  try {
    const raw = localStorage.getItem(draftKey(studentUserId, assignmentId));
    if (!raw) return null;
    return JSON.parse(raw) as AssignmentDraft;
  } catch {
    return null;
  }
}

export function saveAssignmentDraft(draft: AssignmentDraft): void {
  try {
    localStorage.setItem(draftKey(draft.studentUserId, draft.assignmentId), JSON.stringify(draft));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearAssignmentDraft(studentUserId: string, assignmentId: string): void {
  try {
    localStorage.removeItem(draftKey(studentUserId, assignmentId));
  } catch {
    // Ignore
  }
}

export function listQueuedDrafts(studentUserId: string): AssignmentDraft[] {
  const results: AssignmentDraft[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(`${DRAFT_PREFIX}${studentUserId}:`)) {
        const raw = localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw) as AssignmentDraft;
          if (
            parsed.syncState === 'Pending sync' ||
            parsed.syncState === 'Needs attention' ||
            parsed.syncState === 'Sync failed'
          ) {
            results.push(parsed);
          }
        }
      }
    }
  } catch {
    // Ignore
  }
  return results;
}

export async function syncQueuedDraft(draft: AssignmentDraft): Promise<AssignmentDraft> {
  const syncing: AssignmentDraft = {
    ...draft,
    syncState: 'Syncing',
    errorMessage: undefined,
    conflictType: undefined,
  };
  saveAssignmentDraft(syncing);
  try {
    const res = await apiRequest<{ receiptId: string; serverTimestamp: string }>(
      `/assignments/${draft.assignmentId}/submissions`,
      {
        method: 'POST',
        body: {
          textResponse: draft.textResponse,
          fileName: draft.fileName,
          fileSizeKb: draft.fileSizeKb,
          idempotencyKey: draft.idempotencyKey,
        },
        headers: { 'Idempotency-Key': draft.idempotencyKey },
      }
    );
    const submitted: AssignmentDraft = {
      ...syncing,
      syncState: 'Submitted',
      receiptId: res.receiptId,
      updatedAt: res.serverTimestamp,
    };
    saveAssignmentDraft(submitted);
    return submitted;
  } catch (err) {
    const isServerValidationOrConflict = err instanceof ApiClientError && err.status >= 400 && err.status < 500;
    const msg = err instanceof Error ? err.message : 'Sync failed; check connectivity and file rules.';
    const failed: AssignmentDraft = {
      ...syncing,
      syncState: isServerValidationOrConflict ? 'Needs attention' : 'Sync failed',
      conflictType: isServerValidationOrConflict
        ? err.status === 409
          ? 'state'
          : 'validation'
        : 'network',
      errorMessage: msg,
      updatedAt: new Date().toISOString(),
    };
    saveAssignmentDraft(failed);
    return failed;
  }
}

export interface QuizDraft {
  quizId: string;
  offeringId: string;
  studentUserId: string;
  answers: Record<string, number>;
  textAnswers?: Record<string, string>;
  syncState: SyncStateLabel;
  idempotencyKey: string;
  receiptId?: string;
  score?: number;
  maxScore?: number;
  errorMessage?: string;
  updatedAt: string;
}

const QUIZ_DRAFT_PREFIX = 'kiu_udc_quiz_draft_v1:';

function quizDraftKey(studentUserId: string, quizId: string): string {
  return `${QUIZ_DRAFT_PREFIX}${studentUserId}:${quizId}`;
}

export function loadQuizDraft(studentUserId: string, quizId: string): QuizDraft | null {
  try {
    const raw = localStorage.getItem(quizDraftKey(studentUserId, quizId));
    if (!raw) return null;
    return JSON.parse(raw) as QuizDraft;
  } catch {
    return null;
  }
}

export function saveQuizDraft(draft: QuizDraft): void {
  try {
    localStorage.setItem(quizDraftKey(draft.studentUserId, draft.quizId), JSON.stringify(draft));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearQuizDraft(studentUserId: string, quizId: string): void {
  try {
    localStorage.removeItem(quizDraftKey(studentUserId, quizId));
  } catch {
    // Ignore
  }
}

export function listQueuedQuizDrafts(studentUserId: string): QuizDraft[] {
  const results: QuizDraft[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(`${QUIZ_DRAFT_PREFIX}${studentUserId}:`)) {
        const raw = localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw) as QuizDraft;
          if (
            parsed.syncState === 'Pending sync' ||
            parsed.syncState === 'Needs attention' ||
            parsed.syncState === 'Sync failed'
          ) {
            results.push(parsed);
          }
        }
      }
    }
  } catch {
    // Ignore
  }
  return results;
}

export async function syncQueuedQuizDraft(draft: QuizDraft): Promise<QuizDraft> {
  const syncing: QuizDraft = {
    ...draft,
    syncState: 'Syncing',
    errorMessage: undefined,
  };
  saveQuizDraft(syncing);
  try {
    const res = await apiRequest<{
      attempt: { receiptId: string; score: number; maxScore: number; submittedAt: string };
    }>(`/quizzes/${draft.quizId}/attempts`, {
      method: 'POST',
      body: {
        answers: draft.answers,
        ...(draft.textAnswers ? { textAnswers: draft.textAnswers } : {}),
        idempotencyKey: draft.idempotencyKey,
      },
      headers: { 'Idempotency-Key': draft.idempotencyKey },
    });
    const submitted: QuizDraft = {
      ...syncing,
      syncState: 'Submitted',
      receiptId: res.attempt.receiptId,
      score: res.attempt.score,
      maxScore: res.attempt.maxScore,
      updatedAt: res.attempt.submittedAt,
    };
    saveQuizDraft(submitted);
    return submitted;
  } catch (err) {
    const isClientReject = err instanceof ApiClientError && err.status >= 400 && err.status < 500;
    const msg = err instanceof Error ? err.message : 'Quiz sync failed; check connectivity and retry.';
    const failed: QuizDraft = {
      ...syncing,
      syncState: isClientReject ? 'Needs attention' : 'Sync failed',
      errorMessage: msg,
      updatedAt: new Date().toISOString(),
    };
    saveQuizDraft(failed);
    return failed;
  }
}

function attendanceKey(facultyUserId: string, localId: string): string {
  return `${ATT_QUEUE_PREFIX}${facultyUserId}:${localId}`;
}

export function saveOfflineAttendanceSession(item: OfflineAttendanceSession): void {
  try {
    localStorage.setItem(attendanceKey(item.facultyUserId, item.localId), JSON.stringify(item));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function removeOfflineAttendanceSession(facultyUserId: string, localId: string): void {
  try {
    localStorage.removeItem(attendanceKey(facultyUserId, localId));
  } catch {
    // Ignore
  }
}

export function listQueuedAttendanceSessions(facultyUserId: string, offeringId?: string): OfflineAttendanceSession[] {
  const results: OfflineAttendanceSession[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(`${ATT_QUEUE_PREFIX}${facultyUserId}:`)) {
        const raw = localStorage.getItem(key);
        if (raw) {
          const parsed = JSON.parse(raw) as OfflineAttendanceSession;
          if (!offeringId || parsed.offeringId === offeringId) {
            results.push(parsed);
          }
        }
      }
    }
  } catch {
    // Ignore
  }
  return results.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function syncQueuedAttendanceSession(
  item: OfflineAttendanceSession
): Promise<OfflineAttendanceSession> {
  const syncing: OfflineAttendanceSession = {
    ...item,
    syncState: 'Syncing',
    errorMessage: undefined,
  };
  saveOfflineAttendanceSession(syncing);
  try {
    const res = await apiRequest<{ session: { id: string; submittedAt?: string } }>('/attendance/sessions', {
      method: 'POST',
      body: {
        offeringId: item.offeringId,
        topic: item.topic,
        sessionAt: item.sessionAt,
        entries: item.entries,
        idempotencyKey: item.idempotencyKey,
      },
      headers: { 'Idempotency-Key': item.idempotencyKey },
    });
    const submitted: OfflineAttendanceSession = {
      ...syncing,
      syncState: 'Submitted',
      serverSessionId: res.session.id,
      updatedAt: res.session.submittedAt || new Date().toISOString(),
    };
    saveOfflineAttendanceSession(submitted);
    return submitted;
  } catch (err) {
    const isClientReject = err instanceof ApiClientError && err.status >= 400 && err.status < 500;
    const msg = err instanceof Error ? err.message : 'Unable to sync attendance session.';
    const failed: OfflineAttendanceSession = {
      ...syncing,
      syncState: isClientReject ? 'Needs attention' : 'Sync failed',
      errorMessage: msg,
      updatedAt: new Date().toISOString(),
    };
    saveOfflineAttendanceSession(failed);
    return failed;
  }
}

/**
 * Read-only offline cache for timetable, announcements, and course summaries (PDF Section 10).
 * Never caches privileged mutations or admin financial ledgers.
 */
export function saveReadOnlyCache<T>(key: string, data: T): void {
  try {
    localStorage.setItem(
      `${CACHE_PREFIX}${key}`,
      JSON.stringify({ cachedAt: new Date().toISOString(), data })
    );
  } catch {
    // Ignore
  }
}

export function loadReadOnlyCache<T>(key: string): { cachedAt: string; data: T } | null {
  try {
    const raw = localStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    return JSON.parse(raw) as { cachedAt: string; data: T };
  } catch {
    return null;
  }
}
