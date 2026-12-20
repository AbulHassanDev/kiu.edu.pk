import { formatPkrFromPaisa } from '../../shared/calculations';
import type { Challan } from '../../shared/types';

export interface ChallanVoucherData extends Challan {
  studentName?: string;
  studentNumber?: string;
  programTitle?: string;
  programCode?: string;
  departmentName?: string;
  campusName?: string;
  campusLocation?: string;
  semesterNumber?: number;
}

export type VoucherViewMode = 'sheet' | 'single';

export interface VoucherStatusBadge {
  label: string;
  textColor: string;
  bgColor: string;
  borderColor: string;
}

const CAMPUS_LOOKUP: Record<string, { name: string; location: string }> = {
  'CMP-GILGIT': { name: 'Main Campus Gilgit', location: 'University Road, Gilgit, GB' },
  'CMP-HUNZA': { name: 'KIU Hunza Campus', location: 'Karimabad, Hunza, GB' },
  'CMP-GHIZER': { name: 'KIU Ghizer Campus', location: 'Gahkuch, Ghizer, GB' },
  'CMP-DIAMER': { name: 'KIU Diamer Campus', location: 'Chilas, Diamer, GB' },
};

const DEPARTMENT_LOOKUP: Record<string, string> = {
  'DEPT-CS': 'Computer Science',
  'DEPT-SE': 'Software Engineering',
  'DEPT-BBA': 'Business Administration',
  'DEPT-MATH': 'Mathematics',
  'DEPT-ENV': 'Environmental Sciences',
};

const PROGRAM_LOOKUP: Record<string, { code: string; title: string }> = {
  'PRG-BSCS': { code: 'BS-CS', title: 'BS Computer Science' },
  'PRG-BSSE': { code: 'BS-SE', title: 'BS Software Engineering' },
  'PRG-BBA': { code: 'BBA', title: 'Bachelor of Business Administration' },
  'PRG-BSMATH': { code: 'BS-MATH', title: 'BS Mathematics' },
  'PRG-BSENV': { code: 'BS-ENV', title: 'BS Environmental Sciences' },
};

export const KIU_DEMO_BANK = {
  bankName: 'National Bank of Pakistan (NBP)',
  branch: 'Main Branch Gilgit (Code: 0412)',
  accountTitle: 'Karakoram International University — Fee Collection (Demo)',
  accountNumber: 'DEMO-PK-0042-0010-2948-11',
  consumerPrefix: 'KIU1BILL',
};

export function resolveCampusInfo(campusId?: string): { name: string; location: string } {
  if (campusId && CAMPUS_LOOKUP[campusId]) return CAMPUS_LOOKUP[campusId];
  return CAMPUS_LOOKUP['CMP-GILGIT'];
}

export function resolveDepartmentName(departmentId?: string): string | undefined {
  if (!departmentId) return undefined;
  return DEPARTMENT_LOOKUP[departmentId] || departmentId;
}

export function resolveProgramInfo(programId?: string): { code: string; title: string } | undefined {
  if (!programId) return undefined;
  return PROGRAM_LOOKUP[programId] || { code: programId, title: programId };
}

export function formatVoucherTermLabel(termId: string): string {
  if (termId === 'TERM-2026-FALL') return 'FALL-2026';
  if (termId === 'TERM-2026-SPRING') return 'SPRING-2026';
  const match = /^TERM-(\d{4})-([A-Z]+)$/i.exec(termId);
  if (match) return `${match[2].toUpperCase()}-${match[1]}`;
  return termId;
}

export function formatShortDate(isoOrDate?: string): string {
  if (!isoOrDate) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoOrDate);
  if (match) return `${match[1]}-${match[2]}-${match[3]}`;
  const d = new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return isoOrDate;
  return d.toISOString().slice(0, 10);
}

