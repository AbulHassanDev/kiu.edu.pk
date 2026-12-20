import React, { useEffect, useId, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  CloudOff,
  Download,
  Info,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { formatPkrFromPaisa } from '../../shared/calculations';
import type { Challan, SyncStateLabel } from '../../shared/types';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const KiuEmblem: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg
    viewBox="0 0 64 64"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <rect width="64" height="64" rx="10" fill="#16324F" />
    <rect x="4" y="4" width="56" height="56" rx="8" stroke="#D5A441" strokeWidth="1.5" strokeOpacity="0.8" />
    <path
      d="M15 43L27 22L34 33L41 19L49 43H15Z"
      fill="#256D85"
      stroke="#FFFFFF"
      strokeWidth="2"
      strokeLinejoin="round"
    />
    <path d="M13 48H51" stroke="#D5A441" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
);

export type SemanticTone = 'success' | 'warning' | 'error' | 'info' | 'neutral';

export const StatusLabel: React.FC<{
  label: string;
  tone?: SemanticTone;
}> = ({ label, tone = 'neutral' }) => {
  const toneStyles: Record<SemanticTone, { text: string; Icon: React.FC<{ className?: string }> }> = {
    success: { text: 'text-[#14724E]', Icon: CheckCircle2 },
    warning: { text: 'text-[#92400E]', Icon: Clock },
    error: { text: 'text-[#C0392B]', Icon: AlertCircle },
    info: { text: 'text-[#1D5B70]', Icon: Info },
    neutral: { text: 'text-[#475569]', Icon: Info },
  };
  const { text, Icon } = toneStyles[tone];
  return (
    <span className={`inline-flex items-center gap-1.5 text-sm font-medium whitespace-nowrap shrink-0 ${text}`}>
      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
};

export const SyncStatusBadge: React.FC<{ state: SyncStateLabel; receiptId?: string }> = ({
  state,
  receiptId,
}) => {
  if (state === 'Submitted') {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#14724E]">
        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Submitted{receiptId ? ` · Receipt ${receiptId}` : ''}</span>
      </span>
    );
  }
  if (state === 'Syncing') {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1D5B70]">
        <RefreshCw className="w-4 h-4 shrink-0 animate-spin" aria-hidden="true" />
        <span>Syncing with KIU server...</span>
      </span>
    );
  }
  if (state === 'Pending sync') {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#92400E]">
        <Clock className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Pending sync (queued on device)</span>
      </span>
    );
  }
  if (state === 'Sync failed') {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#C0392B]">
        <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Sync failed (retry needed)</span>
      </span>
    );
  }
  if (state === 'Needs attention') {
    return (
      <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#C0392B]">
        <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Needs attention (conflict or rule check)</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-sm font-medium text-[#475569]">
      <CloudOff className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>Saved on this device (not submitted)</span>
    </span>
  );
};

export const KpiCard: React.FC<{
  label: string;
  value: string | number;
  detail?: string;
  meta?: string;
  onClick?: () => void;
  actionLabel?: string;
}> = ({ label, value, detail, meta, onClick, actionLabel }) => {
  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-label={`${label}: ${value}. ${actionLabel || 'Inspect departmental breakdown and historical trend'}`}
        className="w-full text-left bg-white border border-[#E2E8F0] hover:border-[#256D85] rounded-lg p-5 transition-colors flex flex-col justify-between group focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#256D85]"
      >
        <div>
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-medium text-[#475569] group-hover:text-[#16324F] transition-colors">
              {label}
            </p>
            <ArrowUpRight
              className="w-4 h-4 text-[#1D5B70] shrink-0 mt-0.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
              aria-hidden="true"
            />
          </div>
          <p className="mt-2 text-2xl font-bold text-[#16324F] font-mono tabular-nums">{value}</p>
          {detail && <p className="mt-1 text-sm text-[#172B3A]">{detail}</p>}
          {meta && <p className="mt-2 text-xs text-[#475569]">{meta}</p>}
        </div>
        <p className="mt-3 pt-2.5 border-t border-[#E2E8F0] text-xs font-medium text-[#1D5B70] group-hover:underline whitespace-nowrap">
          {actionLabel || 'View breakdown & trend'}
        </p>
      </button>
    );
  }

  return (
    <div className="bg-white border border-[#E2E8F0] rounded-lg p-5">
      <p className="text-sm font-medium text-[#475569]">{label}</p>
      <p className="mt-2 text-2xl font-bold text-[#16324F] font-mono tabular-nums">{value}</p>
      {detail && <p className="mt-1 text-sm text-[#172B3A]">{detail}</p>}
      {meta && <p className="mt-2 text-xs text-[#475569]">{meta}</p>}
    </div>
  );
};

