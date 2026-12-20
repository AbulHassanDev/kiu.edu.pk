import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Columns3,
  Download,
  ExternalLink,
  FileText,
  Maximize2,
  Printer,
  Scissors,
  Square,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatPkrFromPaisa } from '../../shared/calculations';
import { useFocusTrap } from '../hooks/useFocusTrap';
import {
  type ChallanVoucherData,
  KIU_DEMO_BANK,
  type VoucherViewMode,
  amountToWordsPkr,
  buildBarcodeBars,
  buildConsumerId,
  buildQrMatrix,
  buildReceiptText,
  computeVerificationCode,
  downloadStandaloneVoucherHtml,
  formatShortDate,
  formatVoucherTermLabel,
  getVoucherStatusBadge,
  openStandaloneVoucherPrintWindow,
  resolveCampusInfo,
} from '../utils/voucherPrint';
import { KiuEmblem } from './UiPrimitives';

const SHEET_BASE_WIDTH_PX = 1040;
const SINGLE_BASE_WIDTH_PX = 440;
const MIN_ZOOM = 0.55;
const MAX_ZOOM = 1.25;
const ZOOM_STEP = 0.1;

const COPY_LABELS = [
  { key: 'bank', label: 'Bank Copy' },
  { key: 'finance', label: 'University / Finance Copy' },
  { key: 'student', label: 'Student Copy' },
] as const;

const VerificationQrSvg: React.FC<{ seed: string; size?: number }> = ({ seed, size = 48 }) => {
  const matrix = useMemo(() => buildQrMatrix(seed, 21), [seed]);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 21 21"
      width={size}
      height={size}
      shapeRendering="crispEdges"
      role="img"
      aria-label="Fee voucher verification QR code"
      className="block shrink-0"
    >
      {matrix.map((row, r) =>
        row.map((on, c) =>
          on ? <rect key={`${r}-${c}`} x={c} y={r} width={1} height={1} fill="#16324F" /> : null
        )
      )}
    </svg>
  );
};