export function getVoucherStatusBadge(challan: Pick<Challan, 'paymentState' | 'dueDate'>): VoucherStatusBadge {
  if (challan.paymentState === 'Cleared' || challan.paymentState === 'Reconciled') {
    return { label: 'Paid', textColor: '#0F5132', bgColor: '#E6F4EC', borderColor: '#14724E' };
  }
  if (challan.paymentState === 'Payment reported') {
    return { label: 'Pending Verification', textColor: '#154657', bgColor: '#E6F2F6', borderColor: '#256D85' };
  }
  if (challan.paymentState === 'Exception') {
    return { label: 'Exception', textColor: '#921E18', bgColor: '#FCEBE9', borderColor: '#C0392B' };
  }
  if (challan.paymentState === 'Refunded') {
    return { label: 'Refunded', textColor: '#334155', bgColor: '#EEF2F6', borderColor: '#64748B' };
  }
  const due = formatShortDate(challan.dueDate);
  const today = new Date().toISOString().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(due) && due < today) {
    return { label: 'Overdue', textColor: '#921E18', bgColor: '#FCEBE9', borderColor: '#C0392B' };
  }
  return { label: 'Unpaid', textColor: '#7A3408', bgColor: '#FEF3DC', borderColor: '#92400E' };
}

const ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function threeDigitsToWords(n: number): string {
  const parts: string[] = [];
  const hundreds = Math.floor(n / 100);
  const rest = n % 100;
  if (hundreds > 0) parts.push(`${ONES[hundreds]} Hundred`);
  if (rest > 0) {
    if (rest < 20) {
      parts.push(ONES[rest]);
    } else {
      const t = Math.floor(rest / 10);
      const o = rest % 10;
      parts.push(o > 0 ? `${TENS[t]}-${ONES[o]}` : TENS[t]);
    }
  }
  return parts.join(' ');
}

function integerToWords(num: number): string {
  if (num === 0) return 'Zero';
  const scales: Array<{ value: number; name: string }> = [
    { value: 1_000_000_000, name: 'Billion' },
    { value: 1_000_000, name: 'Million' },
    { value: 1_000, name: 'Thousand' },
  ];
  let rem = num;
  const parts: string[] = [];
  for (const s of scales) {
    if (rem >= s.value) {
      const chunk = Math.floor(rem / s.value);
      rem %= s.value;
      parts.push(`${threeDigitsToWords(chunk)} ${s.name}`);
    }
  }
  if (rem > 0) parts.push(threeDigitsToWords(rem));
  return parts.join(' ');
}

/**
 * Converts integer paisa into formal university bank-challan wording.
 */
export function amountToWordsPkr(paisa: number): string {
  const absPaisa = Math.max(0, Math.round(paisa));
  const rupees = Math.floor(absPaisa / 100);
  const remPaisa = absPaisa % 100;
  const rupeeWords = `Rupees ${integerToWords(rupees)}`;
  if (remPaisa > 0) {
    return `${rupeeWords} and ${integerToWords(remPaisa)} Paisa Only`;
  }
  return `${rupeeWords} Only`;
}

export function buildConsumerId(referenceNumber: string): string {
  const digits = referenceNumber.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(-10);
  return `${KIU_DEMO_BANK.consumerPrefix}-${digits}`;
}

export function computeVerificationCode(challan: Pick<Challan, 'referenceNumber' | 'netPayablePaisa' | 'studentId'>): string {
  const input = `${challan.referenceNumber}|${challan.netPayablePaisa}|${challan.studentId}`;
  let h1 = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h1 ^= input.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return (h1 >>> 0).toString(16).toUpperCase().padStart(8, '0');
}

function createSeededRng(seedStr: string): () => number {
  let state = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    state ^= seedStr.charCodeAt(i);
    state = Math.imul(state, 16777619);
  }
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic 21x21 QR-style verification matrix with authentic finder/timing patterns.
 * Pure inline vector — zero external network requests or dependencies.
 */
