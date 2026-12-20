import React, { useEffect, useId, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Loader2, RotateCcw, Send, ShieldAlert, Sparkles, X } from 'lucide-react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { ROLE_METADATA } from '../../shared/rbac';
import type { AiChatResponse, AiProposedAction, RoleCode } from '../../shared/types';
import { apiRequest } from '../apiClient';
import { useAuth } from '../AuthContext';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { ErrorBanner, StatusLabel, SuccessBanner } from './UiPrimitives';

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  insights?: string[];
  proposedAction?: AiProposedAction | null;
  executedMessage?: string | null;
  readOnlyNotice?: string;
}

function getQuickPromptsForRole(role: RoleCode): string[] {
  switch (role) {
    case 'FACULTY':
      return [
        'Create a 5-question MCQ quiz for CS-301 on Distributed Systems, 10 marks, 15 minutes, due next Friday, and assign it to students.',
        'Summarize class attendance alerts & ungraded submissions',
        'Draft a Week 4 lecture outline for CS-301',
      ];
    case 'STUDENT':
      return [
        'Summarize my upcoming deadlines, quizzes, and attendance',
        'Check my fee challan and clearance status',
        'Draft an IT support ticket for offline sync assistance',
      ];
    case 'HOD':
    case 'DEAN':
      return [
        'Summarize department attendance and CLO/PLO attainment gaps',
        'Check pending attendance corrections and gradebook queue',
      ];
    case 'CONTROLLER':
      return [
        'Check exam validation queue readiness',
        'Draft a Final exam schedule entry',
      ];
    case 'QEC':
      return [
        'Summarize student survey feedback and accreditation gaps',
      ];
    case 'FINANCE':
    case 'REGISTRAR':
      return [
        'Summarize pending challan reconciliations and clearance health',
      ];
    case 'IT_SUPPORT':
    case 'SYSTEM_ADMIN':
      return [
        'Summarize open tickets and triage priority SLA',
      ];
    case 'VC':
      return [
        'Summarize Fall 2026 executive KPIs and departmental trends',
        'Review attendance compliance and simulated fee reconciliation health',
      ];
  }
}