const VerificationBarcodeSvg: React.FC<{ seed: string }> = ({ seed }) => {
  const bars = useMemo(() => buildBarcodeBars(seed), [seed]);
  const totalWidth = bars.length > 0 ? bars[bars.length - 1].x + bars[bars.length - 1].w + 2 : 120;
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${totalWidth} 24`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
      className="w-full h-6 block"
    >
      {bars.map((bar, idx) => (
        <rect key={idx} x={bar.x} y={0} width={bar.w} height={24} fill="#16324F" />
      ))}
    </svg>
  );
};

const VoucherCopyCard: React.FC<{
  challan: ChallanVoucherData;
  copyLabel: string;
  single?: boolean;
}> = ({ challan, copyLabel, single = false }) => {
  const status = getVoucherStatusBadge(challan);
  const fallbackCampus = resolveCampusInfo();
  const campusName = challan.campusName || fallbackCampus.name;
  const campusLocation = challan.campusLocation || fallbackCampus.location;
  const termLabel = formatVoucherTermLabel(challan.termId);
  const issueDate = formatShortDate(challan.createdAt);
  const dueDate = formatShortDate(challan.dueDate);
  const consumerId = buildConsumerId(challan.referenceNumber);
  const verifyCode = computeVerificationCode(challan);
  const programText =
    [challan.programTitle || challan.programCode, challan.departmentName].filter(Boolean).join(' · ') || 'Degree Program';

  return (
    <article
      className={`kiu-voucher-copy flex-1 min-w-0 bg-white border border-[#94A3B8] flex flex-col justify-between ${
        single ? 'p-4 sm:p-5 gap-3 text-xs' : 'p-2.5 gap-2 text-[10px]'
      }`}
    >
      <div className={single ? 'space-y-2.5' : 'space-y-1.5'}>
        {/* Copy Header Strip */}
        <div className="flex items-center justify-between gap-1.5">
          <span
            className={`font-bold uppercase tracking-wider text-[#16324F] bg-[#EEF3F7] border border-[#CBD5E1] rounded-[3px] whitespace-nowrap ${
              single ? 'text-[10px] px-2 py-0.5' : 'text-[8.5px] px-1.5 py-0.5'
            }`}
          >
            {copyLabel}
          </span>
          <span
            className={`font-bold uppercase tracking-wide border rounded-[3px] whitespace-nowrap shrink-0 ${
              single ? 'text-[10px] px-2 py-0.5' : 'text-[8.5px] px-1.5 py-0.5'
            }`}
            style={{
              color: status.textColor,
              backgroundColor: status.bgColor,
              borderColor: status.borderColor,
            }}
          >
            {status.label}
          </span>
        </div>

        {/* KIU Identity */}
        <header className="flex items-center gap-2 pt-0.5">
          <KiuEmblem className={single ? 'w-9 h-9 shrink-0' : 'w-7 h-7 shrink-0'} />
          <div className="min-w-0">
            <h4 className={`font-bold text-[#16324F] leading-tight ${single ? 'text-sm' : 'text-[11px]'}`}>
              Karakoram International University
            </h4>
            <p className={`text-[#475569] leading-tight mt-0.5 ${single ? 'text-[11px]' : 'text-[8.5px]'}`}>
              {campusName} · {campusLocation}
            </p>
          </div>
        </header>

        {/* Gold / Teal / Navy Institutional Rule */}
        <div
          aria-hidden="true"
          className="h-[2.5px] w-full rounded-full"
          style={{ background: 'linear-gradient(90deg, #16324F 0%, #256D85 65%, #D5A441 100%)' }}
        />

        {/* Voucher Identifiers Grid */}
        <div
          className={`grid grid-cols-2 gap-x-2 gap-y-1 bg-[#F5F7FA] border border-[#CBD5E1] rounded-[3px] ${
            single ? 'p-2.5 text-[11px]' : 'p-1.5 text-[9px]'
          }`}
        >
          <div>
            <span className="block uppercase tracking-wide text-[#475569] text-[8px] font-semibold">
              Challan / Voucher No.
            </span>
            <strong className="font-mono tabular-nums text-[#16324F] whitespace-nowrap block">
              {challan.referenceNumber}
            </strong>
          </div>
          <div>
            <span className="block uppercase tracking-wide text-[#475569] text-[8px] font-semibold">
              Semester / Term
            </span>
            <strong className="font-mono text-[#16324F] whitespace-nowrap block">{termLabel}</strong>
          </div>
          <div>
            <span className="block uppercase tracking-wide text-[#475569] text-[8px] font-semibold">
              Issue Date
            </span>
            <strong className="font-mono tabular-nums text-[#172B3A] whitespace-nowrap block">{issueDate}</strong>
          </div>
          <div>
            <span className="block uppercase tracking-wide text-[#475569] text-[8px] font-semibold">
              Due Date
            </span>
            <strong className="font-mono tabular-nums text-[#7A3408] whitespace-nowrap block">{dueDate}</strong>
          </div>
        </div>

        {/* Student Information */}
        <div
          className={`border border-[#CBD5E1] rounded-[3px] space-y-1 ${
            single ? 'p-2.5 text-[11px]' : 'p-1.5 text-[9px]'
          }`}
        >
          <div className="flex items-baseline justify-between gap-2">
            <span className="uppercase tracking-wide text-[#475569] text-[8px] font-semibold shrink-0">
              Student Name
            </span>
            <strong className="text-[#16324F] text-right truncate">
              {challan.studentName || challan.studentId}
            </strong>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="uppercase tracking-wide text-[#475569] text-[8px] font-semibold shrink-0">
              Reg. / Roll No.
            </span>
            <strong className="font-mono tabular-nums text-[#172B3A] text-right whitespace-nowrap">
              {challan.studentNumber || challan.studentId}
            </strong>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="uppercase tracking-wide text-[#475569] text-[8px] font-semibold shrink-0">
              Program / Dept.
            </span>
            <span className="text-[#172B3A] text-right leading-tight">{programText}</span>
          </div>
          {challan.semesterNumber ? (
            <div className="flex items-baseline justify-between gap-2">
              <span className="uppercase tracking-wide text-[#475569] text-[8px] font-semibold shrink-0">
                Standing
              </span>
              <span className="font-mono text-[#172B3A] text-right whitespace-nowrap">
                Semester {challan.semesterNumber}
              </span>
            </div>
          ) : null}
        </div>

        {/* Itemized Fee Table */}
        <table className={`w-full border-collapse ${single ? 'text-[11px]' : 'text-[9px]'}`}>
          <thead>
            <tr className="bg-[#16324F] text-white">
              <th className="border border-[#16324F] text-left uppercase tracking-wide font-semibold px-1.5 py-1 text-[8px] w-12">
                Code
              </th>
              <th className="border border-[#16324F] text-left uppercase tracking-wide font-semibold px-1.5 py-1 text-[8px]">
                Fee Particular
              </th>
              <th className="border border-[#16324F] text-right uppercase tracking-wide font-semibold px-1.5 py-1 text-[8px] w-20">
                Amount
              </th>
            </tr>
          </thead>
          <tbody>
            {challan.feeLines.map((line) => (
              <tr key={line.headCode} className="bg-white">
                <td className="border border-[#CBD5E1] px-1.5 py-1 font-mono text-[#475569] whitespace-nowrap align-top">
                  {line.headCode}
                </td>
                <td className="border border-[#CBD5E1] px-1.5 py-1 text-[#172B3A] leading-tight align-top">
                  {line.title}
                </td>
                <td className="border border-[#CBD5E1] px-1.5 py-1 text-right font-mono tabular-nums text-[#172B3A] whitespace-nowrap align-top">
                  {formatPkrFromPaisa(line.amountPaisa)}
                </td>
              </tr>
            ))}
            {challan.discountPaisa > 0 && (
              <tr className="bg-[#F0F9F4]">
                <td className="border border-[#CBD5E1] px-1.5 py-1 font-mono text-[#0F5132] whitespace-nowrap">
                  DISC
                </td>
                <td className="border border-[#CBD5E1] px-1.5 py-1 text-[#0F5132] leading-tight">
                  Approved Scholarship / Concession
                </td>
                <td className="border border-[#CBD5E1] px-1.5 py-1 text-right font-mono tabular-nums text-[#0F5132] whitespace-nowrap">
                  -{formatPkrFromPaisa(challan.discountPaisa)}
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr className="bg-[#EEF3F7] text-[#16324F] font-bold">
              <td colSpan={2} className="border border-[#CBD5E1] border-t-2 border-t-[#16324F] px-1.5 py-1.5">
                Total Payable
              </td>
              <td
                className={`border border-[#CBD5E1] border-t-2 border-t-[#16324F] px-1.5 py-1.5 text-right font-mono tabular-nums whitespace-nowrap ${
                  single ? 'text-xs' : 'text-[10px]'
                }`}
              >
                {formatPkrFromPaisa(challan.netPayablePaisa)}
              </td>
            </tr>
          </tfoot>
        </table>

        {/* Amount in Words */}
        <div
          className={`bg-[#FFFDF7] border border-dashed border-[#B58A31] rounded-[3px] text-[#172B3A] leading-snug ${
            single ? 'px-2.5 py-1.5 text-[10.5px]' : 'px-1.5 py-1 text-[8.5px]'
          }`}
        >
          <span className="font-bold uppercase tracking-wide text-[#7A3408] mr-1">Amount in Words:</span>
          <strong className="font-semibold text-[#16324F]">{amountToWordsPkr(challan.netPayablePaisa)}</strong>
        </div>

        {/* Payment Verification Details (if reported/reconciled) */}
        {(challan.reportedBank || challan.reportedTransactionRef || challan.reconciliationRef) && (
          <div
            className={`bg-[#E6F2F6]/60 border border-[#256D85]/35 rounded-[3px] text-[#172B3A] leading-snug ${
              single ? 'px-2.5 py-1.5 text-[10px]' : 'px-1.5 py-1 text-[8px]'
            }`}
          >
            <strong className="text-[#154657] block uppercase tracking-wide text-[7.5px]">
              Payment / Reconciliation Record
            </strong>
            {challan.reportedBank && <div>{challan.reportedBank}</div>}
            <div className="font-mono tabular-nums">
              {challan.reconciliationRef
                ? `Recon Ref: ${challan.reconciliationRef}`
                : challan.reportedTransactionRef
                  ? `Txn Ref: ${challan.reportedTransactionRef}`
                  : null}
              {challan.reportedPaymentDate ? ` · ${challan.reportedPaymentDate}` : ''}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Bank + QR/Barcode + Signatures */}
      <div className={single ? 'space-y-2.5 pt-1' : 'space-y-1.5 pt-0.5'}>
        <div
          className={`bg-[#F5F7FA] border border-[#CBD5E1] rounded-[3px] text-[#172B3A] leading-snug ${
            single ? 'p-2.5 text-[10.5px]' : 'p-1.5 text-[8px]'
          }`}
        >
          <div className="font-bold text-[#16324F]">{KIU_DEMO_BANK.bankName}</div>
          <div className="text-[#475569]">{KIU_DEMO_BANK.branch}</div>
          <div>
            <strong>A/C Title:</strong> {KIU_DEMO_BANK.accountTitle}
          </div>
          <div className="font-mono tabular-nums">
            <strong>A/C No:</strong> {KIU_DEMO_BANK.accountNumber}
          </div>
          <div className="font-mono tabular-nums">
            <strong>1Bill ID:</strong> {consumerId}
          </div>
        </div>

        <div
          className={`flex items-center gap-2 border border-[#CBD5E1] rounded-[3px] bg-white ${
            single ? 'p-2' : 'p-1'
          }`}
        >
          <div className="p-0.5 border border-[#CBD5E1] bg-white shrink-0">
            <VerificationQrSvg seed={`${challan.referenceNumber}|${verifyCode}`} size={single ? 56 : 44} />
          </div>
          <div className="flex-1 min-w-0">
            <VerificationBarcodeSvg seed={`${challan.referenceNumber}-${verifyCode}`} />
            <div className="flex items-center justify-between gap-1 font-mono text-[#475569] mt-0.5 text-[7.5px]">
              <span className="whitespace-nowrap">VER: {verifyCode}</span>
              <span className="whitespace-nowrap">SIMULATED</span>
            </div>
          </div>
        </div>

        <div className={`grid grid-cols-2 gap-3 ${single ? 'pt-6' : 'pt-5'}`}>
          <div className="border-t border-[#475569] pt-1 text-center font-semibold text-[#475569] text-[8.5px]">
            Student Signature
          </div>
          <div className="border-t border-[#475569] pt-1 text-center font-semibold text-[#475569] text-[8.5px]">
            Bank Officer / Stamp
          </div>
        </div>

        <p className="text-center text-[#475569] text-[7.5px] leading-tight">
          DEMO CHALLAN · Simulated workflows only — not a live bank payment instrument.
        </p>
      </div>
    </article>
  );
};

const VoucherCutLine: React.FC = () => (
  <div className="relative w-4 shrink-0 flex items-center justify-center select-none" aria-hidden="true">
    <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 border-l border-dashed border-[#64748B]" />
    <span className="absolute top-2 bg-white py-0.5 text-[#475569]">
      <Scissors className="w-3 h-3 rotate-90" />
    </span>
    <span className="absolute bottom-2 bg-white py-0.5 text-[#475569]">
      <Scissors className="w-3 h-3 -rotate-90" />
    </span>
  </div>
);

const VoucherSheetContent: React.FC<{ challan: ChallanVoucherData; mode: VoucherViewMode }> = ({ challan, mode }) => {
  if (mode === 'single') {
    return (
      <div className="kiu-voucher-sheet flex flex-row items-stretch w-full bg-white">
        <VoucherCopyCard challan={challan} copyLabel="Student / Printable Copy" single />
      </div>
    );
  }
  return (
    <div className="kiu-voucher-sheet flex flex-row items-stretch w-full bg-white">
      {COPY_LABELS.map((copy, idx) => (
        <React.Fragment key={copy.key}>
          {idx > 0 && <VoucherCutLine />}
          <VoucherCopyCard challan={challan} copyLabel={copy.label} />
        </React.Fragment>
      ))}
    </div>
  );
};

export const ChallanVoucherModal: React.FC<{
  challan: ChallanVoucherData | null;
  onClose: () => void;
}> = ({ challan, onClose }) => {
  const titleId = useId();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const trapRef = useFocusTrap<HTMLDivElement>(Boolean(challan));

  const [viewMode, setViewMode] = useState<VoucherViewMode>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'single' : 'sheet'
  );
  const [zoom, setZoom] = useState<number>(1);
  const [fitMode, setFitMode] = useState<boolean>(true);
  const [containerWidth, setContainerWidth] = useState<number>(1080);
  const [sheetHeight, setSheetHeight] = useState<number>(0);
  const [printNotice, setPrintNotice] = useState<{
    tone: 'info' | 'warning';
    message: string;
  } | null>(null);

  const isOpen = Boolean(challan);
  const baseWidth = viewMode === 'sheet' ? SHEET_BASE_WIDTH_PX : SINGLE_BASE_WIDTH_PX;

  // Reset mobile-friendly default when a new challan is opened
  useEffect(() => {
    if (!challan) return;
    setViewMode(window.innerWidth < 768 ? 'single' : 'sheet');
    setFitMode(true);
    setPrintNotice(null);
  }, [challan?.id]);

  // Observe preview stage width for responsive fit-to-width scaling
  useEffect(() => {
    if (!isOpen) return;
    const node = stageRef.current;
    if (!node) return;
    const updateWidth = () => {
      const w = node.clientWidth;
      if (w > 0) setContainerWidth(w);
    };
    updateWidth();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateWidth);
      ro.observe(node);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, [isOpen]);

  // Measure natural paper card height so scaled wrapper leaves zero excess whitespace
  useEffect(() => {
    if (!isOpen) return;
    const node = sheetRef.current;
    if (!node) return;
    const measure = () => setSheetHeight(node.offsetHeight);
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(node);
      return () => ro.disconnect();
    }
  }, [isOpen, viewMode, challan?.id]);

  const effectiveZoom = useMemo(() => {
    if (fitMode) {
      const usable = Math.max(260, containerWidth - 36);
      return Math.max(MIN_ZOOM, Math.min(1, Number((usable / baseWidth).toFixed(2))));
    }
    return zoom;
  }, [fitMode, containerWidth, baseWidth, zoom]);

  // Escape closes modal
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  // Activate voucher-only print isolation class + dynamic @page orientation while modal is open
  // (ensures both "Print / Save as PDF" button AND Ctrl+P / Cmd+P print ONLY the voucher)
  useEffect(() => {
    if (!isOpen) return;
    document.body.classList.add('kiu-printing-voucher');

    const styleEl = document.createElement('style');
    styleEl.id = 'kiu-voucher-page-style';
    styleEl.textContent =
      viewMode === 'sheet'
        ? '@media print { @page { size: A4 landscape; margin: 8mm; } }'
        : '@media print { @page { size: A4 portrait; margin: 12mm; } }';
    document.head.appendChild(styleEl);

    return () => {
      document.body.classList.remove('kiu-printing-voucher');
      styleEl.remove();
    };
  }, [isOpen, viewMode]);

  const handleOpenFallback = useCallback(() => {
    if (!challan) return;
    const res = openStandaloneVoucherPrintWindow(challan, viewMode);
    if (res.ok) {
      setPrintNotice({
        tone: 'info',
        message: 'Standalone printable voucher opened in a new tab. If the print dialog does not appear automatically, click "Print / Save as PDF" there.',
      });
    } else if (res.reason === 'popup_blocked') {
      setPrintNotice({
        tone: 'warning',
        message: 'Pop-up blocked by your browser. Allow pop-ups for this site, or click "Download HTML" below to open and print the voucher offline.',
      });
    } else {
      setPrintNotice({
        tone: 'warning',
        message: 'Could not open a new print tab in this browser environment. Please use "Download HTML" to print or save as PDF.',
      });
    }
  }, [challan, viewMode]);

  const handlePrint = useCallback(() => {
    if (!challan) return;
    setPrintNotice(null);
    document.body.classList.add('kiu-printing-voucher');

    const inIframe = (() => {
      try {
        return window.self !== window.top;
      } catch {
        return true;
      }
    })();

    try {
      window.print();
      if (inIframe) {
        setPrintNotice({
          tone: 'info',
          message:
            'Print dialog requested for ONLY the fee voucher. If your preview frame blocks printing, use "Open Print View" or "Download HTML" above.',
        });
      }
    } catch {
      const res = openStandaloneVoucherPrintWindow(challan, viewMode);
      if (!res.ok) {
        setPrintNotice({
          tone: 'warning',
          message:
            res.reason === 'popup_blocked'
              ? 'Direct printing is restricted in this frame and pop-ups are blocked. Click "Download HTML" to open and print the clean voucher.'
              : 'Direct printing is restricted here. Click "Download HTML" to open and print the clean voucher.',
        });
      } else {
        setPrintNotice({
          tone: 'info',
          message: 'Direct printing is restricted inside this frame, so a clean standalone print tab was opened instead.',
        });
      }
    }
  }, [challan, viewMode]);

  const receiptText = useMemo(() => (challan ? buildReceiptText(challan) : ''), [challan]);

  if (!challan) return null;

  const zoomPercent = Math.round(effectiveZoom * 100);
  const statusBadge = getVoucherStatusBadge(challan);

  return (
    <>
      {/* Dedicated body-level print portal — ONLY element visible during @media print */}
      {typeof document !== 'undefined' &&
        createPortal(
          <div id="kiu-voucher-print-portal" className="hidden print:block" aria-hidden="true">
            <VoucherSheetContent challan={challan} mode={viewMode} />
          </div>,
          document.body
        )}

      {/* Interactive On-Screen Preview Modal */}
      <div
        className="no-print print:hidden fixed inset-0 z-50 flex items-center justify-center bg-[#0F1E2E]/75 backdrop-blur-[2px] p-2 sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <div
          ref={trapRef}
          className="w-full max-w-[1220px] max-h-[95vh] bg-[#DCE3EA] border border-[#94A3B8] rounded-xl shadow-2xl flex flex-col overflow-hidden"
        >
          {/* Preview Toolbar */}
          <div className="bg-[#16324F] text-white px-3.5 sm:px-5 py-3 border-b-2 border-[#D5A441] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <KiuEmblem className="w-8 h-8 shrink-0" />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 id={titleId} className="text-sm sm:text-base font-bold leading-tight text-white truncate">
                    Fee Voucher Preview
                  </h3>
                  <span
                    className="text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded border whitespace-nowrap"
                    style={{
                      color: statusBadge.textColor,
                      backgroundColor: statusBadge.bgColor,
                      borderColor: statusBadge.borderColor,
                    }}
                  >
                    {statusBadge.label}
                  </span>
                </div>
                <p className="text-xs text-slate-200 font-mono tabular-nums truncate">
                  {challan.referenceNumber} · {formatVoucherTermLabel(challan.termId)} · {formatPkrFromPaisa(challan.netPayablePaisa)}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* View Toggle: 3-Copy A4 Sheet vs Single Copy */}
              <div
                className="inline-flex items-center bg-[#10253B] border border-white/20 rounded-md p-0.5"
                role="group"
                aria-label="Voucher layout mode"
              >
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('sheet');
                    setFitMode(true);
                  }}
                  aria-pressed={viewMode === 'sheet'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#D5A441] ${
                    viewMode === 'sheet' ? 'bg-white text-[#16324F]' : 'text-slate-200 hover:text-white'
                  }`}
                >
                  <Columns3 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">3-Copy A4 Sheet</span>
                  <span className="sm:hidden">3-Copy</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('single');
                    setFitMode(true);
                  }}
                  aria-pressed={viewMode === 'single'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#D5A441] ${
                    viewMode === 'single' ? 'bg-white text-[#16324F]' : 'text-slate-200 hover:text-white'
                  }`}
                >
                  <Square className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Single Copy</span>
                </button>
              </div>

              {/* Zoom / Fit Controls */}
              <div
                className="hidden md:inline-flex items-center gap-1 bg-[#10253B] border border-white/20 rounded-md px-1 py-0.5"
                role="group"
                aria-label="Preview zoom controls"
              >
                <button
                  type="button"
                  onClick={() => {
                    setFitMode(false);
                    setZoom(Math.max(MIN_ZOOM, Number((effectiveZoom - ZOOM_STEP).toFixed(2))));
                  }}
                  aria-label="Zoom out preview"
                  className="p-1 text-slate-200 hover:text-white rounded focus-visible:outline-2 focus-visible:outline-[#D5A441]"
                >
                  <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <span className="text-xs font-mono tabular-nums text-white w-10 text-center" aria-live="polite">
                  {zoomPercent}%
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setFitMode(false);
                    setZoom(Math.min(MAX_ZOOM, Number((effectiveZoom + ZOOM_STEP).toFixed(2))));
                  }}
                  aria-label="Zoom in preview"
                  className="p-1 text-slate-200 hover:text-white rounded focus-visible:outline-2 focus-visible:outline-[#D5A441]"
                >
                  <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setFitMode(true)}
                  aria-pressed={fitMode}
                  aria-label="Fit voucher to window width"
                  className={`inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold rounded transition-colors ${
                    fitMode ? 'bg-[#256D85] text-white' : 'text-slate-200 hover:text-white'
                  }`}
                >
                  <Maximize2 className="w-3 h-3" aria-hidden="true" />
                  <span>Fit</span>
                </button>
              </div>

              {/* Primary Print / Save as PDF */}
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-[#16324F] bg-[#D5A441] hover:bg-[#E2B657] rounded-md transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <Printer className="w-4 h-4" aria-hidden="true" />
                <span>Print / Save as PDF</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close fee voucher preview"
                className="p-2 text-slate-200 hover:text-white hover:bg-white/10 rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-[#D5A441]"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Secondary Utility Strip */}
          <div className="bg-[#EEF3F7] border-b border-[#CBD5E1] px-3.5 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-[#172B3A] shrink-0">
            <span className="text-[#475569]">
              Print layout:{' '}
              <strong className="text-[#16324F]">
                {viewMode === 'sheet' ? 'A4 Landscape (3 copies with cut lines)' : 'A4 Portrait (Single copy)'}
              </strong>
              {' · '}Demo Challan (simulated only)
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleOpenFallback}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#16324F] bg-white border border-[#CBD5E1] rounded hover:bg-[#F5F7FA] whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Open Print View</span>
              </button>
              <button
                type="button"
                onClick={() => downloadStandaloneVoucherHtml(challan, viewMode)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#16324F] bg-white border border-[#CBD5E1] rounded hover:bg-[#F5F7FA] whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download HTML</span>
              </button>
              <a
                href={`data:text/plain;charset=utf-8,${encodeURIComponent(receiptText)}`}
                download={`${challan.referenceNumber}-demo-receipt.txt`}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#16324F] bg-white border border-[#CBD5E1] rounded hover:bg-[#F5F7FA] whitespace-nowrap"
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Receipt (.txt)</span>
              </a>
            </div>
          </div>

          {/* Inline Print Fallback / Pop-up Blocked Notice */}
          {printNotice && (
            <div
              role={printNotice.tone === 'warning' ? 'alert' : 'status'}
              className={`px-4 py-2.5 border-b flex items-center justify-between gap-3 text-xs shrink-0 ${
                printNotice.tone === 'warning'
                  ? 'bg-[#FEF3DC] border-[#D5A441] text-[#7A3408]'
                  : 'bg-[#E6F2F6] border-[#256D85]/40 text-[#154657]'
              }`}
            >
              <div className="flex items-start gap-2">
                {printNotice.tone === 'warning' && (
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#92400E]" aria-hidden="true" />
                )}
                <span className="font-medium leading-relaxed">{printNotice.message}</span>
              </div>
              <button
                type="button"
                onClick={() => setPrintNotice(null)}
                aria-label="Dismiss print notice"
                className="p-1 rounded hover:bg-black/5 shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* Paper Document Preview Stage */}
          <div ref={stageRef} className="flex-1 overflow-auto p-3 sm:p-5">
            <div
              className="mx-auto relative"
              style={{
                width: `${Math.ceil(baseWidth * effectiveZoom)}px`,
                height: sheetHeight > 0 ? `${Math.ceil(sheetHeight * effectiveZoom)}px` : undefined,
              }}
            >
              <div
                ref={sheetRef}
                className="bg-white border border-[#CBD5E1] shadow-[0_14px_38px_rgba(16,38,61,0.22)] p-2.5 sm:p-3 rounded-[3px]"
                style={{
                  width: `${baseWidth}px`,
                  transform: `scale(${effectiveZoom})`,
                  transformOrigin: 'top left',
                }}
              >
                <VoucherSheetContent challan={challan} mode={viewMode} />
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};