export function buildQrMatrix(seed: string, size = 21): boolean[][] {
  const grid: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));
  const reserved: boolean[][] = Array.from({ length: size }, () => Array(size).fill(false));

  const placeFinder = (row: number, col: number) => {
    for (let r = -1; r <= 7; r++) {
      for (let c = -1; c <= 7; c++) {
        const rr = row + r;
        const cc = col + c;
        if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
        reserved[rr][cc] = true;
        const inBorder = r >= 0 && r <= 6 && c >= 0 && c <= 6;
        const isEdge = r === 0 || r === 6 || c === 0 || c === 6;
        const isCore = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        grid[rr][cc] = inBorder && (isEdge || isCore);
      }
    }
  };

  placeFinder(0, 0);
  placeFinder(0, size - 7);
  placeFinder(size - 7, 0);

  for (let i = 8; i < size - 8; i++) {
    reserved[6][i] = true;
    grid[6][i] = i % 2 === 0;
    reserved[i][6] = true;
    grid[i][6] = i % 2 === 0;
  }

  const rng = createSeededRng(seed);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!reserved[r][c]) {
        grid[r][c] = rng() > 0.48;
      }
    }
  }
  return grid;
}

export function buildBarcodeBars(seed: string): Array<{ x: number; w: number }> {
  const bars: Array<{ x: number; w: number }> = [];
  let x = 2;
  // Start guard
  bars.push({ x, w: 2 });
  x += 3;
  bars.push({ x, w: 1 });
  x += 3;

  for (let i = 0; i < seed.length; i++) {
    const code = seed.charCodeAt(i);
    for (let bit = 0; bit < 4; bit++) {
      const val = (code >> (bit * 2)) & 0x3;
      const w = val === 0 ? 1 : val === 1 ? 2 : val === 2 ? 1.5 : 2.5;
      bars.push({ x, w });
      x += w + ((code + bit) % 2 === 0 ? 1.5 : 2.5);
    }
  }

  // End guard
  bars.push({ x, w: 2 });
  x += 3;
  bars.push({ x, w: 1 });
  return bars;
}