export const EmptyState: React.FC<{
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}> = ({ title, description, actionLabel, onAction }) => (
  <div className="bg-white border border-[#E2E8F0] rounded-lg p-8 text-center">
    <h3 className="text-base font-semibold text-[#16324F]">{title}</h3>
    <p className="mt-1.5 text-sm text-[#475569] max-w-md mx-auto">{description}</p>
    {actionLabel && onAction && (
      <button
        type="button"
        onClick={onAction}
        className="mt-4 inline-flex items-center justify-center px-4 py-2 text-sm font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md transition-colors whitespace-nowrap shrink-0"
      >
        {actionLabel}
      </button>
    )}
  </div>
);

export const LoadingRows: React.FC<{ rows?: number }> = ({ rows = 4 }) => (
  <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 space-y-3" aria-busy="true" aria-label="Loading records">
    {Array.from({ length: rows }).map((_, i) => (
      <div key={i} className="h-9 bg-[#F5F7FA] rounded animate-pulse" />
    ))}
  </div>
);

export const ErrorBanner: React.FC<{ message: string; onRetry?: () => void; retryLabel?: string }> = ({
  message,
  onRetry,
  retryLabel = 'Retry',
}) => (
  <div
    role="alert"
    aria-live="assertive"
    className="bg-white border border-[#C0392B]/50 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4"
  >
    <div className="flex items-start gap-3">
      <AlertCircle className="w-5 h-5 text-[#C0392B] shrink-0 mt-0.5" aria-hidden="true" />
      <div>
        <p className="text-sm font-semibold text-[#C0392B]">Action could not be completed</p>
        <p className="text-sm text-[#172B3A] mt-0.5">{message}</p>
      </div>
    </div>
    {onRetry && (
      <button
        type="button"
        onClick={onRetry}
        className="px-3.5 py-2 text-sm font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded-md hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
      >
        {retryLabel}
      </button>
    )}
  </div>
);

