import React, { useEffect, useId, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, FileText, Search, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { formatPkrFromPaisa } from '../../shared/calculations';
import type {
  AcademicTerm,
  AuditEvent,
  Campus,
  Challan,
  Department,
  DomainEventRecord,
  ExecutiveKpiDrilldown,
  FacultyUnit,
  FeeAccount,
  FeeHead,
  KpiSnapshot,
  ReconciliationRecord,
  RoleAssignment,
  SupportTicket,
  User,
} from '../../shared/types';
import { ApiClientError, apiRequest } from '../apiClient';
import { useAuth } from '../AuthContext';
import { AppShell } from '../components/AppShell';
import {
  ChallanVoucherModal,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  KpiCard,
  LoadingRows,
  StatusLabel,
  SuccessBanner,
} from '../components/UiPrimitives';
import { useDebouncedValue } from '../hooks/useDebouncedValue';

interface FinanceOverviewResponse {
  simulatedBanner: string;
  feeHeads: FeeHead[];
  feeAccounts: Array<FeeAccount & { studentName: string; studentNumber: string }>;
  challans: Array<Challan & { studentName: string; studentNumber: string }>;
  reconciliationRecords: ReconciliationRecord[];
  terms: AcademicTerm[];
  studentProfiles: Array<{
    id: string;
    userId: string;
    studentNumber: string;
    displayName: string;
    departmentId: string;
    departmentName: string;
    programId: string;
    programCode: string;
    programTitle: string;
    currentSemester: number;
    cgpa: number;
    enrolledCoursesCount: number;
    clearanceStatus: 'Cleared' | 'Pending' | 'Blocked';
    status: string;
  }>;
}

type ChallanFilterStatus = 'All' | 'Issued' | 'Cleared' | 'Exception';
type LifecycleFilterStatus = 'All' | 'Active' | 'Probation' | 'Fee Cleared' | 'Fee Pending';

export const FinanceWorkspacePage: React.FC<{ initialView?: 'challans' | 'reconciliation' | 'lifecycle' }> = ({
  initialView = 'challans',
}) => {
  const queryClient = useQueryClient();
  const [targetStudentUserId, setTargetStudentUserId] = useState('USR-STU-002');
  const [includeShuttle, setIncludeShuttle] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const debouncedSearch = useDebouncedValue(searchInput, 250);
  const [statusFilter, setStatusFilter] = useState<ChallanFilterStatus>('All');
  const [lifecycleSearch, setLifecycleSearch] = useState('');
  const debouncedLifecycleSearch = useDebouncedValue(lifecycleSearch, 200);
  const [lifecycleStatusFilter, setLifecycleStatusFilter] = useState<LifecycleFilterStatus>('All');
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedVoucher, setSelectedVoucher] = useState<(Challan & { studentName?: string; studentNumber?: string }) | null>(null);

  const [duplicateConfirm, setDuplicateConfirm] = useState<{
    studentUserId: string;
    includeOptionalShuttle: boolean;
    existingRef: string;
    existingState: string;
    existingAmountPaisa: number;
  } | null>(null);

  const [exceptionConfirm, setExceptionConfirm] = useState<{
    challanId: string;
    referenceNumber: string;
    netPayablePaisa: number;
  } | null>(null);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['finance-overview'],
    queryFn: () => apiRequest<FinanceOverviewResponse>('/finance/overview'),
  });

  const invalidateFinanceDeps = () => {
    queryClient.invalidateQueries({ queryKey: ['finance-overview'] });
    queryClient.invalidateQueries({ queryKey: ['student-summary'] });
    queryClient.invalidateQueries({ queryKey: ['examinations-overview'] });
    queryClient.invalidateQueries({ queryKey: ['vc-executive'] });
    queryClient.invalidateQueries({ queryKey: ['audit-events'] });
  };

  const generateChallan = useMutation({
    mutationFn: (input: { studentUserId: string; includeOptionalShuttle: boolean; confirmDuplicate?: boolean }) =>
      apiRequest<{ challan: Challan; deduplicated?: boolean }>('/challans', {
        method: 'POST',
        body: {
          targetStudentUserId: input.studentUserId,
          includeOptionalShuttle: input.includeOptionalShuttle,
          confirmDuplicate: input.confirmDuplicate,
        },
      }),
    onSuccess: (res) => {
      setActionError(null);
      setDuplicateConfirm(null);
      setActionNotice(
        res.deduplicated
          ? `Returned existing challan ${res.challan.referenceNumber} without creating a duplicate.`
          : `Issued server-calculated demo challan ${res.challan.referenceNumber} (${formatPkrFromPaisa(res.challan.netPayablePaisa)}).`
      );
      invalidateFinanceDeps();
    },
    onError: (err, vars) => {
      if (err instanceof ApiClientError && err.code === 'DUPLICATE_OPEN_CHALLAN') {
        const existing = (err.details?.existingChallan || {}) as {
          referenceNumber?: string;
          paymentState?: string;
          netPayablePaisa?: number;
        };
        setDuplicateConfirm({
          studentUserId: vars.studentUserId,
          includeOptionalShuttle: vars.includeOptionalShuttle,
          existingRef: existing.referenceNumber || 'Existing Open Challan',
          existingState: existing.paymentState || 'Issued',
          existingAmountPaisa: existing.netPayablePaisa ?? 0,
        });
        return;
      }
      setActionNotice(null);
      setActionError(err instanceof Error ? err.message : 'Unable to generate challan.');
    },
  });

  const reconcileChallan = useMutation({
    mutationFn: (input: { challanId: string; action: 'ReconcileClear' | 'FlagException'; amountPaisa: number; note: string }) =>
      apiRequest<{ challan: Challan }>(`/finance/challans/${input.challanId}/reconcile`, {
        method: 'POST',
        body: {
          action: input.action,
          reportedAmountPaisa: input.amountPaisa,
          note: input.note,
        },
      }),
    onSuccess: (res, vars) => {
      setActionError(null);
      setExceptionConfirm(null);
      setActionNotice(
        vars.action === 'ReconcileClear'
          ? `Challan ${res.challan.referenceNumber} reconciled & cleared. Student fee clearance and exam eligibility updated.`
          : `Challan ${res.challan.referenceNumber} flagged as Exception and logged to audit trail.`
      );
      invalidateFinanceDeps();
    },
    onError: (err) => {
      setActionNotice(null);
      setActionError(err instanceof Error ? err.message : 'Unable to reconcile challan.');
    },
  });

  const filteredChallans = useMemo(() => {
    const all = data?.challans || [];
    const term = debouncedSearch.trim().toLowerCase();
    return all.filter((ch) => {
      if (statusFilter === 'Issued') {
        if (!['Draft', 'Issued', 'Awaiting payment', 'Payment reported'].includes(ch.paymentState)) return false;
      } else if (statusFilter === 'Cleared') {
        if (!['Cleared', 'Reconciled'].includes(ch.paymentState)) return false;
      } else if (statusFilter === 'Exception') {
        if (ch.paymentState !== 'Exception') return false;
      }
      if (!term) return true;
      return (
        ch.referenceNumber.toLowerCase().includes(term) ||
        ch.studentNumber.toLowerCase().includes(term) ||
        ch.studentName.toLowerCase().includes(term)
      );
    });
  }, [data?.challans, debouncedSearch, statusFilter]);

  const filteredStudents = useMemo(() => {
    const all = data?.studentProfiles || [];
    const term = debouncedLifecycleSearch.trim().toLowerCase();
    return all.filter((sp) => {
      if (lifecycleStatusFilter === 'Active' && sp.status !== 'Active') return false;
      if (lifecycleStatusFilter === 'Probation' && sp.status !== 'Probation') return false;
      if (lifecycleStatusFilter === 'Fee Cleared' && sp.clearanceStatus !== 'Cleared') return false;
      if (lifecycleStatusFilter === 'Fee Pending' && sp.clearanceStatus === 'Cleared') return false;
      if (!term) return true;
      return (
        sp.studentNumber.toLowerCase().includes(term) ||
        sp.displayName.toLowerCase().includes(term) ||
        sp.departmentName.toLowerCase().includes(term) ||
        sp.programCode.toLowerCase().includes(term) ||
        sp.programTitle.toLowerCase().includes(term)
      );
    });
  }, [data?.studentProfiles, debouncedLifecycleSearch, lifecycleStatusFilter]);

  return (
    <AppShell
      title={initialView === 'lifecycle' ? 'Registrar & Academic Lifecycle' : 'Finance & Administration'}
      subtitle={
        initialView === 'lifecycle'
          ? 'erp.kiu.edu.pk · Academic terms, student enrollment registry, and fee-standing sync'
          : 'erp.kiu.edu.pk · Fee heads, server-calculated challans, and simulated bank reconciliation'
      }
    >
      <div className="bg-white border border-[#D5A441] rounded-lg p-4 text-sm text-[#172B3A]">
        <strong>SIMULATED PAYMENT WORKFLOW (DEMO ONLY):</strong> No real money is processed, and no live banking gateway is connected. All monetary values are stored strictly in integer minor units (paisa).
      </div>

      {actionNotice && <SuccessBanner message={actionNotice} onDismiss={() => setActionNotice(null)} />}
      {actionError && <ErrorBanner message={actionError} onRetry={() => setActionError(null)} retryLabel="Dismiss" />}

      {isLoading ? (
        <LoadingRows rows={5} />
      ) : error ? (
        <ErrorBanner message="Unable to load finance workspace." onRetry={() => refetch()} />
      ) : data ? (
        <div className="space-y-6">
          {(initialView === 'challans' || initialView === 'reconciliation') && (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-5 bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
                  <h2 className="text-base font-bold text-[#16324F]">Configured Fee Heads (Integer Paisa)</h2>
                  <div className="divide-y divide-[#E2E8F0] text-sm">
                    {data.feeHeads.map((fh) => (
                      <div key={fh.id} className="py-2.5 flex items-center justify-between gap-2">
                        <div>
                          <p className="font-medium text-[#16324F]">{fh.title}</p>
                          <p className="text-xs font-mono text-[#475569]">
                            {fh.code} · {fh.mandatory ? 'Mandatory' : 'Optional'}
                          </p>
                        </div>
                        <span className="font-mono tabular-nums font-semibold">{formatPkrFromPaisa(fh.amountPaisa)}</span>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="lg:col-span-7 bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
                  <h2 className="text-base font-bold text-[#16324F]">Issue Server-Calculated Demo Challan</h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="fin-student-select" className="block text-xs font-medium text-[#475569] mb-1">
                        Target Student
                      </label>
                      <select
                        id="fin-student-select"
                        value={targetStudentUserId}
                        onChange={(e) => setTargetStudentUserId(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
                      >
                        {data.studentProfiles.map((sp) => (
                          <option key={sp.userId} value={sp.userId}>
                            {sp.studentNumber} — {sp.displayName}
                          </option>
                        ))}
                      </select>
                    </div>
                    <label className="flex items-center gap-2 text-sm text-[#172B3A] sm:pt-5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={includeShuttle}
                        onChange={(e) => setIncludeShuttle(e.target.checked)}
                      />
                      <span>Add Shuttle Pass (PKR 3,000)</span>
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      disabled={generateChallan.isPending}
                      onClick={() =>
                        generateChallan.mutate({
                          studentUserId: targetStudentUserId,
                          includeOptionalShuttle: includeShuttle,
                        })
                      }
                      className="px-4 py-2 text-sm font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md disabled:opacity-50"
                    >
                      {generateChallan.isPending ? 'Generating...' : 'Generate Demo Challan'}
                    </button>
                    <span className="text-xs text-[#475569]">
                      Duplicate open challans require explicit confirmation.
                    </span>
                  </div>

                  <div className="pt-4 border-t border-[#E2E8F0]">
                    <h3 className="text-sm font-semibold text-[#16324F] mb-2">Student Fee Clearance Summary</h3>
                    <div className="divide-y divide-[#E2E8F0] text-xs">
                      {data.feeAccounts.map((fa) => (
                        <div key={fa.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                          <span>
                            <strong>{fa.studentNumber}</strong> · {fa.studentName}
                          </span>
                          <div className="flex items-center gap-4">
                            <span className="font-mono tabular-nums">Bal: {formatPkrFromPaisa(fa.balancePaisa)}</span>
                            <StatusLabel
                              label={fa.clearanceStatus}
                              tone={fa.clearanceStatus === 'Cleared' ? 'success' : 'warning'}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>
              </div>

              <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
                  <h2 className="text-base font-bold text-[#16324F]">Challan Ledger & Reconciliation Queue</h2>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 min-w-[210px]">
                      <Search className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                      <input
                        type="search"
                        value={searchInput}
                        onChange={(e) => setSearchInput(e.target.value)}
                        aria-label="Search challan reference or student"
                        placeholder="Search ref or student..."
                        className="w-full pl-9 pr-3 py-1.5 text-sm border border-[#CBD5E1] rounded-md"
                      />
                    </div>
                    <div className="inline-flex border border-[#CBD5E1] rounded-md overflow-hidden" role="group" aria-label="Filter challans by status">
                      {(['All', 'Issued', 'Cleared', 'Exception'] as const).map((status) => (
                        <button
                          key={status}
                          type="button"
                          aria-pressed={statusFilter === status}
                          onClick={() => setStatusFilter(status)}
                          className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                            statusFilter === status
                              ? 'bg-[#16324F] text-white'
                              : 'bg-white text-[#172B3A] hover:bg-[#F5F7FA]'
                          }`}
                        >
                          {status}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {filteredChallans.length === 0 ? (
                  <EmptyState
                    title="No matching challans"
                    description="Adjust your search query or status filter to view challan ledger records."
                    actionLabel="Clear Filters"
                    onAction={() => {
                      setSearchInput('');
                      setStatusFilter('All');
                    }}
                  />
                ) : (
                  <>
                    {/* Mobile Stacked Cards (< md) */}
                    <div className="md:hidden space-y-3">
                      {filteredChallans.map((ch) => (
                        <div key={ch.id} className="border border-[#E2E8F0] rounded-lg p-4 space-y-3">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-mono text-sm font-bold text-[#16324F] whitespace-nowrap">{ch.referenceNumber}</p>
                              <p className="text-xs text-[#475569] mt-0.5">
                                <span className="font-mono whitespace-nowrap">{ch.studentNumber}</span> · {ch.studentName}
                              </p>
                            </div>
                            <StatusLabel
                              label={ch.paymentState}
                              tone={
                                ch.paymentState === 'Cleared'
                                  ? 'success'
                                  : ch.paymentState === 'Exception'
                                    ? 'error'
                                    : 'warning'
                              }
                            />
                          </div>
                          {(ch.reportedTransactionRef || ch.reportedBank) && (
                            <p className="text-xs text-[#172B3A] bg-[#F5F7FA] border border-[#E2E8F0] rounded px-2.5 py-1.5">
                              Reported: <span className="font-mono whitespace-nowrap">{ch.reportedTransactionRef}</span>
                              {ch.reportedBank ? ` · ${ch.reportedBank}` : ''}
                              {ch.reportedPaymentDate ? ` (${ch.reportedPaymentDate})` : ''}
                            </p>
                          )}
                          <div className="flex items-center justify-between text-xs border-t border-[#E2E8F0] pt-2.5">
                            <span className="text-[#475569] font-mono whitespace-nowrap">Due: {ch.dueDate}</span>
                            <span className="font-mono tabular-nums font-bold text-sm text-[#16324F] whitespace-nowrap">
                              {formatPkrFromPaisa(ch.netPayablePaisa)}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setSelectedVoucher(ch)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded whitespace-nowrap"
                            >
                              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Voucher</span>
                            </button>
                            {ch.paymentState !== 'Cleared' && (
                              <>
                                <button
                                  type="button"
                                  disabled={reconcileChallan.isPending}
                                  onClick={() =>
                                    reconcileChallan.mutate({
                                      challanId: ch.id,
                                      action: 'ReconcileClear',
                                      amountPaisa: ch.netPayablePaisa,
                                      note: 'Simulated demo bank voucher matched and cleared.',
                                    })
                                  }
                                  className="px-2.5 py-1.5 text-xs font-medium text-white bg-[#14724E] rounded hover:bg-[#115E40] disabled:opacity-50 whitespace-nowrap"
                                >
                                  Reconcile & Clear
                                </button>
                                <button
                                  type="button"
                                  disabled={reconcileChallan.isPending}
                                  onClick={() =>
                                    setExceptionConfirm({
                                      challanId: ch.id,
                                      referenceNumber: ch.referenceNumber,
                                      netPayablePaisa: ch.netPayablePaisa,
                                    })
                                  }
                                  className="px-2.5 py-1.5 text-xs font-medium text-[#C0392B] border border-[#CBD5E1] rounded disabled:opacity-50 whitespace-nowrap"
                                >
                                  Flag Exception
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Desktop Table (>= md) */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-[#E2E8F0] text-xs text-[#475569]">
                            <th className="py-2 pr-4">Reference</th>
                            <th className="py-2 pr-4">Student</th>
                            <th className="py-2 pr-4 text-right">Net Payable</th>
                            <th className="py-2 pr-4">State</th>
                            <th className="py-2 text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0]">
                          {filteredChallans.map((ch) => (
                            <tr key={ch.id}>
                              <td className="py-3 pr-4 font-mono font-semibold text-[#16324F] whitespace-nowrap">{ch.referenceNumber}</td>
                              <td className="py-3 pr-4">
                                <span className="font-mono whitespace-nowrap">{ch.studentNumber}</span> · {ch.studentName}
                                {ch.reportedTransactionRef && (
                                  <span className="block text-xs text-[#475569] font-mono whitespace-nowrap">
                                    Ref: {ch.reportedTransactionRef}{ch.reportedPaymentDate ? ` · ${ch.reportedPaymentDate}` : ''}
                                  </span>
                                )}
                              </td>
                              <td className="py-3 pr-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                                {formatPkrFromPaisa(ch.netPayablePaisa)}
                              </td>
                              <td className="py-3 pr-4 whitespace-nowrap">
                                <StatusLabel
                                  label={ch.paymentState}
                                  tone={
                                    ch.paymentState === 'Cleared'
                                      ? 'success'
                                      : ch.paymentState === 'Exception'
                                        ? 'error'
                                        : 'warning'
                                  }
                                />
                              </td>
                              <td className="py-3 text-right space-x-2 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => setSelectedVoucher(ch)}
                                  aria-label={`View printable voucher for ${ch.referenceNumber}`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded hover:bg-slate-200"
                                >
                                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Voucher</span>
                                </button>
                                {ch.paymentState !== 'Cleared' ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={reconcileChallan.isPending}
                                      onClick={() =>
                                        reconcileChallan.mutate({
                                          challanId: ch.id,
                                          action: 'ReconcileClear',
                                          amountPaisa: ch.netPayablePaisa,
                                          note: 'Simulated demo bank voucher matched and cleared.',
                                        })
                                      }
                                      className="px-2.5 py-1 text-xs font-medium text-white bg-[#14724E] rounded hover:bg-[#115E40] disabled:opacity-50"
                                    >
                                      Reconcile & Clear
                                    </button>
                                    <button
                                      type="button"
                                      disabled={reconcileChallan.isPending}
                                      onClick={() =>
                                        setExceptionConfirm({
                                          challanId: ch.id,
                                          referenceNumber: ch.referenceNumber,
                                          netPayablePaisa: ch.netPayablePaisa,
                                        })
                                      }
                                      className="px-2.5 py-1 text-xs font-medium text-[#C0392B] border border-[#CBD5E1] rounded hover:bg-red-50 disabled:opacity-50"
                                    >
                                      Flag Exception
                                    </button>
                                  </>
                                ) : (
                                  <span className="font-mono text-xs text-[#475569]">{ch.reconciliationRef}</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>
            </>
          )}

          {initialView === 'lifecycle' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <KpiCard
                  label="Academic Terms Configured"
                  value={data.terms.length}
                  detail={`Active: ${data.terms.find((t) => t.status === 'Active')?.code || 'None'}`}
                />
                <KpiCard
                  label="Registered Students"
                  value={data.studentProfiles.length}
                  detail="Enrolled degree cohort"
                />
                <KpiCard
                  label="Active Academic Standing"
                  value={data.studentProfiles.filter((sp) => sp.status === 'Active').length}
                  detail="Good standing & eligible"
                />
                <KpiCard
                  label="Fee-Cleared Standing"
                  value={data.studentProfiles.filter((sp) => sp.clearanceStatus === 'Cleared').length}
                  detail="Synced from Finance ledger"
                />
              </div>

              <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[#16324F]">Academic Terms Schedule</h2>
                    <p className="text-xs text-[#475569] mt-0.5">
                      Official term windows governing course enrollment, attendance, and examination cycles.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                  {data.terms.map((t) => (
                    <div
                      key={t.id}
                      className="border border-[#E2E8F0] rounded-md p-4 flex flex-wrap items-center justify-between gap-3 bg-[#F5F7FA]"
                    >
                      <div>
                        <p className="font-bold text-[#16324F]">{t.code}</p>
                        <p className="text-xs font-mono text-[#475569] mt-1 whitespace-nowrap">
                          {t.startDate} to {t.endDate}
                        </p>
                      </div>
                      <StatusLabel label={t.status} tone={t.status === 'Active' ? 'success' : 'neutral'} />
                    </div>
                  ))}
                </div>
              </section>

              <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-[#16324F]">Student Enrollment & Academic Standing Roster</h2>
                    <p className="text-xs text-[#475569] mt-0.5">
                      Live Registrar enrollment status, CGPA standing, and Finance fee clearance readiness.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 sm:flex-none">
                      <Search className="w-4 h-4 text-[#475569] absolute left-2.5 top-2.5" aria-hidden="true" />
                      <input
                        type="search"
                        value={lifecycleSearch}
                        onChange={(e) => setLifecycleSearch(e.target.value)}
                        placeholder="Search ID, name, dept, program..."
                        aria-label="Search student enrollment roster"
                        className="pl-8 pr-3 py-1.5 text-sm border border-[#CBD5E1] rounded-md w-full sm:w-64"
                      />
                    </div>
                    <select
                      aria-label="Filter student standing"
                      value={lifecycleStatusFilter}
                      onChange={(e) => setLifecycleStatusFilter(e.target.value as LifecycleFilterStatus)}
                      className="px-3 py-1.5 text-sm border border-[#CBD5E1] rounded-md"
                    >
                      <option value="All">All Standing</option>
                      <option value="Active">Active Standing</option>
                      <option value="Probation">Probation</option>
                      <option value="Fee Cleared">Fee Cleared</option>
                      <option value="Fee Pending">Fee Pending</option>
                    </select>
                  </div>
                </div>

                {filteredStudents.length === 0 ? (
                  <EmptyState
                    title="No matching student records"
                    description="Adjust your search query or standing filter to inspect student enrollment records."
                    actionLabel="Reset Filters"
                    onAction={() => {
                      setLifecycleSearch('');
                      setLifecycleStatusFilter('All');
                    }}
                  />
                ) : (
                  <>
                    {/* Mobile Stacked Cards (< md) */}
                    <div className="md:hidden space-y-3">
                      {filteredStudents.map((sp) => (
                        <div key={sp.id} className="border border-[#E2E8F0] rounded-lg p-4 space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <p className="font-mono text-sm font-bold text-[#16324F] whitespace-nowrap">{sp.studentNumber}</p>
                              <p className="text-sm font-semibold text-[#172B3A]">{sp.displayName}</p>
                              <p className="text-xs text-[#475569]">
                                {sp.programCode} · {sp.departmentName}
                              </p>
                            </div>
                            <StatusLabel label={sp.status} tone={sp.status === 'Active' ? 'success' : 'warning'} />
                          </div>
                          <div className="grid grid-cols-3 gap-2 text-xs border-t border-[#E2E8F0] pt-2.5">
                            <div>
                              <span className="text-[#475569] block">Semester</span>
                              <span className="font-mono font-semibold text-[#16324F]">Sem {sp.currentSemester}</span>
                            </div>
                            <div>
                              <span className="text-[#475569] block">CGPA</span>
                              <span className="font-mono tabular-nums font-semibold text-[#16324F]">{sp.cgpa.toFixed(2)}</span>
                            </div>
                            <div>
                              <span className="text-[#475569] block">Courses</span>
                              <span className="font-mono font-semibold text-[#16324F]">{sp.enrolledCoursesCount}</span>
                            </div>
                          </div>
                          <div className="flex items-center justify-between text-xs pt-1">
                            <span className="text-[#475569]">Fee Clearance</span>
                            <StatusLabel
                              label={sp.clearanceStatus}
                              tone={sp.clearanceStatus === 'Cleared' ? 'success' : sp.clearanceStatus === 'Blocked' ? 'error' : 'warning'}
                            />
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Desktop Table (>= md) */}
                    <div className="hidden md:block overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-[#E2E8F0] text-xs text-[#475569]">
                            <th className="py-2 pr-4">Registration ID</th>
                            <th className="py-2 pr-4">Student</th>
                            <th className="py-2 pr-4">Program & Department</th>
                            <th className="py-2 pr-4">Semester</th>
                            <th className="py-2 pr-4 text-right">CGPA</th>
                            <th className="py-2 pr-4 text-right">Courses</th>
                            <th className="py-2 pr-4">Fee Clearance</th>
                            <th className="py-2">Standing</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0]">
                          {filteredStudents.map((sp) => (
                            <tr key={sp.id}>
                              <td className="py-3 pr-4 font-mono font-semibold text-[#16324F] whitespace-nowrap">
                                {sp.studentNumber}
                              </td>
                              <td className="py-3 pr-4 font-medium text-[#172B3A] whitespace-nowrap">{sp.displayName}</td>
                              <td className="py-3 pr-4">
                                <span className="font-mono text-xs font-semibold text-[#16324F] whitespace-nowrap">
                                  {sp.programCode}
                                </span>
                                <span className="block text-xs text-[#475569]">{sp.departmentName}</span>
                              </td>
                              <td className="py-3 pr-4 font-mono text-xs whitespace-nowrap">Sem {sp.currentSemester}</td>
                              <td className="py-3 pr-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                                {sp.cgpa.toFixed(2)}
                              </td>
                              <td className="py-3 pr-4 text-right font-mono tabular-nums whitespace-nowrap">
                                {sp.enrolledCoursesCount}
                              </td>
                              <td className="py-3 pr-4 whitespace-nowrap">
                                <StatusLabel
                                  label={sp.clearanceStatus}
                                  tone={sp.clearanceStatus === 'Cleared' ? 'success' : sp.clearanceStatus === 'Blocked' ? 'error' : 'warning'}
                                />
                              </td>
                              <td className="py-3 whitespace-nowrap">
                                <StatusLabel label={sp.status} tone={sp.status === 'Active' ? 'success' : 'warning'} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </section>
            </div>
          )}
        </div>
      ) : null}

      <ConfirmDialog
        open={Boolean(duplicateConfirm)}
        title="Open Challan Already Exists"
        description={
          duplicateConfirm
            ? `An active challan (${duplicateConfirm.existingRef}, state: ${duplicateConfirm.existingState}, net payable: ${formatPkrFromPaisa(duplicateConfirm.existingAmountPaisa)}) already exists for this student in the active term. Confirm duplicate override only if a supplementary demo challan is genuinely required.`
            : ''
        }
        confirmLabel="Issue Supplementary Challan"
        tone="warning"
        busy={generateChallan.isPending}
        onCancel={() => setDuplicateConfirm(null)}
        onConfirm={() => {
          if (!duplicateConfirm) return;
          generateChallan.mutate({
            studentUserId: duplicateConfirm.studentUserId,
            includeOptionalShuttle: duplicateConfirm.includeOptionalShuttle,
            confirmDuplicate: true,
          });
        }}
      />

      <ConfirmDialog
        open={Boolean(exceptionConfirm)}
        title="Flag Reconciliation Exception"
        description={
          exceptionConfirm
            ? `Flagging ${exceptionConfirm.referenceNumber} marks this challan as Exception and notifies the student without clearing their ledger.`
            : ''
        }
        confirmLabel="Confirm Flag Exception"
        tone="danger"
        reasonLabel="Exception Reason (Audit Required)"
        reasonPlaceholder="e.g., Bank scroll reference mismatch or short remittance..."
        requireReasonMinLen={5}
        initialReason="Bank voucher amount discrepancy flagged for manual review."
        busy={reconcileChallan.isPending}
        onCancel={() => setExceptionConfirm(null)}
        onConfirm={(reason) => {
          if (!exceptionConfirm) return;
          reconcileChallan.mutate({
            challanId: exceptionConfirm.challanId,
            action: 'FlagException',
            amountPaisa: Math.max(0, exceptionConfirm.netPayablePaisa - 10000),
            note: reason,
          });
        }}
      />

      <ChallanVoucherModal
        challan={
          selectedVoucher
            ? (() => {
                const sp = data?.studentProfiles.find(
                  (p) => p.id === selectedVoucher.studentId || p.userId === selectedVoucher.studentId
                );
                return {
                  ...selectedVoucher,
                  studentName: selectedVoucher.studentName || sp?.displayName,
                  studentNumber: selectedVoucher.studentNumber || sp?.studentNumber,
                  programTitle: sp?.programTitle,
                  programCode: sp?.programCode,
                  departmentName: sp?.departmentName,
                  semesterNumber: sp?.currentSemester,
                };
              })()
            : null
        }
        onClose={() => setSelectedVoucher(null)}
      />
    </AppShell>
  );
};

export const SupportAdminPage: React.FC<{ initialView?: 'tickets' | 'users' | 'audit' }> = ({
  initialView = 'tickets',
}) => {
  const { session } = useAuth();
  const queryClient = useQueryClient();
  const [replyMap, setReplyMap] = useState<Record<string, string>>({});
  const [ticketSearch, setTicketSearch] = useState('');
  const [ticketFilter, setTicketFilter] = useState<'All' | 'Active' | 'HighUrgent' | 'Resolved'>('All');
  const [userSearch, setUserSearch] = useState('');
  const [auditFilter, setAuditFilter] = useState('');
  const [aiAuditOnly, setAiAuditOnly] = useState(false);
  const debouncedTicketSearch = useDebouncedValue(ticketSearch, 250);
  const debouncedUserSearch = useDebouncedValue(userSearch, 250);
  const debouncedAuditFilter = useDebouncedValue(auditFilter, 250);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [statusConfirm, setStatusConfirm] = useState<{
    userId: string;
    displayName: string;
    nextStatus: 'ACTIVE' | 'SUSPENDED';
  } | null>(null);

  const ticketsQuery = useQuery({
    queryKey: ['admin-tickets'],
    queryFn: () => apiRequest<{ tickets: Array<SupportTicket & { requesterName: string; assigneeName?: string | null }> }>('/tickets'),
    enabled: initialView === 'tickets',
  });

  const usersQuery = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => apiRequest<{ users: Array<User & { assignments: RoleAssignment[] }> }>('/admin/users'),
    enabled: initialView === 'users',
  });

  const auditQuery = useQuery({
    queryKey: ['audit-events', debouncedAuditFilter],
    queryFn: () =>
      apiRequest<{ auditEvents: AuditEvent[]; domainEvents: DomainEventRecord[] }>(
        `/audit-events?action=${encodeURIComponent(debouncedAuditFilter)}`
      ),
    enabled: initialView === 'audit',
  });

  const updateTicket = useMutation({
    mutationFn: (input: { id: string; status: SupportTicket['status']; assignToMe?: boolean }) =>
      apiRequest<{ ticket: SupportTicket }>(`/tickets/${input.id}/status`, {
        method: 'PATCH',
        body: {
          status: input.status,
          assignToMe: input.assignToMe,
          comment: replyMap[input.id]?.trim() || `Updated ticket status to ${input.status}.`,
        },
      }),
    onSuccess: (res) => {
      setActionError(null);
      setActionNotice(`Ticket ${res.ticket.ticketNumber} updated to "${res.ticket.status}".`);
      queryClient.invalidateQueries({ queryKey: ['admin-tickets'] });
      queryClient.invalidateQueries({ queryKey: ['my-tickets'] });
      queryClient.invalidateQueries({ queryKey: ['vc-executive'] });
      queryClient.invalidateQueries({ queryKey: ['audit-events'] });
    },
    onError: (err) => {
      setActionNotice(null);
      setActionError(err instanceof Error ? err.message : 'Unable to update ticket.');
    },
  });

  const toggleUserStatus = useMutation({
    mutationFn: (input: { userId: string; nextStatus: 'ACTIVE' | 'SUSPENDED'; reason: string }) =>
      apiRequest<{ user: User }>(`/admin/users/${input.userId}/status`, {
        method: 'PATCH',
        body: { status: input.nextStatus, reason: input.reason },
      }),
    onSuccess: (res) => {
      setStatusConfirm(null);
      setActionError(null);
      setActionNotice(`Account ${res.user.displayName} updated to ${res.user.status}.`);
      queryClient.invalidateQueries({ queryKey: ['admin-users'] });
      queryClient.invalidateQueries({ queryKey: ['audit-events'] });
    },
    onError: (err) => {
      setActionNotice(null);
      setActionError(err instanceof Error ? err.message : 'Unable to update user status.');
    },
  });

  const filteredTickets = useMemo(() => {
    const list = ticketsQuery.data?.tickets || [];
    const term = debouncedTicketSearch.trim().toLowerCase();
    return list.filter((t) => {
      const isResolved = t.status === 'Resolved' || t.status === 'Closed';
      if (ticketFilter === 'Active' && isResolved) return false;
      if (ticketFilter === 'HighUrgent' && (isResolved || (t.priority !== 'High' && t.priority !== 'Urgent'))) return false;
      if (ticketFilter === 'Resolved' && !isResolved) return false;
      if (!term) return true;
      return (
        t.ticketNumber.toLowerCase().includes(term) ||
        t.subject.toLowerCase().includes(term) ||
        t.requesterName.toLowerCase().includes(term)
      );
    });
  }, [ticketsQuery.data?.tickets, debouncedTicketSearch, ticketFilter]);

  const ticketCounts = useMemo(() => {
    const list = ticketsQuery.data?.tickets || [];
    const active = list.filter((t) => t.status !== 'Resolved' && t.status !== 'Closed');
    const urgent = active.filter((t) => t.priority === 'High' || t.priority === 'Urgent');
    const resolved = list.length - active.length;
    return { total: list.length, active: active.length, urgent: urgent.length, resolved };
  }, [ticketsQuery.data?.tickets]);

  const visibleAuditEvents = useMemo(() => {
    const list = auditQuery.data?.auditEvents || [];
    return aiAuditOnly ? list.filter((ev) => ev.aiAssisted) : list;
  }, [auditQuery.data?.auditEvents, aiAuditOnly]);

  const filteredUsers = useMemo(() => {
    const list = usersQuery.data?.users || [];
    const term = debouncedUserSearch.trim().toLowerCase();
    if (!term) return list;
    return list.filter(
      (u) =>
        u.id.toLowerCase().includes(term) ||
        u.displayName.toLowerCase().includes(term) ||
        u.assignments.some((a) => a.role.toLowerCase().includes(term))
    );
  }, [usersQuery.data?.users, debouncedUserSearch]);

  return (
    <AppShell
      title="IT Support & System Administration"
      subtitle="Ticket triage, SLA monitoring, user lifecycle, and append-only audit logs (zero access to grades/financial ledgers)"
    >
      {actionNotice && <SuccessBanner message={actionNotice} onDismiss={() => setActionNotice(null)} />}
      {actionError && <ErrorBanner message={actionError} onRetry={() => setActionError(null)} retryLabel="Dismiss" />}

      {initialView === 'tickets' && (
        <div className="space-y-4">
          {ticketsQuery.data && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <KpiCard label="Open & Active Tickets" value={ticketCounts.active} detail={`Out of ${ticketCounts.total} total requests`} />
              <KpiCard label="High / Urgent Priority" value={ticketCounts.urgent} detail="Active SLA escalation watch" />
              <KpiCard label="Resolved / Closed" value={ticketCounts.resolved} detail="Verified support resolutions" />
            </div>
          )}

          <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-[#475569] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                value={ticketSearch}
                onChange={(e) => setTicketSearch(e.target.value)}
                aria-label="Search support tickets"
                placeholder="Search ticket #, subject, or requester..."
                className="w-full pl-9 pr-3 py-1.5 text-sm border border-[#CBD5E1] rounded-md"
              />
            </div>
            <div className="inline-flex flex-wrap border border-[#CBD5E1] rounded-md overflow-hidden" role="group" aria-label="Filter tickets">
              {([
                { id: 'All', label: 'All' },
                { id: 'Active', label: `Active (${ticketCounts.active})` },
                { id: 'HighUrgent', label: `High/Urgent (${ticketCounts.urgent})` },
                { id: 'Resolved', label: 'Resolved' },
              ] as const).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  aria-pressed={ticketFilter === f.id}
                  onClick={() => setTicketFilter(f.id)}
                  className={`px-3 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap ${
                    ticketFilter === f.id ? 'bg-[#16324F] text-white' : 'bg-white text-[#172B3A] hover:bg-[#F5F7FA]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {ticketsQuery.isLoading ? (
            <LoadingRows rows={4} />
          ) : ticketsQuery.error ? (
            <ErrorBanner message="Unable to load support queue." onRetry={() => ticketsQuery.refetch()} />
          ) : filteredTickets.length === 0 ? (
            <EmptyState
              title="No matching support tickets"
              description="Adjust your search filter or check back when new support requests arrive."
              actionLabel={ticketSearch || ticketFilter !== 'All' ? 'Reset Filters' : undefined}
              onAction={
                ticketSearch || ticketFilter !== 'All'
                  ? () => {
                      setTicketSearch('');
                      setTicketFilter('All');
                    }
                  : undefined
              }
            />
          ) : (
            filteredTickets.map((t) => {
              const isResolved = t.status === 'Resolved' || t.status === 'Closed';
              return (
                <div key={t.id} className="bg-white border border-[#E2E8F0] rounded-lg p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
                    <div>
                      <p className="text-xs font-mono text-[#475569]">
                        <span className="whitespace-nowrap">{t.ticketNumber}</span> · {t.queue} · SLA {t.slaTargetHours}h · Requester: {t.requesterName}
                      </p>
                      <h2 className="text-base font-bold text-[#16324F] mt-0.5">{t.subject}</h2>
                    </div>
                    <StatusLabel
                      label={`${t.priority} · ${t.status}`}
                      tone={isResolved ? 'success' : t.priority === 'High' || t.priority === 'Urgent' ? 'error' : 'info'}
                    />
                  </div>
                  <p className="text-sm text-[#172B3A]">{t.description}</p>
                  {t.comments.map((c) => (
                    <div key={c.id} className="bg-[#F5F7FA] border border-[#E2E8F0] rounded p-2.5 text-xs">
                      <strong>{c.authorLabel}:</strong> {c.body}
                    </div>
                  ))}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={replyMap[t.id] || ''}
                      onChange={(e) => setReplyMap((p) => ({ ...p, [t.id]: e.target.value }))}
                      aria-label={`Resolution note for ${t.ticketNumber}`}
                      placeholder={isResolved ? 'Optional note if reopening ticket...' : 'Resolution or troubleshooting note...'}
                      className="flex-1 min-w-[200px] px-3 py-1.5 text-sm border border-[#CBD5E1] rounded"
                    />
                    {isResolved ? (
                      <button
                        type="button"
                        disabled={updateTicket.isPending}
                        onClick={() => updateTicket.mutate({ id: t.id, status: 'Open' })}
                        className="px-3 py-1.5 text-xs font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded hover:bg-slate-200 disabled:opacity-50 transition-colors duration-150 whitespace-nowrap"
                      >
                        Reopen Ticket
                      </button>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={updateTicket.isPending}
                          onClick={() => updateTicket.mutate({ id: t.id, status: 'In progress', assignToMe: true })}
                          className="px-3 py-1.5 text-xs font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded hover:bg-slate-200 disabled:opacity-50 transition-colors duration-150 whitespace-nowrap"
                        >
                          Assign &amp; In Progress
                        </button>
                        <button
                          type="button"
                          disabled={updateTicket.isPending}
                          onClick={() => updateTicket.mutate({ id: t.id, status: 'Resolved', assignToMe: true })}
                          className="px-3 py-1.5 text-xs font-medium text-white bg-[#14724E] rounded hover:bg-[#115E40] disabled:opacity-50 transition-colors duration-150 whitespace-nowrap"
                        >
                          Resolve Ticket
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {initialView === 'users' && (
        <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
            <h2 className="text-base font-bold text-[#16324F]">Identity Directory & Scoped Role Assignments</h2>
            <input
              type="search"
              value={userSearch}
              onChange={(e) => setUserSearch(e.target.value)}
              aria-label="Filter users by name, ID, or role"
              placeholder="Search user or role..."
              className="px-3 py-1.5 text-sm border border-[#CBD5E1] rounded-md"
            />
          </div>
          {usersQuery.isLoading ? (
            <LoadingRows rows={5} />
          ) : usersQuery.error ? (
            <ErrorBanner message="Restricted to System Admin / IT Support / Registrar." onRetry={() => usersQuery.refetch()} />
          ) : filteredUsers.length === 0 ? (
            <EmptyState title="No users matched" description="No user profiles matched your search query." />
          ) : (
            <>
              <div className="md:hidden space-y-3">
                {filteredUsers.map((u) => (
                  <div key={u.id} className="border border-[#E2E8F0] rounded-lg p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-[#16324F] text-sm">{u.displayName}</p>
                        <p className="font-mono text-xs text-[#475569]">{u.id}</p>
                      </div>
                      <StatusLabel label={u.status} tone={u.status === 'ACTIVE' ? 'success' : 'error'} />
                    </div>
                    <p className="text-xs text-[#475569]">
                      {u.assignments.map((a) => `${a.role}${a.departmentId ? ` (${a.departmentId})` : ''}`).join(', ')}
                    </p>
                    {u.id !== session?.user.id && (
                      <button
                        type="button"
                        onClick={() =>
                          setStatusConfirm({
                            userId: u.id,
                            displayName: u.displayName,
                            nextStatus: u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                          })
                        }
                        className="text-xs font-medium text-[#1D5B70] hover:underline"
                      >
                        {u.status === 'ACTIVE' ? 'Suspend Account' : 'Activate Account'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-xs text-[#475569]">
                      <th className="py-2 pr-4">User ID</th>
                      <th className="py-2 pr-4">Name</th>
                      <th className="py-2 pr-4">Scoped Roles</th>
                      <th className="py-2 pr-4">Status</th>
                      <th className="py-2 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {filteredUsers.map((u) => (
                      <tr key={u.id}>
                        <td className="py-2.5 pr-4 font-mono text-xs">{u.id}</td>
                        <td className="py-2.5 pr-4 font-medium text-[#16324F]">{u.displayName}</td>
                        <td className="py-2.5 pr-4 text-xs text-[#475569]">
                          {u.assignments.map((a) => `${a.role}${a.departmentId ? ` (${a.departmentId})` : ''}`).join(', ')}
                        </td>
                        <td className="py-2.5 pr-4">
                          <StatusLabel label={u.status} tone={u.status === 'ACTIVE' ? 'success' : 'error'} />
                        </td>
                        <td className="py-2.5 text-right">
                          {u.id !== session?.user.id && (
                            <button
                              type="button"
                              onClick={() =>
                                setStatusConfirm({
                                  userId: u.id,
                                  displayName: u.displayName,
                                  nextStatus: u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                                })
                              }
                              className="text-xs font-medium text-[#1D5B70] hover:underline"
                            >
                              {u.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {initialView === 'audit' && (
        <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#E2E8F0]">
            <div className="flex items-center gap-2 text-[#16324F]">
              <ShieldCheck className="w-5 h-5" aria-hidden="true" />
              <h2 className="text-base font-bold">Append-Only Institutional Audit Trail</h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={aiAuditOnly}
                onClick={() => setAiAuditOnly((v) => !v)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded border transition-colors duration-150 whitespace-nowrap ${
                  aiAuditOnly
                    ? 'bg-[#16324F] text-white border-[#16324F]'
                    : 'bg-[#F5F7FA] text-[#172B3A] border-[#CBD5E1] hover:bg-slate-200'
                }`}
              >
                AI-Assisted Only
              </button>
              <input
                type="search"
                value={auditFilter}
                onChange={(e) => setAuditFilter(e.target.value)}
                aria-label="Filter audit events by action or resource"
                placeholder="Filter action (e.g., Grade, Challan, Quiz)..."
                className="px-3 py-1.5 text-sm border border-[#CBD5E1] rounded-md"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {[
              { label: 'All Actions', value: '' },
              { label: 'Grades & Results', value: 'Grade' },
              { label: 'Finance & Challans', value: 'Challan' },
              { label: 'Quizzes', value: 'Quiz' },
              { label: 'Users & Access', value: 'User' },
            ].map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => setAuditFilter(chip.value)}
                className={`px-2.5 py-1 rounded border transition-colors duration-150 whitespace-nowrap ${
                  auditFilter.toLowerCase() === chip.value.toLowerCase()
                    ? 'bg-[#256D85] text-white border-[#256D85]'
                    : 'bg-[#F5F7FA] text-[#475569] border-[#E2E8F0] hover:text-[#16324F]'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          {auditQuery.isLoading ? (
            <LoadingRows rows={5} />
          ) : auditQuery.error ? (
            <ErrorBanner message="Unable to load audit trail." onRetry={() => auditQuery.refetch()} />
          ) : visibleAuditEvents.length === 0 ? (
            <EmptyState
              title="No matching audit events"
              description="Try clearing the action/resource filter or AI-Assisted toggle."
              actionLabel={auditFilter || aiAuditOnly ? 'Clear Filters' : undefined}
              onAction={
                auditFilter || aiAuditOnly
                  ? () => {
                      setAuditFilter('');
                      setAiAuditOnly(false);
                    }
                  : undefined
              }
            />
          ) : (
            <>
              <div className="md:hidden space-y-3">
                {visibleAuditEvents.map((ev) => (
                  <div key={ev.id} className="border border-[#E2E8F0] rounded-lg p-3.5 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-[#16324F]">
                        {ev.action}
                        {ev.aiAssisted && <span className="ml-2 text-[#1D5B70] font-semibold">· AI-Assisted</span>}
                      </span>
                      <span className="font-mono text-[#475569] whitespace-nowrap">{ev.actorRole}</span>
                    </div>
                    <p className="font-mono text-[#475569]">
                      <span className="whitespace-nowrap">{ev.resourceType}:{ev.resourceId}</span> ·{' '}
                      <span className="whitespace-nowrap">{new Date(ev.timestamp).toLocaleString()}</span>
                    </p>
                    <p className="text-[#172B3A]">
                      {ev.beforeSummary} → {ev.afterSummary}
                    </p>
                  </div>
                ))}
              </div>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] text-[#475569]">
                      <th className="py-2 pr-3">Timestamp</th>
                      <th className="py-2 pr-3">Actor / Role</th>
                      <th className="py-2 pr-3">Action</th>
                      <th className="py-2 pr-3">Resource</th>
                      <th className="py-2">Before → After Summary</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0]">
                    {visibleAuditEvents.map((ev) => (
                      <tr key={ev.id}>
                        <td className="py-2 pr-3 font-mono tabular-nums whitespace-nowrap">
                          {new Date(ev.timestamp).toLocaleString()}
                        </td>
                        <td className="py-2 pr-3 font-mono whitespace-nowrap">
                          {ev.actorId} ({ev.actorRole})
                        </td>
                        <td className="py-2 pr-3 font-semibold text-[#16324F]">
                          {ev.action}
                          {ev.aiAssisted && <span className="ml-1.5 text-[#1D5B70] whitespace-nowrap">· AI-Assisted</span>}
                        </td>
                        <td className="py-2 pr-3 font-mono whitespace-nowrap">
                          {ev.resourceType}:{ev.resourceId}
                        </td>
                        <td className="py-2 text-[#475569]">
                          {ev.beforeSummary} → {ev.afterSummary}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      <ConfirmDialog
        open={Boolean(statusConfirm)}
        title={statusConfirm?.nextStatus === 'SUSPENDED' ? 'Suspend User Account' : 'Activate User Account'}
        description={
          statusConfirm
            ? `Are you sure you want to set ${statusConfirm.displayName} (${statusConfirm.userId}) to ${statusConfirm.nextStatus}?`
            : ''
        }
        confirmLabel={statusConfirm?.nextStatus === 'SUSPENDED' ? 'Suspend Account' : 'Activate Account'}
        tone={statusConfirm?.nextStatus === 'SUSPENDED' ? 'danger' : 'primary'}
        reasonLabel="Administrative Lifecycle Reason"
        requireReasonMinLen={5}
        initialReason="Admin lifecycle security review"
        busy={toggleUserStatus.isPending}
        onCancel={() => setStatusConfirm(null)}
        onConfirm={(reason) => {
          if (!statusConfirm) return;
          toggleUserStatus.mutate({
            userId: statusConfirm.userId,
            nextStatus: statusConfirm.nextStatus,
            reason,
          });
        }}
      />
    </AppShell>
  );
};

interface ExecutiveResponse {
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
  filters: {
    terms: AcademicTerm[];
    campuses: Campus[];
    faculties: FacultyUnit[];
    departments: Department[];
  };
  platformHealth: {
    apiStatus: string;
    persistenceBackend: string;
    offlineDraftQueueSupported: boolean;
    auditEventsRecorded: number;
  };
}

const VcKpiDrilldownModal: React.FC<{
  metricKey: string | null;
  allKpis: KpiSnapshot[];
  termId: string;
  campusId: string;
  facultyId: string;
  departmentId: string;
  onSelectMetric: (metricKey: string) => void;
  onClose: () => void;
  onResetFilters: () => void;
  onAuditedExportSuccess: (message: string) => void;
  onAuditedExportError: (message: string) => void;
}> = ({
  metricKey,
  allKpis,
  termId,
  campusId,
  facultyId,
  departmentId,
  onSelectMetric,
  onClose,
  onResetFilters,
  onAuditedExportSuccess,
  onAuditedExportError,
}) => {
  const titleId = useId();

  useEffect(() => {
    if (!metricKey) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [metricKey, onClose]);

  const drilldownParams = new URLSearchParams();
  if (metricKey) drilldownParams.set('metricKey', metricKey);
  if (termId) drilldownParams.set('termId', termId);
  if (campusId) drilldownParams.set('campusId', campusId);
  if (facultyId) drilldownParams.set('facultyId', facultyId);
  if (departmentId) drilldownParams.set('departmentId', departmentId);

  const drilldownQuery = useQuery({
    queryKey: ['vc-executive-drilldown', metricKey, termId, campusId, facultyId, departmentId],
    queryFn: () => apiRequest<ExecutiveKpiDrilldown>(`/analytics/executive/drilldown?${drilldownParams.toString()}`),
    enabled: Boolean(metricKey),
  });

  const exportDrilldown = useMutation({
    mutationFn: () =>
      apiRequest<ExecutiveKpiDrilldown>('/analytics/executive/export', {
        method: 'POST',
        body: {
          metricKey,
          termId: termId || undefined,
          campusId: campusId || undefined,
          facultyId: facultyId || undefined,
          departmentId: departmentId || undefined,
        },
      }),
    onSuccess: (exported) => {
      const deptRows = [
        ['Section', 'Label', 'Department/Source', 'Value', 'Unit', 'Status / Note'],
        ...exported.departments.map((d) => [
          'Department Breakdown',
          d.departmentName,
          d.campusName,
          String(d.value),
          d.unit,
          `${d.status} — ${d.detail}`,
        ]),
        ...exported.historicalTrend.map((t) => [
          'Historical Trend',
          t.period,
          t.sourceType,
          String(t.value),
          exported.kpi.unit,
          t.note,
        ]),
      ];
      const csv = deptRows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kiu-kpi-${exported.kpi.metricKey}-${exported.meta.period}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      onAuditedExportSuccess(`Exported ${exported.kpi.label} breakdown and historical trend (audited).`);
    },
    onError: (err) => {
      onAuditedExportError(err instanceof Error ? err.message : 'Unable to export KPI drill-down.');
    },
  });

  if (!metricKey) return null;

  const data = drilldownQuery.data;
  const activeSummaryKpi = data?.kpi || allKpis.find((k) => k.metricKey === metricKey);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-5">
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E2E8F0]">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#475569]">
              DEMO / SYNTHETIC DATA · AGGREGATE ONLY · ZERO STUDENT PII
            </p>
            <h2 id={titleId} className="mt-1 text-lg sm:text-xl font-bold text-[#16324F]">
              {activeSummaryKpi?.label || 'Executive KPI Drill-Down'}
            </h2>
            {activeSummaryKpi && (
              <p className="mt-1 text-xs text-[#475569]">
                Period: {activeSummaryKpi.period} · Owner: {activeSummaryKpi.owner} · Source: {activeSummaryKpi.sourceVersion}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close KPI drill-down modal"
            className="p-2 text-[#475569] hover:text-[#16324F] hover:bg-[#F5F7FA] rounded-md shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* KPI Switcher */}
        <div className="space-y-2">
          <div className="sm:hidden">
            <label htmlFor="vc-drilldown-kpi-select" className="block text-xs font-medium text-[#475569] mb-1">
              Switch Executive Indicator
            </label>
            <select
              id="vc-drilldown-kpi-select"
              value={metricKey}
              onChange={(e) => onSelectMetric(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
            >
              {allKpis.map((k) => (
                <option key={k.metricKey} value={k.metricKey}>
                  {k.label} ({k.value}{k.unit === '%' ? '%' : ''})
                </option>
              ))}
            </select>
          </div>
          <div className="hidden sm:flex flex-wrap gap-1.5" role="group" aria-label="Switch executive KPI">
            {allKpis.map((k) => {
              const selected = k.metricKey === metricKey;
              return (
                <button
                  key={k.metricKey}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelectMetric(k.metricKey)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                    selected
                      ? 'bg-[#16324F] text-white border-[#16324F]'
                      : 'bg-[#F5F7FA] text-[#172B3A] border-[#CBD5E1] hover:bg-slate-200'
                  }`}
                >
                  {k.label}
                </button>
              );
            })}
          </div>
        </div>

        {drilldownQuery.isLoading ? (
          <LoadingRows rows={6} />
        ) : drilldownQuery.error ? (
          <ErrorBanner
            message={
              drilldownQuery.error instanceof Error
                ? drilldownQuery.error.message
                : 'Unable to load KPI drill-down details.'
            }
            onRetry={() => drilldownQuery.refetch()}
          />
        ) : data ? (
          <div className="space-y-6">
            {/* Summary Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-4 border-b border-[#E2E8F0]">
              <div>
                <p className="text-xs font-medium text-[#475569]">Current Aggregate Value</p>
                <p className="mt-1 text-2xl font-bold text-[#16324F] font-mono tabular-nums">
                  {data.kpi.value}{data.kpi.unit === '%' ? '%' : ''}
                </p>
                <p className="text-xs text-[#475569] mt-0.5">{data.kpi.unit}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-[#475569]">Institutional Target</p>
                <p className="mt-1 text-base font-semibold text-[#16324F] font-mono tabular-nums">{data.kpi.target}</p>
                <p className="text-xs text-[#475569] mt-0.5">Quality: {data.kpi.qualityStatus}</p>
              </div>
              <div>
                <p className="text-xs font-medium text-[#475569]">Metric Scope</p>
                <p className="mt-1 text-xs text-[#172B3A] leading-relaxed">{data.summaryNote}</p>
              </div>
            </div>

            {/* Historical Trend Chart */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-base font-bold text-[#16324F]">Historical Trend Across Terms</h3>
                <p className="text-xs text-[#475569]">
                  {data.kpi.unit === '%'
                    ? `Dashed benchmark line = ${data.numericTarget}% target`
                    : 'Tracks enrollment trajectory across recent pilot cycles'}
                </p>
              </div>
              <div className="border border-[#E2E8F0] rounded-lg p-4 space-y-3">
                <div className="w-full min-w-0" style={{ height: 220 }}>
                  <ResponsiveContainer width="100%" height={220} minWidth={0}>
                    <LineChart data={data.historicalTrend} margin={{ top: 10, right: 20, left: 0, bottom: 5 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                      <XAxis dataKey="period" tick={{ fontSize: 12, fill: '#172B3A' }} />
                      <YAxis
                        domain={data.kpi.unit === '%' ? [0, 100] : ['auto', 'auto']}
                        tick={{ fontSize: 12, fill: '#475569' }}
                      />
                      <Tooltip />
                      {data.kpi.unit === '%' && (
                        <ReferenceLine
                          y={data.numericTarget}
                          stroke="#92400E"
                          strokeDasharray="4 4"
                          label={{ value: `Target ${data.numericTarget}%`, position: 'insideTopRight', fill: '#92400E', fontSize: 11 }}
                        />
                      )}
                      <Line
                        type="monotone"
                        dataKey="value"
                        name={data.kpi.label}
                        stroke="#16324F"
                        strokeWidth={2.5}
                        dot={{ r: 4, fill: '#256D85', stroke: '#16324F', strokeWidth: 1.5 }}
                        activeDot={{ r: 6 }}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-[#E2E8F0] text-xs">
                  {data.historicalTrend.map((pt) => (
                    <div key={pt.period} className="space-y-0.5">
                      <p className="font-semibold text-[#16324F]">{pt.period}</p>
                      <p className="font-mono tabular-nums font-bold text-[#1D5B70]">
                        {pt.value}{data.kpi.unit === '%' ? '%' : ` ${data.kpi.unit}`}
                      </p>
                      <p className="text-[#475569]">{pt.sourceType} · {pt.note}</p>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Departmental Breakdown Chart & Table */}
            <section className="space-y-3">
              <h3 className="text-base font-bold text-[#16324F]">Departmental Breakdown</h3>
              {data.departments.length === 0 ? (
                <EmptyState
                  title="No departments match active filters"
                  description="Clear Campus, Faculty, or Department filters to inspect per-department comparisons."
                  actionLabel="Reset Dashboard Filters"
                  onAction={onResetFilters}
                />
              ) : (
                <div className="space-y-4">
                  <div className="border border-[#E2E8F0] rounded-lg p-4">
                    <div className="w-full min-w-0" style={{ height: 220 }}>
                      <ResponsiveContainer width="100%" height={220} minWidth={0}>
                        <BarChart data={data.departments} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="departmentCode" tick={{ fontSize: 12, fill: '#172B3A' }} />
                          <YAxis
                            domain={data.kpi.unit === '%' ? [0, 100] : ['auto', 'auto']}
                            tick={{ fontSize: 12, fill: '#475569' }}
                          />
                          <Tooltip />
                          <Bar
                            dataKey="value"
                            name={`${data.kpi.label} (${data.kpi.unit === '%' ? '%' : 'seats'})`}
                            fill="#256D85"
                            radius={[4, 4, 0, 0]}
                          />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>

                  {/* Mobile Stacked Cards (< md) */}
                  <div className="md:hidden space-y-2.5">
                    {data.departments.map((d) => (
                      <div key={d.departmentId} className="border border-[#E2E8F0] rounded-lg p-3.5 space-y-1.5 text-sm">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-semibold text-[#16324F]">
                              {d.departmentName} <span className="font-mono text-xs text-[#475569]">({d.departmentCode})</span>
                            </p>
                            <p className="text-xs text-[#475569]">{d.campusName}</p>
                          </div>
                          <span className="font-mono tabular-nums font-bold text-[#16324F]">
                            {d.value}{d.unit === '%' ? '%' : ` ${d.unit}`}
                          </span>
                        </div>
                        <p className="text-xs text-[#172B3A]">{d.detail}</p>
                        <div>
                          <StatusLabel
                            label={d.status}
                            tone={d.status === 'On Target' ? 'success' : d.status === 'Monitor' ? 'warning' : 'error'}
                          />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table (>= md) */}
                  <div className="hidden md:block overflow-x-auto border border-[#E2E8F0] rounded-lg">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] bg-[#F5F7FA] text-xs text-[#475569]">
                          <th className="py-2.5 px-4">Department</th>
                          <th className="py-2.5 px-4">Campus</th>
                          <th className="py-2.5 px-4 text-right">Metric Value</th>
                          <th className="py-2.5 px-4">Aggregate Detail</th>
                          <th className="py-2.5 px-4">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {data.departments.map((d) => (
                          <tr key={d.departmentId} className="hover:bg-[#F5F7FA]/60">
                            <td className="py-2.5 px-4 font-medium text-[#16324F]">
                              {d.departmentName} <span className="font-mono text-xs text-[#475569]">({d.departmentCode})</span>
                            </td>
                            <td className="py-2.5 px-4 text-[#475569]">{d.campusName}</td>
                            <td className="py-2.5 px-4 text-right font-mono tabular-nums font-semibold text-[#16324F]">
                              {d.value}{d.unit === '%' ? '%' : ` ${d.unit}`}
                            </td>
                            <td className="py-2.5 px-4 text-xs text-[#172B3A]">{d.detail}</td>
                            <td className="py-2.5 px-4">
                              <StatusLabel
                                label={d.status}
                                tone={d.status === 'On Target' ? 'success' : d.status === 'Monitor' ? 'warning' : 'error'}
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          </div>
        ) : null}

        {/* Modal Footer */}
        <div className="pt-4 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#475569]">
            Snapshot Freshness: {data ? new Date(data.meta.lastUpdated).toLocaleString() : 'Updating...'}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!data || exportDrilldown.isPending}
              onClick={() => exportDrilldown.mutate()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#16324F] bg-[#F5F7FA] border border-[#CBD5E1] rounded-md hover:bg-slate-200 disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{exportDrilldown.isPending ? 'Exporting...' : 'Export KPI CSV (Audited)'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md whitespace-nowrap"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export const VcExecutiveDashboardPage: React.FC<{ initialView?: 'overview' | 'academics' | 'operations' }> = ({
  initialView = 'overview',
}) => {
  const [termId, setTermId] = useState('TERM-2026-FALL');
  const [campusId, setCampusId] = useState('');
  const [facultyId, setFacultyId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [selectedMetricKey, setSelectedMetricKey] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const queryParams = new URLSearchParams();
  if (termId) queryParams.set('termId', termId);
  if (campusId) queryParams.set('campusId', campusId);
  if (facultyId) queryParams.set('facultyId', facultyId);
  if (departmentId) queryParams.set('departmentId', departmentId);

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['vc-executive', termId, campusId, facultyId, departmentId],
    queryFn: () => apiRequest<ExecutiveResponse>(`/analytics/executive?${queryParams.toString()}`),
  });

  const availableFaculties = useMemo(() => {
    const all = data?.filters.faculties || [];
    if (!campusId) return all;
    return all.filter((f) => f.campusId === campusId);
  }, [data?.filters.faculties, campusId]);

  const availableDepartments = useMemo(() => {
    const all = data?.filters.departments || [];
    return all.filter((d) => {
      if (campusId && d.campusId !== campusId) return false;
      if (facultyId && d.facultyId !== facultyId) return false;
      return true;
    });
  }, [data?.filters.departments, campusId, facultyId]);

  const hasActiveScopeFilters = Boolean(campusId || facultyId || departmentId);

  const visibleKpis = useMemo(() => {
    const all = data?.kpis || [];
    if (initialView === 'academics') {
      return all.filter((k) =>
        ['enrollment_vs_capacity', 'course_publication', 'attendance_rate', 'result_publication'].includes(k.metricKey)
      );
    }
    if (initialView === 'operations') {
      return all.filter((k) => ['fee_reconciliation', 'support_sla'].includes(k.metricKey));
    }
    return all;
  }, [data?.kpis, initialView]);

  const exportSummary = useMutation({
    mutationFn: () =>
      apiRequest<ExecutiveResponse>('/analytics/executive/export', {
        method: 'POST',
        body: {
          termId: termId || undefined,
          campusId: campusId || undefined,
          facultyId: facultyId || undefined,
          departmentId: departmentId || undefined,
        },
      }),
    onSuccess: (exported) => {
      setExportError(null);
      const rows = [
        ['KPI Key', 'Label', 'Value', 'Unit', 'Target', 'Period', 'Owner', 'Quality Status'],
        ...exported.kpis.map((k) => [
          k.metricKey,
          k.label,
          String(k.value),
          k.unit,
          k.target,
          k.period,
          k.owner,
          k.qualityStatus,
        ]),
      ];
      const csv = rows.map((r) => r.map((v) => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `kiu-executive-summary-${exported.meta.period}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setExportNotice(`Exported ${exported.kpis.length} aggregate KPIs for ${exported.meta.period} (audited).`);
    },
    onError: (err) => {
      setExportNotice(null);
      setExportError(err instanceof Error ? err.message : 'Unable to export executive summary.');
    },
  });

  const viewMeta =
    initialView === 'academics'
      ? {
          title: 'VC Academic & Examination Health (Read-Only)',
          subtitle: 'Departmental course delivery, attendance compliance, and Controller result publication — zero PII',
        }
      : initialView === 'operations'
        ? {
            title: 'VC Finance, Student Services & Technology Health (Read-Only)',
            subtitle: 'Simulated fee reconciliation, IT service desk SLA, and platform resilience telemetry — zero PII',
          }
        : {
            title: 'Vice Chancellor Executive Dashboard (Read-Only)',
            subtitle: 'Aggregate institutional KPIs with source, period, and freshness metadata — zero individual student PII',
          };

  const totalChallansCount = useMemo(
    () => (data?.financeBreakdown || []).reduce((sum, item) => sum + item.count, 0),
    [data?.financeBreakdown]
  );

  return (
    <AppShell title={viewMeta.title} subtitle={viewMeta.subtitle}>
      <div className="bg-white border border-[#D5A441] rounded-lg p-4 flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="w-5 h-5 text-[#92400E] shrink-0" aria-hidden="true" />
          <span>
            <strong>DEMO / SYNTHETIC DATA · READ-ONLY EXECUTIVE VIEW:</strong> Metrics reflect live synthetic pilot transactions across LMS, Examinations, Finance, and Support.
          </span>
        </div>
        <button
          type="button"
          disabled={exportSummary.isPending}
          onClick={() => exportSummary.mutate()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-[#16324F] hover:bg-[#256D85] rounded-md whitespace-nowrap disabled:opacity-50"
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          <span>{exportSummary.isPending ? 'Exporting...' : 'Export Aggregate CSV (Audited)'}</span>
        </button>
      </div>

      {exportNotice && <SuccessBanner message={exportNotice} onDismiss={() => setExportNotice(null)} />}
      {exportError && <ErrorBanner message={exportError} onRetry={() => setExportError(null)} retryLabel="Dismiss" />}

      {data && (
        <div className="bg-white border border-[#E2E8F0] rounded-lg p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="vc-filter-term" className="block text-xs font-medium text-[#475569] mb-1">Academic Term</label>
              <select
                id="vc-filter-term"
                value={termId}
                onChange={(e) => setTermId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
              >
                {data.filters.terms.map((t) => (
                  <option key={t.id} value={t.id}>{t.code} ({t.status})</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="vc-filter-campus" className="block text-xs font-medium text-[#475569] mb-1">Campus</label>
              <select
                id="vc-filter-campus"
                value={campusId}
                onChange={(e) => {
                  const nextCampus = e.target.value;
                  setCampusId(nextCampus);
                  setFacultyId('');
                  setDepartmentId('');
                }}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
              >
                <option value="">All Campuses</option>
                {data.filters.campuses.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="vc-filter-faculty" className="block text-xs font-medium text-[#475569] mb-1">Faculty</label>
              <select
                id="vc-filter-faculty"
                value={facultyId}
                onChange={(e) => {
                  setFacultyId(e.target.value);
                  setDepartmentId('');
                }}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
              >
                <option value="">All Faculties</option>
                {availableFaculties.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="vc-filter-dept" className="block text-xs font-medium text-[#475569] mb-1">Department</label>
              <select
                id="vc-filter-dept"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-[#CBD5E1] rounded-md"
              >
                <option value="">All Departments</option>
                {availableDepartments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
          </div>
          {hasActiveScopeFilters && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E2E8F0] text-xs text-[#475569]">
              <span>Scope filter active · Click any KPI card to inspect filtered departmental breakdowns and trends.</span>
              <button
                type="button"
                onClick={() => {
                  setCampusId('');
                  setFacultyId('');
                  setDepartmentId('');
                }}
                className="font-medium text-[#1D5B70] hover:underline whitespace-nowrap"
              >
                Reset Scope Filters
              </button>
            </div>
          )}
        </div>
      )}

      {isLoading ? (
        <LoadingRows rows={5} />
      ) : error ? (
        <ErrorBanner message="Unable to load executive analytics." onRetry={() => refetch()} />
      ) : data ? (
        <div className="space-y-6">
          <div className={`grid grid-cols-1 sm:grid-cols-2 ${initialView === 'operations' ? 'lg:grid-cols-2' : initialView === 'academics' ? 'lg:grid-cols-2' : 'lg:grid-cols-3'} gap-4`}>
            {visibleKpis.map((k) => (
              <KpiCard
                key={k.metricKey}
                label={k.label}
                value={`${k.value}${k.unit === '%' ? '%' : ''}`}
                detail={k.unit === '%' ? `Target: ${k.target}` : `${k.unit} · Target: ${k.target}`}
                meta={`Source: ${k.sourceVersion} · Owner: ${k.owner} · ${k.qualityStatus}`}
                onClick={() => setSelectedMetricKey(k.metricKey)}
                actionLabel="View breakdown & trend"
              />
            ))}
          </div>

          {initialView === 'academics' && (
            <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                <h2 className="text-base font-bold text-[#16324F]">
                  Departmental Course Delivery & Result Publication Matrix
                </h2>
                <button
                  type="button"
                  onClick={() => setSelectedMetricKey('result_publication')}
                  className="text-xs font-medium text-[#1D5B70] hover:underline whitespace-nowrap"
                >
                  Inspect Result Trend
                </button>
              </div>
              {data.departmentBreakdown.length === 0 ? (
                <EmptyState
                  title="No departments matched filters"
                  description="Reset Campus, Faculty, or Department filters to inspect academic delivery."
                  actionLabel="Reset Filters"
                  onAction={() => {
                    setCampusId('');
                    setFacultyId('');
                    setDepartmentId('');
                  }}
                />
              ) : (
                <>
                  <div className="md:hidden space-y-3">
                    {data.departmentBreakdown.map((dept) => (
                      <div key={dept.departmentId} className="border border-[#E2E8F0] rounded-lg p-3.5 space-y-1.5 text-sm">
                        <p className="font-semibold text-[#16324F]">{dept.departmentName}</p>
                        <div className="grid grid-cols-2 gap-2 text-xs text-[#475569]">
                          <span>Enrolled Seats: <strong className="font-mono tabular-nums text-[#16324F]">{dept.enrolledCount}</strong></span>
                          <span>Attendance: <strong className="font-mono tabular-nums text-[#16324F]">{dept.avgAttendancePct}%</strong></span>
                          <span>Published Courses: <strong className="font-mono tabular-nums text-[#16324F]">{dept.coursesPublished}</strong></span>
                          <span>Published Sheets: <strong className="font-mono tabular-nums text-[#16324F]">{dept.gradeSheetsPublished}</strong></span>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] text-xs text-[#475569]">
                          <th className="py-2 pr-4">Department</th>
                          <th className="py-2 pr-4 text-right">Enrolled Seats</th>
                          <th className="py-2 pr-4 text-right">Avg Attendance</th>
                          <th className="py-2 pr-4 text-right">Published Courses</th>
                          <th className="py-2 text-right">Published Grade Sheets</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0]">
                        {data.departmentBreakdown.map((dept) => (
                          <tr key={dept.departmentId} className="hover:bg-[#F5F7FA]/60">
                            <td className="py-2.5 pr-4 font-medium text-[#16324F]">{dept.departmentName}</td>
                            <td className="py-2.5 pr-4 text-right font-mono tabular-nums">{dept.enrolledCount}</td>
                            <td className="py-2.5 pr-4 text-right font-mono tabular-nums">{dept.avgAttendancePct}%</td>
                            <td className="py-2.5 pr-4 text-right font-mono tabular-nums">{dept.coursesPublished}</td>
                            <td className="py-2.5 text-right font-mono tabular-nums">{dept.gradeSheetsPublished}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>
          )}

          <div className={`grid grid-cols-1 ${initialView === 'overview' ? 'lg:grid-cols-2' : 'lg:grid-cols-1'} gap-6`}>
            {initialView !== 'operations' && (
              <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 min-w-0">
                <h2 className="text-base font-bold text-[#16324F] pb-3 border-b border-[#E2E8F0]">
                  Departmental Attendance & Enrollment Overview
                </h2>
                {data.departmentBreakdown.length === 0 ? (
                  <div className="mt-4">
                    <EmptyState
                      title="No departments matched filters"
                      description="Reset Campus, Faculty, or Department filters to view aggregate metrics."
                      actionLabel="Reset Filters"
                      onAction={() => {
                        setCampusId('');
                        setFacultyId('');
                        setDepartmentId('');
                      }}
                    />
                  </div>
                ) : (
                  <div className="mt-4 w-full min-w-0" style={{ height: 280 }}>
                    <ResponsiveContainer width="100%" height={280} minWidth={0}>
                      <BarChart data={data.departmentBreakdown} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="departmentName" tick={{ fontSize: 12, fill: '#172B3A' }} />
                        <YAxis tick={{ fontSize: 12, fill: '#475569' }} />
                        <Tooltip />
                        <Bar dataKey="avgAttendancePct" name="Avg Attendance %" fill="#16324F" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="enrolledCount" name="Enrolled Seats" fill="#256D85" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </section>
            )}

            {initialView !== 'academics' && (
              <section className="bg-white border border-[#E2E8F0] rounded-lg p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#E2E8F0]">
                  <h2 className="text-base font-bold text-[#16324F]">
                    Simulated Challan & Technology Health
                  </h2>
                  <button
                    type="button"
                    onClick={() => setSelectedMetricKey('fee_reconciliation')}
                    className="text-xs font-medium text-[#1D5B70] hover:underline whitespace-nowrap"
                  >
                    Inspect Fee Trend
                  </button>
                </div>
                <div className="divide-y divide-[#E2E8F0] text-sm">
                  {data.financeBreakdown
                    .filter((f) => f.count > 0)
                    .map((f) => {
                      const sharePct = totalChallansCount > 0 ? Math.round((f.count / totalChallansCount) * 100) : 0;
                      return (
                        <div key={f.state} className="py-2.5 flex flex-wrap items-center justify-between gap-2">
                          <span className="font-medium text-[#16324F]">{f.state}</span>
                          <span className="font-mono tabular-nums text-[#172B3A] whitespace-nowrap">
                            {f.count} challan(s) ({sharePct}%) · {formatPkrFromPaisa(f.totalPaisa)}
                          </span>
                        </div>
                      );
                    })}
                </div>
                <div className="pt-3 border-t border-[#E2E8F0] text-xs text-[#475569] space-y-1">
                  <p>API Runtime: <strong className="text-[#14724E]">{data.platformHealth.apiStatus}</strong></p>
                  <p>Persistence Adapter: <span className="font-mono">{data.platformHealth.persistenceBackend}</span></p>
                  <p>Offline Draft Queue: <strong className="text-[#14724E]">{data.platformHealth.offlineDraftQueueSupported ? 'Enabled' : 'Disabled'}</strong></p>
                  <p>Audit Events Logged: <span className="font-mono tabular-nums">{data.platformHealth.auditEventsRecorded}</span></p>
                  <p>Snapshot Freshness: <span className="font-mono">{new Date(data.meta.lastUpdated).toLocaleString()}</span></p>
                </div>
              </section>
            )}
          </div>
        </div>
      ) : null}

      <VcKpiDrilldownModal
        metricKey={selectedMetricKey}
        allKpis={data?.kpis || []}
        termId={termId}
        campusId={campusId}
        facultyId={facultyId}
        departmentId={departmentId}
        onSelectMetric={(nextKey) => setSelectedMetricKey(nextKey)}
        onClose={() => setSelectedMetricKey(null)}
        onResetFilters={() => {
          setCampusId('');
          setFacultyId('');
          setDepartmentId('');
        }}
        onAuditedExportSuccess={(msg) => {
          setExportError(null);
          setExportNotice(msg);
        }}
        onAuditedExportError={(msg) => {
          setExportNotice(null);
          setExportError(msg);
        }}
      />
    </AppShell>
  );
};