export function buildReceiptText(challan: ChallanVoucherData): string {
  const campus = resolveCampusInfo();
  return [
    'KARAKORAM INTERNATIONAL UNIVERSITY (KIU) — FEE CHALLAN VOUCHER',
    'NOTICE: SIMULATED DEMO RECEIPT — NOT A LIVE BANK PAYMENT',
    '==================================================================',
    `Challan Reference : ${challan.referenceNumber}`,
    `Semester / Term   : ${formatVoucherTermLabel(challan.termId)}`,
    `Campus            : ${challan.campusName || campus.name}`,
    `Student           : ${challan.studentNumber || challan.studentId}${challan.studentName ? ` (${challan.studentName})` : ''}`,
    ...(challan.programTitle ? [`Program           : ${challan.programTitle}`] : []),
    ...(challan.departmentName ? [`Department        : ${challan.departmentName}`] : []),
    `Issue Date        : ${formatShortDate(challan.createdAt)}`,
    `Due Date          : ${formatShortDate(challan.dueDate)}`,
    `Payment Status    : ${getVoucherStatusBadge(challan).label} (${challan.paymentState})`,
    `Bank              : ${KIU_DEMO_BANK.bankName} — ${KIU_DEMO_BANK.branch}`,
    `Account No.       : ${KIU_DEMO_BANK.accountNumber}`,
    `1Bill Consumer ID : ${buildConsumerId(challan.referenceNumber)}`,
    ...(challan.reportedBank ? [`Reported Bank     : ${challan.reportedBank}`] : []),
    ...(challan.reportedTransactionRef ? [`Transaction Ref   : ${challan.reportedTransactionRef}`] : []),
    ...(challan.reportedPaymentDate ? [`Payment Date      : ${challan.reportedPaymentDate}`] : []),
    ...(challan.reconciliationRef ? [`Reconciliation Ref: ${challan.reconciliationRef}`] : []),
    '------------------------------------------------------------------',
    ...challan.feeLines.map((l) => `${l.headCode.padEnd(10)} ${l.title.padEnd(36)} ${formatPkrFromPaisa(l.amountPaisa)}`),
    ...(challan.discountPaisa > 0 ? [`CONCESSION Approved Scholarship / Discount      -${formatPkrFromPaisa(challan.discountPaisa)}`] : []),
    '------------------------------------------------------------------',
    `TOTAL PAYABLE     : ${formatPkrFromPaisa(challan.netPayablePaisa)}`,
    `Amount in Words   : ${amountToWordsPkr(challan.netPayablePaisa)}`,
    `Verification Code : ${computeVerificationCode(challan)}`,
  ].join('\n');
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInlineQrSvg(seed: string, px = 52): string {
  const matrix = buildQrMatrix(seed, 21);
  const rects: string[] = [];
  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix[r].length; c++) {
      if (matrix[r][c]) {
        rects.push(`<rect x="${c}" y="${r}" width="1" height="1" fill="#16324F"/>`);
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 21 21" width="${px}" height="${px}" shape-rendering="crispEdges" role="img" aria-label="Challan verification QR">${rects.join('')}</svg>`;
}

function renderInlineBarcodeSvg(seed: string): string {
  const bars = buildBarcodeBars(seed);
  const totalWidth = bars.length > 0 ? bars[bars.length - 1].x + bars[bars.length - 1].w + 2 : 120;
  const rects = bars.map((b) => `<rect x="${b.x}" y="0" width="${b.w}" height="24" fill="#16324F"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} 24" preserveAspectRatio="none" style="width:100%;height:24px;display:block;" shape-rendering="crispEdges" aria-hidden="true">${rects}</svg>`;
}

const KIU_EMBLEM_SVG = `<svg viewBox="0 0 64 64" width="32" height="32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><rect width="64" height="64" rx="10" fill="#16324F"/><rect x="4" y="4" width="56" height="56" rx="8" stroke="#D5A441" stroke-width="2"/><path d="M15 43L27 22L34 33L41 19L49 43H15Z" fill="#256D85" stroke="#FFFFFF" stroke-width="2.2" stroke-linejoin="round"/><path d="M13 48H51" stroke="#D5A441" stroke-width="3" stroke-linecap="round"/></svg>`;

const SCISSOR_SVG = `<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="#64748B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><line x1="20" y1="4" x2="8.12" y2="15.88"/><line x1="14.47" y1="14.48" x2="20" y2="20"/><line x1="8.12" y1="8.12" x2="12" y2="12"/></svg>`;

const COPY_TITLES = [
  { key: 'bank', label: 'Bank Copy' },
  { key: 'finance', label: 'University / Finance Copy' },
  { key: 'student', label: 'Student Copy' },
] as const;

function renderCopyHtml(challan: ChallanVoucherData, copyLabel: string, single: boolean): string {
  const status = getVoucherStatusBadge(challan);
  const campusName = challan.campusName || 'Main Campus Gilgit';
  const campusLocation = challan.campusLocation || 'University Road, Gilgit, GB';
  const termLabel = formatVoucherTermLabel(challan.termId);
  const issueDate = formatShortDate(challan.createdAt);
  const dueDate = formatShortDate(challan.dueDate);
  const consumerId = buildConsumerId(challan.referenceNumber);
  const verifyCode = computeVerificationCode(challan);
  const programText = [challan.programTitle || challan.programCode, challan.departmentName].filter(Boolean).join(' · ') || '—';
  const feeRows = challan.feeLines
    .map(
      (line) => `
      <tr>
        <td class="code">${escapeHtml(line.headCode)}</td>
        <td>${escapeHtml(line.title)}</td>
        <td class="amt">${escapeHtml(formatPkrFromPaisa(line.amountPaisa))}</td>
      </tr>`
    )
    .join('');
  const discountRow =
    challan.discountPaisa > 0
      ? `<tr class="disc">
          <td class="code">DISC</td>
          <td>Approved Scholarship / Concession</td>
          <td class="amt">-${escapeHtml(formatPkrFromPaisa(challan.discountPaisa))}</td>
        </tr>`
      : '';

  return `
    <article class="copy ${single ? 'copy-single' : ''}">
      <div class="copy-top">
        <span class="copy-tag">${escapeHtml(copyLabel)}</span>
        <span class="status-badge" style="color:${status.textColor};background:${status.bgColor};border-color:${status.borderColor};">${escapeHtml(status.label)}</span>
      </div>

      <header class="uni-head">
        ${KIU_EMBLEM_SVG}
        <div class="uni-text">
          <div class="uni-name">Karakoram International University</div>
          <div class="uni-campus">${escapeHtml(campusName)} · ${escapeHtml(campusLocation)}</div>
        </div>
      </header>
      <div class="gold-rule"></div>

      <div class="meta-grid">
        <div><span class="lbl">Challan / Voucher No.</span><strong class="mono">${escapeHtml(challan.referenceNumber)}</strong></div>
        <div><span class="lbl">Semester</span><strong class="mono">${escapeHtml(termLabel)}</strong></div>
        <div><span class="lbl">Issue Date</span><strong class="mono">${escapeHtml(issueDate)}</strong></div>
        <div><span class="lbl">Due Date</span><strong class="mono due">${escapeHtml(dueDate)}</strong></div>
      </div>

      <div class="student-box">
        <div class="stu-row"><span class="lbl">Student Name</span><strong>${escapeHtml(challan.studentName || challan.studentId)}</strong></div>
        <div class="stu-row"><span class="lbl">Reg. / Roll No.</span><strong class="mono">${escapeHtml(challan.studentNumber || challan.studentId)}</strong></div>
        <div class="stu-row"><span class="lbl">Program / Dept.</span><span>${escapeHtml(programText)}</span></div>
        ${challan.semesterNumber ? `<div class="stu-row"><span class="lbl">Current Semester</span><span class="mono">Semester ${challan.semesterNumber}</span></div>` : ''}
      </div>

      <table class="fee-table">
        <thead>
          <tr>
            <th style="width:52px;">Code</th>
            <th>Fee Particular</th>
            <th class="amt" style="width:86px;">Amount</th>
          </tr>
        </thead>
        <tbody>
          ${feeRows}
          ${discountRow}
        </tbody>
        <tfoot>
          <tr>
            <td colspan="2">Total Payable</td>
            <td class="amt">${escapeHtml(formatPkrFromPaisa(challan.netPayablePaisa))}</td>
          </tr>
        </tfoot>
      </table>

      <div class="words-box">
        <span class="lbl">Amount in Words:</span>
        <strong>${escapeHtml(amountToWordsPkr(challan.netPayablePaisa))}</strong>
      </div>

      <div class="bank-box">
        <div class="bank-title">${escapeHtml(KIU_DEMO_BANK.bankName)}</div>
        <div>${escapeHtml(KIU_DEMO_BANK.branch)}</div>
        <div><strong>A/C Title:</strong> ${escapeHtml(KIU_DEMO_BANK.accountTitle)}</div>
        <div class="mono"><strong>A/C No:</strong> ${escapeHtml(KIU_DEMO_BANK.accountNumber)}</div>
        <div class="mono"><strong>1Bill / Consumer ID:</strong> ${escapeHtml(consumerId)}</div>
      </div>

      <div class="verify-row">
        <div class="qr-frame">${renderInlineQrSvg(`${challan.referenceNumber}|${verifyCode}`, single ? 60 : 48)}</div>
        <div class="barcode-col">
          ${renderInlineBarcodeSvg(`${challan.referenceNumber}-${verifyCode}`)}
          <div class="verify-meta mono">
            <span>VER: ${escapeHtml(verifyCode)}</span>
            <span>SIMULATED DEMO</span>
          </div>
        </div>
      </div>

      <div class="sig-row">
        <div class="sig-box"><span>Student Signature</span></div>
        <div class="sig-box"><span>Bank Officer / Stamp</span></div>
      </div>

      <p class="demo-foot">DEMO CHALLAN · Simulated workflows only — not a live bank payment instrument.</p>
    </article>
  `;
}

/**
 * Generates a self-contained HTML5 printable voucher document with inline CSS.
 */
export function buildStandaloneVoucherHtml(
  challan: ChallanVoucherData,
  mode: VoucherViewMode,
  options?: { autoPrint?: boolean }
): string {
  const isSingle = mode === 'single';
  const copiesHtml = isSingle
    ? renderCopyHtml(challan, 'Student / Printable Copy', true)
    : COPY_TITLES.map((copy, idx) => {
        const divider = idx > 0 ? `<div class="cut-line"><span class="scissor top">${SCISSOR_SVG}</span><span class="scissor bot">${SCISSOR_SVG}</span></div>` : '';
        return `${divider}${renderCopyHtml(challan, copy.label, false)}`;
      }).join('');

  const autoPrintScript = options?.autoPrint
    ? `<script>window.addEventListener('load',function(){setTimeout(function(){try{window.focus();window.print();}catch(e){}},350);});</script>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>KIU Fee Challan — ${escapeHtml(challan.referenceNumber)}</title>
  <style>
    @page { size: ${isSingle ? 'A4 portrait' : 'A4 landscape'}; margin: ${isSingle ? '12mm' : '8mm'}; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body { margin: 0; padding: 0; background: #DCE3EA; color: #172B3A; font-family: "Public Sans", "Segoe UI", Arial, sans-serif; font-size: 11px; line-height: 1.35; }
    .toolbar { position: sticky; top: 0; z-index: 10; background: #16324F; color: #fff; padding: 10px 16px; display: flex; align-items: center; justify-content: space-between; gap: 12px; border-bottom: 2px solid #D5A441; }
    .toolbar strong { font-size: 13px; }
    .toolbar button { background: #D5A441; color: #16324F; border: 0; padding: 7px 14px; border-radius: 5px; font-weight: 700; cursor: pointer; font-size: 12px; }
    .stage { padding: 16px; display: flex; justify-content: center; }
    .sheet { background: #fff; border: 1px solid #CBD5E1; box-shadow: 0 12px 32px rgba(16,38,61,0.18); display: flex; flex-direction: row; align-items: stretch; width: ${isSingle ? '118mm' : '278mm'}; max-width: 100%; padding: 8px; }
    .copy { flex: 1 1 0; min-width: 0; border: 1px solid #94A3B8; padding: 9px 10px; display: flex; flex-direction: column; gap: 6px; break-inside: avoid; page-break-inside: avoid; background: #fff; }
    .copy-single { padding: 14px 16px; gap: 9px; font-size: 12px; }
    .cut-line { width: 14px; position: relative; display: flex; align-items: center; justify-content: center; flex: 0 0 14px; }
    .cut-line::before { content: ""; position: absolute; top: 0; bottom: 0; left: 50%; border-left: 1.5px dashed #64748B; }
    .scissor { position: absolute; background: #fff; padding: 2px 0; line-height: 0; }
    .scissor.top { top: 8px; }
    .scissor.bot { bottom: 8px; }
    .copy-top { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
    .copy-tag { font-size: 9px; font-weight: 800; letter-spacing: 0.06em; text-transform: uppercase; color: #16324F; background: #EEF3F7; border: 1px solid #CBD5E1; padding: 2px 6px; border-radius: 3px; }
    .status-badge { font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.04em; border: 1px solid; padding: 2px 6px; border-radius: 3px; white-space: nowrap; }
    .uni-head { display: flex; align-items: center; gap: 7px; }
    .uni-name { font-size: 12px; font-weight: 800; color: #16324F; line-height: 1.15; }
    .uni-campus { font-size: 9px; color: #475569; margin-top: 1px; }
    .gold-rule { height: 2px; background: linear-gradient(90deg, #16324F 0%, #256D85 65%, #D5A441 100%); }
    .mono { font-family: "IBM Plex Mono", "Consolas", monospace; font-variant-numeric: tabular-nums; }
    .meta-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 8px; background: #F5F7FA; border: 1px solid #CBD5E1; padding: 5px 7px; border-radius: 3px; font-size: 9.5px; }
    .meta-grid strong { display: block; color: #16324F; font-size: 9.5px; white-space: nowrap; }
    .meta-grid .due { color: #92400E; }
    .lbl { color: #475569; font-size: 8.5px; display: block; text-transform: uppercase; letter-spacing: 0.03em; }
    .student-box { border: 1px solid #CBD5E1; border-radius: 3px; padding: 5px 7px; display: flex; flex-direction: column; gap: 3px; font-size: 9.5px; }
    .stu-row { display: flex; justify-content: space-between; gap: 8px; align-items: baseline; }
    .stu-row .lbl { display: inline; flex-shrink: 0; }
    .stu-row strong, .stu-row > span:last-child { text-align: right; color: #172B3A; }
    .fee-table { width: 100%; border-collapse: collapse; font-size: 9.5px; }
    .fee-table th, .fee-table td { border: 1px solid #CBD5E1; padding: 4px 5px; text-align: left; vertical-align: top; }
    .fee-table thead th { background: #16324F; color: #fff; font-size: 8.5px; text-transform: uppercase; letter-spacing: 0.04em; }
    .fee-table td.code { font-family: "IBM Plex Mono", monospace; font-size: 8.5px; color: #475569; white-space: nowrap; }
    .fee-table th.amt, .fee-table td.amt { text-align: right; font-family: "IBM Plex Mono", monospace; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .fee-table tr.disc td { color: #0F5132; background: #F0F9F4; }
    .fee-table tfoot td { background: #EEF3F7; color: #16324F; font-weight: 800; font-size: 10.5px; border-top: 2px solid #16324F; }
    .words-box { background: #FFFDF7; border: 1px dashed #B58A31; border-radius: 3px; padding: 4px 6px; font-size: 9px; color: #172B3A; }
    .words-box .lbl { display: inline; margin-right: 4px; color: #7A3408; font-weight: 700; }
    .bank-box { background: #F5F7FA; border: 1px solid #CBD5E1; border-radius: 3px; padding: 5px 7px; font-size: 8.5px; color: #172B3A; line-height: 1.4; }
    .bank-title { font-weight: 800; color: #16324F; font-size: 9.5px; }
    .verify-row { display: flex; align-items: center; gap: 7px; border: 1px solid #CBD5E1; border-radius: 3px; padding: 4px 6px; margin-top: auto; }
    .qr-frame { padding: 2px; border: 1px solid #CBD5E1; background: #fff; flex-shrink: 0; line-height: 0; }
    .barcode-col { flex: 1; min-width: 0; }
    .verify-meta { display: flex; justify-content: space-between; font-size: 7.5px; color: #475569; margin-top: 2px; }
    .sig-row { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; padding-top: 20px; }
    .sig-box { border-top: 1px solid #475569; text-align: center; padding-top: 3px; font-size: 8.5px; color: #475569; font-weight: 600; }
    .demo-foot { margin: 0; text-align: center; font-size: 7.5px; color: #64748B; }
    @media print {
      html, body { background: #fff !important; }
      .toolbar { display: none !important; }
      .stage { padding: 0 !important; display: block !important; }
      .sheet { border: 0 !important; box-shadow: none !important; width: 100% !important; padding: 0 !important; }
      .copy { break-inside: avoid; page-break-inside: avoid; }
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <strong>Karakoram International University — Fee Voucher ${escapeHtml(challan.referenceNumber)}</strong>
    <button type="button" onclick="window.print()">Print / Save as PDF</button>
  </div>
  <div class="stage">
    <div class="sheet">${copiesHtml}</div>
  </div>
  ${autoPrintScript}
</body>
</html>`;
}

/**
 * Triggers a Blob download of the clean standalone printable HTML voucher.
 * Works reliably inside sandboxed iframes without pop-up restrictions.
 */
export function downloadStandaloneVoucherHtml(challan: ChallanVoucherData, mode: VoucherViewMode): void {
  const html = buildStandaloneVoucherHtml(challan, mode, { autoPrint: false });
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${challan.referenceNumber}-kiu-voucher-${mode === 'sheet' ? '3copy-A4' : 'single'}.html`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/**
 * Fallback printer: opens the clean inline-styled voucher HTML in a new tab/window
 * where the document self-triggers window.print(). Handles pop-up blockers gracefully.
 */
export function openStandaloneVoucherPrintWindow(
  challan: ChallanVoucherData,
  mode: VoucherViewMode
): { ok: true } | { ok: false; reason: 'popup_blocked' | 'error' } {
  try {
    const html = buildStandaloneVoucherHtml(challan, mode, { autoPrint: true });
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const popup = window.open(url, '_blank');
    if (!popup) {
      URL.revokeObjectURL(url);
      return { ok: false, reason: 'popup_blocked' };
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    return { ok: true };
  } catch {
    return { ok: false, reason: 'error' };
  }
}