export const SuccessBanner: React.FC<{
  message: string;
  onDismiss?: () => void;
  autoDismissMs?: number;
}> = ({ message, onDismiss, autoDismissMs = 5500 }) => {
  useEffect(() => {
    if (!onDismiss || !autoDismissMs || autoDismissMs <= 0) return;
    const timer = window.setTimeout(() => {
      onDismiss();
    }, autoDismissMs);
    return () => window.clearTimeout(timer);
  }, [message, onDismiss, autoDismissMs]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="bg-white border border-[#14724E]/45 rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-3"
    >
      <div className="flex items-center gap-2 text-sm text-[#14724E] font-medium min-w-0">
        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="truncate sm:whitespace-normal">{message}</span>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="p-1 text-[#475569] hover:text-[#16324F] rounded shrink-0"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};

export const DemoBanner: React.FC<{ contextNote?: string }> = ({ contextNote }) => {
  const [expanded, setExpanded] = useState(false);
  const fullNote =
    contextNote ||
    'Pilot prototype for KIU Digital Campus. Simulated workflows only — not connected to live KIU production systems.';

  return (
    <div className="print:hidden bg-[#16324F] text-white px-3 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm border-b border-[#D5A441]/60">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-semibold text-[#F6D37A] tracking-wide whitespace-nowrap shrink-0">
            DEMO MODE · SYNTHETIC DATA
          </span>
          <span className="text-slate-300 hidden sm:inline" aria-hidden="true">·</span>
          <span className="text-slate-100 hidden sm:inline truncate">{fullNote}</span>
        </div>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          aria-label={expanded ? 'Hide demo mode notice' : 'Show demo mode notice'}
          className="sm:hidden inline-flex items-center gap-1 px-2 py-0.5 text-xs text-slate-100 border border-white/25 rounded hover:bg-white/10 shrink-0"
        >
          <span>Details</span>
          {expanded ? <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" /> : <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />}
        </button>
      </div>
      {expanded && (
        <p className="sm:hidden mt-1.5 text-xs text-slate-100 leading-relaxed">{fullNote}</p>
      )}
    </div>
  );
};

export const ConfirmDialog: React.FC<{
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  tone?: 'primary' | 'danger' | 'warning';
  reasonLabel?: string;
  reasonPlaceholder?: string;
  requireReasonMinLen?: number;
  initialReason?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}> = ({
  open,
  title,
  description,
  confirmLabel,
  tone = 'primary',
  reasonLabel,
  reasonPlaceholder,
  requireReasonMinLen = 0,
  initialReason = '',
  busy = false,
  onCancel,
  onConfirm,
}) => {
  const titleId = useId();
  const reasonId = useId();
  const [reason, setReason] = useState(initialReason);
  const dialogTrapRef = useFocusTrap<HTMLDivElement>(open);

  useEffect(() => {
    if (open) {
      setReason(initialReason);
    }
  }, [open, initialReason]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const canConfirm = !busy && (requireReasonMinLen === 0 || reason.trim().length >= requireReasonMinLen);
  const btnTone =
    tone === 'danger'
      ? 'bg-[#C0392B] hover:bg-[#9E2E22] text-white'
      : tone === 'warning'
        ? 'bg-[#92400E] hover:bg-[#78350F] text-white'
        : 'bg-[#16324F] hover:bg-[#256D85] text-white';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div ref={dialogTrapRef} className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <h3 id={titleId} className="text-lg font-bold text-[#16324F]">{title}</h3>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Close confirmation dialog"
            className="p-1.5 text-[#475569] hover:text-[#16324F] rounded"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
        <p className="text-sm text-[#172B3A] leading-relaxed">{description}</p>

        {reasonLabel && (
          <div>
            <label htmlFor={reasonId} className="block text-xs font-semibold text-[#475569] mb-1">
              {reasonLabel}
            </label>
            <textarea
              id={reasonId}
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={reasonPlaceholder || 'Enter concise reason...'}
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
            />
            {requireReasonMinLen > 0 && reason.trim().length < requireReasonMinLen && (
              <p className="mt-1 text-xs text-[#92400E]">
                Minimum {requireReasonMinLen} characters required for audit trail.
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded-md hover:bg-slate-200 transition-colors duration-150 whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={() => onConfirm(reason.trim())}
            className={`px-4 py-2 text-sm font-medium rounded-md transition-colors duration-150 disabled:opacity-50 whitespace-nowrap shrink-0 ${btnTone}`}
          >
            {busy ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export { ChallanVoucherModal } from './ChallanVoucherModal';
export type { ChallanVoucherData } from '../utils/voucherPrint';

const DEMO_BANK_CHANNELS = [
  'National Bank of Pakistan (NBP) — Gilgit Branch',
  'Habib Bank Limited (HBL) — 1Link Demo',
  'Askari Bank — KIU Counter',
  'EasyPaisa / JazzCash — 1Bill Demo',
];

export const ReportSimulatedPaymentModal: React.FC<{
  challan: Challan | null;
  busy?: boolean;
  errorMessage?: string | null;
  onClose: () => void;
  onSubmit: (payload: {
    bankChannel: string;
    transactionRef: string;
    paymentDate: string;
    note?: string;
  }) => void;
}> = ({ challan, busy = false, errorMessage, onClose, onSubmit }) => {
  const titleId = useId();
  const bankId = useId();
  const refId = useId();
  const dateId = useId();
  const noteId = useId();
  const paymentTrapRef = useFocusTrap<HTMLDivElement>(Boolean(challan));

  const [bankChannel, setBankChannel] = useState(DEMO_BANK_CHANNELS[0]);
  const [transactionRef, setTransactionRef] = useState('');
  const [paymentDate, setPaymentDate] = useState('2026-12-16');
  const [note, setNote] = useState('');

  useEffect(() => {
    if (challan) {
      setBankChannel(DEMO_BANK_CHANNELS[0]);
      setTransactionRef('');
      setPaymentDate('2026-12-16');
      setNote('');
    }
  }, [challan]);

  useEffect(() => {
    if (!challan) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [challan, busy, onClose]);

  if (!challan) return null;

  const isValid = transactionRef.trim().length >= 4 && /^\d{4}-\d{2}-\d{2}$/.test(paymentDate);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div ref={paymentTrapRef} className="w-full max-w-md bg-white border border-[#E2E8F0] rounded-lg p-6 space-y-4">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
          <div>
            <p className="text-xs font-semibold text-[#92400E]">SIMULATED DEMO REPORT · NO LIVE BANK TRANSFER</p>
            <h3 id={titleId} className="text-lg font-bold text-[#16324F] mt-0.5">
              Report Simulated Payment
            </h3>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            aria-label="Close simulated payment modal"
            className="p-1.5 text-[#475569] hover:text-[#16324F] rounded"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="bg-[#F5F7FA] border border-[#E2E8F0] rounded-md p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span className="text-[#475569] block">Challan Reference</span>
            <span className="font-mono font-bold text-[#16324F] whitespace-nowrap">{challan.referenceNumber}</span>
          </div>
          <div className="text-right">
            <span className="text-[#475569] block">Net Payable</span>
            <span className="font-mono tabular-nums font-bold text-[#16324F] whitespace-nowrap">
              {formatPkrFromPaisa(challan.netPayablePaisa)}
            </span>
          </div>
        </div>

        {errorMessage && <ErrorBanner message={errorMessage} />}

        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!isValid || busy) return;
            onSubmit({
              bankChannel,
              transactionRef: transactionRef.trim(),
              paymentDate,
              note: note.trim() || undefined,
            });
          }}
        >
          <div>
            <label htmlFor={bankId} className="block text-xs font-semibold text-[#16324F] mb-1">
              Bank / Payment Channel (Demo)
            </label>
            <select
              id={bankId}
              value={bankChannel}
              onChange={(e) => setBankChannel(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md bg-white"
            >
              {DEMO_BANK_CHANNELS.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor={refId} className="block text-xs font-semibold text-[#16324F] mb-1">
                Transaction Reference ID
              </label>
              <input
                id={refId}
                type="text"
                required
                minLength={4}
                maxLength={80}
                value={transactionRef}
                onChange={(e) => setTransactionRef(e.target.value)}
                placeholder="e.g., NBP-2026-84721"
                className="w-full px-3 py-2 text-sm font-mono border border-[#CBD5E1] rounded-md"
              />
              {transactionRef.trim().length > 0 && transactionRef.trim().length < 4 && (
                <p className="mt-1 text-xs text-[#92400E]">Minimum 4 characters required.</p>
              )}
            </div>

            <div>
              <label htmlFor={dateId} className="block text-xs font-semibold text-[#16324F] mb-1">
                Payment Date
              </label>
              <input
                id={dateId}
                type="date"
                required
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-[#CBD5E1] rounded-md"
              />
            </div>
          </div>

          <div>
            <label htmlFor={noteId} className="block text-xs font-semibold text-[#16324F] mb-1">
              Optional Note for Finance Officer
            </label>
            <textarea
              id={noteId}
              rows={2}
              maxLength={300}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Branch counter slip or simulated 1Link reference note..."
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
            />
          </div>

          <p className="text-xs text-[#475569]">
            Submitting sets status to <strong>Payment reported (Pending Verification)</strong>. Final ledger clearance is exclusively performed by the Finance Office.
          </p>

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0]">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded-md hover:bg-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isValid || busy}
              className="px-4 py-2 text-sm font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md disabled:opacity-50"
            >
              {busy ? 'Submitting...' : 'Submit Payment Report'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const iosTrapRef = useFocusTrap<HTMLDivElement>(showIOSGuide);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded-md hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-4 h-4" aria-hidden="true" />
        <span>Install App</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded-md hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          <span>Install App</span>
        </button>
        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-labelledby="ios-install-title">
            <div ref={iosTrapRef} className="w-full max-w-sm bg-white border border-[#E2E8F0] rounded-lg p-6">
              <h3 id="ios-install-title" className="text-lg font-semibold text-[#16324F]">
                Install KIU Campus on iOS
              </h3>
              <p className="mt-2 text-sm text-[#172B3A] leading-relaxed">
                1. Tap the <strong>Share</strong> icon in Safari.<br />
                2. Select <strong>Add to Home Screen</strong> for offline draft & timetable access.
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-4 w-full py-2 text-sm font-medium text-white bg-[#16324F] rounded-md hover:bg-[#256D85]"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