export const AiAssistantDrawer: React.FC = () => {
  const { session, effectiveOnline } = useAuth();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const titleId = useId();
  const inputId = useId();

  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [executingId, setExecutingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const drawerTrapRef = useFocusTrap<HTMLDivElement>(open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!session) return null;

  const role = session.activeAssignment.role;
  const quickPrompts = getQuickPromptsForRole(role);

  const resolveActiveOfferingId = (): string | undefined => {
    if (role === 'STUDENT') {
      const m = location.pathname.match(/^\/student\/courses\/([^/]+)/);
      return m?.[1];
    }
    if (role === 'FACULTY') {
      const fromQuery = searchParams.get('offeringId');
      if (fromQuery) return fromQuery;
      try {
        return window.sessionStorage.getItem('kiu_faculty_selected_offering_v1') || undefined;
      } catch {
        return undefined;
      }
    }
    return searchParams.get('offeringId') || undefined;
  };

  const sendPrompt = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (trimmed.length < 2 || sending || !effectiveOnline) return;
    setErrorMsg(null);
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setPrompt('');
    setSending(true);
    try {
      const activeOfferingId = resolveActiveOfferingId();
      const res = await apiRequest<AiChatResponse>('/ai/chat', {
        method: 'POST',
        body: {
          message: trimmed,
          currentRoute: location.pathname,
          ...(activeOfferingId ? { offeringId: activeOfferingId } : {}),
        },
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          sender: 'assistant',
          text: res.reply,
          insights: res.insights,
          proposedAction: res.proposedAction,
          readOnlyNotice: res.readOnlyNotice,
        },
      ]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to reach KIU AI Assistant.');
    } finally {
      setSending(false);
    }
  };

  const updateActionPayloadField = (msgId: string, field: string, value: unknown) => {
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msgId || !m.proposedAction || m.executedMessage) return m;
        return {
          ...m,
          proposedAction: {
            ...m.proposedAction,
            payload: {
              ...m.proposedAction.payload,
              [field]: value,
            },
          },
        };
      })
    );
  };

  const executeProposedAction = async (msgId: string, action: AiProposedAction) => {
    if (executingId || !effectiveOnline) return;
    setErrorMsg(null);
    setExecutingId(msgId);
    try {
      const res = await apiRequest<{ actionType: string; message: string }>('/ai/execute', {
        method: 'POST',
        body: {
          actionType: action.actionType,
          payload: action.payload,
        },
      });
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, executedMessage: res.message } : m))
      );
      queryClient.invalidateQueries({ queryKey: ['faculty-overview'] });
      queryClient.invalidateQueries({ queryKey: ['faculty-workspace'] });
      queryClient.invalidateQueries({ queryKey: ['course-workspace'] });
      queryClient.invalidateQueries({ queryKey: ['student-summary'] });
      queryClient.invalidateQueries({ queryKey: ['my-tickets'] });
      queryClient.invalidateQueries({ queryKey: ['support-tickets'] });
      queryClient.invalidateQueries({ queryKey: ['examinations-overview'] });
      queryClient.invalidateQueries({ queryKey: ['audit-events'] });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Action execution failed.');
    } finally {
      setExecutingId(null);
    }
  };

  const getDestinationForAction = (action: AiProposedAction): { to: string; label: string } => {
    const offId = typeof action.payload.offeringId === 'string' ? action.payload.offeringId : '';
    const offQuery = offId ? `?offeringId=${encodeURIComponent(offId)}` : '';
    switch (action.actionType) {
      case 'CREATE_PUBLISH_QUIZ':
        return { to: `/faculty/quizzes${offQuery}`, label: 'Open Quiz Builder' };
      case 'CREATE_ASSIGNMENT':
        return { to: `/faculty/grading${offQuery}`, label: 'Open Assignments & Grading' };
      case 'CREATE_COURSE_MODULE':
        return { to: `/faculty/builder${offQuery}`, label: 'Open Course Builder' };
      case 'CREATE_SUPPORT_TICKET':
        return role === 'STUDENT'
          ? { to: '/student/support', label: 'View My Tickets' }
          : { to: '/support-admin', label: 'Open Support Queue' };
      case 'DRAFT_EXAM_SCHEDULE':
        return { to: '/examinations', label: 'Open Exam Schedule' };
      case 'TRIAGE_SUPPORT_TICKET':
        return { to: '/support-admin', label: 'Open Support Queue' };
    }
  };

  const renderProposedActionPreview = (msg: ChatMessage) => {
    const action = msg.proposedAction;
    if (!action) return null;

    const payload = action.payload;
    const isExecuted = Boolean(msg.executedMessage);
    const quizQuestions =
      action.actionType === 'CREATE_PUBLISH_QUIZ' && Array.isArray(payload.questions)
        ? (payload.questions as Array<{
            id?: string;
            type?: string;
            prompt: string;
            options?: string[];
            correctOptionIndex?: number;
            explanation?: string;
            points: number;
          }>)
        : null;

    const assignmentCriteria =
      action.actionType === 'CREATE_ASSIGNMENT' && Array.isArray(payload.criteria)
        ? (payload.criteria as Array<{ title: string; maxPoints: number; description: string }>)
        : null;

    const dest = getDestinationForAction(action);

    return (
      <div className="mt-3 bg-[#F5F7FA] border border-[#256D85]/40 rounded-lg p-3.5 space-y-2.5 text-xs">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="font-semibold text-[#1D5B70]">Preview Before Execution</p>
            <h4 className="text-sm font-bold text-[#16324F] mt-0.5">{action.title}</h4>
          </div>
          {isExecuted ? (
            <StatusLabel label="Executed" tone="success" />
          ) : (
            <StatusLabel label="Awaiting Confirmation" tone="warning" />
          )}
        </div>
        <p className="text-[#172B3A]">{action.summary}</p>
        <p className="text-[#475569]">Target: {action.targetLabel}</p>

        {action.actionType === 'CREATE_PUBLISH_QUIZ' && (
          <div className="space-y-2">
            {!isExecuted && (
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Quiz Title (Editable before confirming)
                </label>
                <input
                  type="text"
                  value={String(payload.title || '')}
                  onChange={(e) => updateActionPayloadField(msg.id, 'title', e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#CBD5E1] rounded"
                />
              </div>
            )}
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <StatusLabel label={`${Number(payload.timeLimitMinutes || 15)} min`} tone="info" />
              <StatusLabel label={`${Number(payload.maxAttempts || 2)} attempts`} tone="neutral" />
              {typeof payload.cloCode === 'string' && payload.cloCode && (
                <StatusLabel label={payload.cloCode} tone="neutral" />
              )}
              <StatusLabel
                label={payload.status === 'Draft' ? 'Save as Draft' : 'Publish Immediately'}
                tone={payload.status === 'Draft' ? 'warning' : 'success'}
              />
            </div>
            {quizQuestions && (
              <div className="bg-white border border-[#E2E8F0] rounded p-2.5 space-y-2 max-h-52 overflow-y-auto">
                {quizQuestions.map((q, idx) => (
                  <div key={q.id || idx} className="pb-2 border-b border-[#E2E8F0] last:border-0 last:pb-0">
                    <p className="font-semibold text-[#16324F]">
                      {idx + 1}. {q.prompt} <span className="font-mono text-[#475569]">({q.points} pts)</span>
                    </p>
                    {Array.isArray(q.options) && q.options.length > 0 && (
                      <ul className="mt-1 space-y-0.5 pl-3 text-[#475569]">
                        {q.options.map((opt, oIdx) => (
                          <li key={oIdx} className={oIdx === q.correctOptionIndex ? 'text-[#14724E] font-semibold' : ''}>
                            {String.fromCharCode(65 + oIdx)}. {opt} {oIdx === q.correctOptionIndex ? '(Answer Key)' : ''}
                          </li>
                        ))}
                      </ul>
                    )}
                    {q.explanation && (
                      <p className="mt-1 text-[11px] text-[#475569]">Note: {q.explanation}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {action.actionType === 'CREATE_ASSIGNMENT' && (
          <div className="bg-white border border-[#E2E8F0] rounded p-2.5 space-y-2">
            {!isExecuted && (
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Assignment Title (Editable)
                </label>
                <input
                  type="text"
                  value={String(payload.title || '')}
                  onChange={(e) => updateActionPayloadField(msg.id, 'title', e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#CBD5E1] rounded"
                />
              </div>
            )}
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <StatusLabel label={`Max ${Number(payload.maxMarks || 10)} marks`} tone="info" />
              {typeof payload.dueAt === 'string' && (
                <StatusLabel label={`Due ${String(payload.dueAt).slice(0, 10)}`} tone="warning" />
              )}
              <StatusLabel label={`Max ${Number(payload.maxSizeMb || 5)} MB`} tone="neutral" />
            </div>
            {typeof payload.instructions === 'string' && (
              <p className="text-[#172B3A] leading-relaxed">{payload.instructions}</p>
            )}
            {assignmentCriteria && assignmentCriteria.length > 0 && (
              <ul className="space-y-1 border-t border-[#E2E8F0] pt-2">
                {assignmentCriteria.map((c, idx) => (
                  <li key={idx} className="flex items-start justify-between gap-2 text-[#475569]">
                    <span>
                      <strong className="text-[#16324F]">{c.title}:</strong> {c.description}
                    </span>
                    <span className="font-mono whitespace-nowrap font-semibold">{c.maxPoints} pts</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {action.actionType === 'CREATE_COURSE_MODULE' && (
          <div className="bg-white border border-[#E2E8F0] rounded p-2.5 space-y-2">
            {!isExecuted && (
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Module Title (Editable)
                </label>
                <input
                  type="text"
                  value={String(payload.title || '')}
                  onChange={(e) => updateActionPayloadField(msg.id, 'title', e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#CBD5E1] rounded"
                />
              </div>
            )}
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <StatusLabel label={`Week ${Number(payload.weekNumber || 1)}`} tone="info" />
              {Array.isArray(payload.closMapped) &&
                payload.closMapped.map((clo, i) => <StatusLabel key={i} label={String(clo)} tone="neutral" />)}
            </div>
            {typeof payload.summary === 'string' && (
              <p className="text-[#172B3A] leading-relaxed">{payload.summary}</p>
            )}
          </div>
        )}

        {action.actionType === 'CREATE_SUPPORT_TICKET' && (
          <div className="bg-white border border-[#E2E8F0] rounded p-2.5 space-y-2">
            {!isExecuted && (
              <div>
                <label className="block text-[11px] font-medium text-[#475569] mb-1">
                  Ticket Subject (Editable)
                </label>
                <input
                  type="text"
                  value={String(payload.subject || '')}
                  onChange={(e) => updateActionPayloadField(msg.id, 'subject', e.target.value)}
                  className="w-full px-2.5 py-1.5 text-xs bg-white border border-[#CBD5E1] rounded"
                />
              </div>
            )}
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <StatusLabel label={String(payload.category || 'LMS Access')} tone="info" />
              <StatusLabel
                label={`Priority: ${String(payload.priority || 'Medium')}`}
                tone={payload.priority === 'High' || payload.priority === 'Urgent' ? 'warning' : 'neutral'}
              />
            </div>
            {typeof payload.description === 'string' && (
              <p className="text-[#172B3A] leading-relaxed">{payload.description}</p>
            )}
          </div>
        )}

        {action.actionType === 'DRAFT_EXAM_SCHEDULE' && (
          <div className="bg-white border border-[#E2E8F0] rounded p-2.5 space-y-2">
            <div className="grid grid-cols-2 gap-2 text-[11px]">
              <div>
                <span className="text-[#475569] block">Exam Type & Offering</span>
                <span className="font-semibold text-[#16324F]">
                  {String(payload.examType || 'Final')} · {String(payload.offeringId || '')}
                </span>
              </div>
              <div>
                <span className="text-[#475569] block">Date & Time</span>
                <span className="font-mono font-semibold text-[#16324F] whitespace-nowrap">
                  {String(payload.examDate || '')} · {String(payload.startTime || '')}
                </span>
              </div>
            </div>
            {!isExecuted ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Room</label>
                  <input
                    type="text"
                    value={String(payload.room || '')}
                    onChange={(e) => updateActionPayloadField(msg.id, 'room', e.target.value)}
                    className="w-full px-2.5 py-1 text-xs border border-[#CBD5E1] rounded"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[#475569] mb-1">Invigilator</label>
                  <input
                    type="text"
                    value={String(payload.invigilator || '')}
                    onChange={(e) => updateActionPayloadField(msg.id, 'invigilator', e.target.value)}
                    className="w-full px-2.5 py-1 text-xs border border-[#CBD5E1] rounded"
                  />
                </div>
              </div>
            ) : (
              <p className="text-[#475569]">
                Room: <strong className="text-[#16324F]">{String(payload.room || '')}</strong> · Invigilator:{' '}
                <strong className="text-[#16324F]">{String(payload.invigilator || '')}</strong>
              </p>
            )}
          </div>
        )}

        {action.actionType === 'TRIAGE_SUPPORT_TICKET' && (
          <div className="bg-white border border-[#E2E8F0] rounded p-2.5 space-y-1.5">
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              <StatusLabel label={`Ticket ${String(payload.ticketId || '')}`} tone="neutral" />
              <StatusLabel label={`Next Status: ${String(payload.status || 'In progress')}`} tone="info" />
              {Boolean(payload.assignToMe) && <StatusLabel label="Assign to Me" tone="success" />}
            </div>
            {typeof payload.comment === 'string' && (
              <p className="text-[#172B3A] leading-relaxed">Comment: {payload.comment}</p>
            )}
          </div>
        )}

        {msg.executedMessage ? (
          <div className="space-y-2">
            <SuccessBanner message={msg.executedMessage} />
            <Link
              to={dest.to}
              onClick={() => setOpen(false)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#16324F] bg-white border border-[#CBD5E1] rounded-md hover:bg-slate-100 whitespace-nowrap"
            >
              <span>{dest.label}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              disabled={!effectiveOnline || executingId === msg.id}
              onClick={() => executeProposedAction(msg.id, action)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#14724E] hover:bg-[#115E40] rounded-md disabled:opacity-50 whitespace-nowrap"
            >
              {executingId === msg.id ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{executingId === msg.id ? 'Executing...' : action.confirmLabel}</span>
            </button>
            <button
              type="button"
              disabled={executingId === msg.id}
              onClick={() =>
                setMessages((prev) =>
                  prev.map((m) => (m.id === msg.id ? { ...m, proposedAction: null } : m))
                )
              }
              className="px-3 py-1.5 text-xs font-medium text-[#16324F] bg-white border border-[#CBD5E1] rounded-md hover:bg-slate-100 whitespace-nowrap"
            >
              Dismiss Draft
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open KIU AI Assistant"
        className="print:hidden fixed bottom-4 right-4 sm:bottom-5 sm:right-5 z-40 inline-flex items-center gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#16324F] hover:bg-[#256D85] border border-[#D5A441] rounded-lg shadow-lg transition-colors duration-150 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#D5A441]"
      >
        <Sparkles className="w-4 h-4 text-[#F6D37A]" aria-hidden="true" />
        <span>KIU AI Assistant</span>
      </button>

      {open && (
        <div
          className="print:hidden fixed inset-0 z-50 flex justify-end bg-black/45"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div ref={drawerTrapRef} className="w-full sm:w-[440px] max-w-full bg-white h-full flex flex-col border-l border-[#E2E8F0] shadow-2xl">
            <div className="px-4 py-3.5 bg-[#16324F] text-white flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <Sparkles className="w-5 h-5 text-[#F6D37A] shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <h2 id={titleId} className="text-sm font-bold truncate">
                    KIU AI Assistant
                  </h2>
                  <p className="text-xs text-slate-200 truncate">
                    Scoped to {ROLE_METADATA[role].label}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setMessages([]);
                      setErrorMsg(null);
                    }}
                    title="Clear conversation"
                    aria-label="Clear AI conversation"
                    className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-200 hover:text-white border border-white/20 rounded whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Clear</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close KIU AI Assistant"
                  className="p-1.5 text-slate-200 hover:text-white rounded"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {role === 'VC' && (
              <div className="px-4 py-2 bg-[#F5F7FA] border-b border-[#E2E8F0] flex items-center gap-2 text-xs text-[#92400E]">
                <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Read-Only Executive Intelligence — AI write actions disabled for VC role.</span>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#475569]">Quick Prompts for {ROLE_METADATA[role].shortLabel}</p>
                <div className="flex flex-col gap-1.5">
                  {quickPrompts.map((qp) => (
                    <button
                      key={qp}
                      type="button"
                      disabled={sending || !effectiveOnline}
                      onClick={() => sendPrompt(qp)}
                      className="text-left px-3 py-2 text-xs text-[#16324F] bg-[#F5F7FA] hover:bg-slate-200/70 border border-[#E2E8F0] rounded-md transition-colors disabled:opacity-50"
                    >
                      {qp}
                    </button>
                  ))}
                </div>
              </div>

              {errorMsg && <ErrorBanner message={errorMsg} onRetry={() => setErrorMsg(null)} retryLabel="Dismiss" />}

              <div className="space-y-3">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-lg p-3.5 text-sm ${
                      msg.sender === 'user'
                        ? 'bg-[#16324F] text-white ml-6'
                        : 'bg-white border border-[#E2E8F0] text-[#172B3A] mr-2'
                    }`}
                  >
                    <p className="leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                    {msg.readOnlyNotice && (
                      <p className="mt-2 text-xs font-medium text-[#92400E]">{msg.readOnlyNotice}</p>
                    )}
                    {msg.insights && msg.insights.length > 0 && (
                      <ul className="mt-2 space-y-1 text-xs text-[#475569] list-disc pl-4">
                        {msg.insights.map((ins, i) => (
                          <li key={i}>{ins}</li>
                        ))}
                      </ul>
                    )}
                    {renderProposedActionPreview(msg)}
                  </div>
                ))}
                {sending && (
                  <div className="flex items-center gap-2 text-xs text-[#475569] p-2">
                    <Loader2 className="w-4 h-4 animate-spin text-[#1D5B70]" aria-hidden="true" />
                    <span>Analyzing workspace permissions & generating response...</span>
                  </div>
                )}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendPrompt(prompt);
              }}
              className="p-3 border-t border-[#E2E8F0] bg-[#F5F7FA] space-y-2 shrink-0"
            >
              <label htmlFor={inputId} className="sr-only">
                Ask KIU AI Assistant
              </label>
              <div className="flex items-end gap-2">
                <textarea
                  id={inputId}
                  rows={2}
                  value={prompt}
                  disabled={!effectiveOnline || sending}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder={
                    effectiveOnline
                      ? 'Ask a question or request a role-scoped action...'
                      : 'AI Assistant requires active connectivity.'
                  }
                  className="flex-1 px-3 py-2 text-sm bg-white border border-[#CBD5E1] rounded-md resize-none disabled:bg-slate-100"
                />
                <button
                  type="submit"
                  disabled={!effectiveOnline || sending || prompt.trim().length < 2}
                  aria-label="Send prompt to KIU AI Assistant"
                  className="px-3.5 py-2.5 text-sm font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md disabled:opacity-50 shrink-0"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
