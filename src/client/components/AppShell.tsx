import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Building2,
  ClipboardCheck,
  CreditCard,
  FileSpreadsheet,
  GraduationCap,
  LayoutDashboard,
  LifeBuoy,
  ClipboardList,
  LogOut,
  Menu,
  ShieldCheck,
  Users,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { ROLE_METADATA } from '../../shared/rbac';
import type { RoleCode } from '../../shared/types';
import { DEMO_USERS_LIST, useAuth } from '../AuthContext';
import { useFocusTrap } from '../hooks/useFocusTrap';
import { AiAssistantDrawer } from './AiAssistantDrawer';
import { DemoBanner, ErrorBanner, KiuEmblem, PWAInstallButton } from './UiPrimitives';

interface NavItem {
  label: string;
  to: string;
  icon: React.FC<{ className?: string }>;
}

function getNavForRole(role: RoleCode): NavItem[] {
  switch (role) {
    case 'STUDENT':
      return [
        { label: 'Dashboard', to: '/student', icon: LayoutDashboard },
        { label: 'My Courses', to: '/student/courses', icon: BookOpen },
        { label: 'Assignments', to: '/student/assignments', icon: ClipboardCheck },
        { label: 'Attendance & Timetable', to: '/student/attendance', icon: GraduationCap },
        { label: 'Exams & Results', to: '/student/results', icon: Award },
        { label: 'Fees & Challans', to: '/student/fees', icon: CreditCard },
        { label: 'Support Desk', to: '/student/support', icon: LifeBuoy },
      ];
    case 'FACULTY':
      return [
        { label: 'Faculty Overview', to: '/faculty', icon: LayoutDashboard },
        { label: 'Course Builder', to: '/faculty/builder', icon: BookOpen },
        { label: 'Attendance Roster', to: '/faculty/attendance', icon: ClipboardCheck },
        { label: 'Assignments & Grading', to: '/faculty/grading', icon: FileSpreadsheet },
        { label: 'Quizzes', to: '/faculty/quizzes', icon: ClipboardList },
        { label: 'Gradebook Submission', to: '/faculty/gradebook', icon: Award },
      ];
    case 'HOD':
    case 'DEAN':
      return [
        { label: 'Unit Overview', to: '/academic-leadership', icon: Building2 },
        { label: 'Approval Queues', to: '/academic-leadership/approvals', icon: ClipboardCheck },
        { label: 'Workload & Outcomes', to: '/academic-leadership/workload', icon: BarChart3 },
      ];
    case 'CONTROLLER':
      return [
        { label: 'Exam Calendar & Eligibility', to: '/examinations', icon: Award },
        { label: 'Marks Validation & Release', to: '/examinations/results', icon: ShieldCheck },
      ];
    case 'QEC':
      return [
        { label: 'Surveys & Attainment', to: '/qec', icon: ClipboardCheck },
        { label: 'Program Reviews & Plans', to: '/qec/reviews', icon: BookOpen },
      ];
    case 'FINANCE':
    case 'REGISTRAR':
      return [
        { label: 'Fee Setup & Challans', to: '/finance', icon: CreditCard },
        { label: 'Payment Reconciliation', to: '/finance/reconciliation', icon: FileSpreadsheet },
        { label: 'Academic Lifecycle', to: '/finance/lifecycle', icon: Users },
      ];
    case 'IT_SUPPORT':
    case 'SYSTEM_ADMIN':
      return [
        { label: 'Ticket Triage & SLA', to: '/support-admin', icon: LifeBuoy },
        { label: 'Users & Scoped Roles', to: '/support-admin/users', icon: Users },
        { label: 'Audit Trail', to: '/support-admin/audit', icon: ShieldCheck },
      ];
    case 'VC':
      return [
        { label: 'Institutional KPIs', to: '/executive', icon: BarChart3 },
        { label: 'Academic & Exam Health', to: '/executive/academics', icon: GraduationCap },
        { label: 'Finance & Services', to: '/executive/operations', icon: Building2 },
      ];
  }
}

export const AppShell: React.FC<{ title: string; subtitle?: string; children: React.ReactNode }> = ({
  title,
  subtitle,
  children,
}) => {
  const {
    session,
    notifications,
    effectiveOnline,
    isOfflineSimulated,
    lowDataMode,
    setOfflineSimulated,
    setLowDataMode,
    signInDemoAccount,
    signOut,
    markNotificationRead,
  } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [switchingRole, setSwitchingRole] = useState(false);
  const [switchError, setSwitchError] = useState<string | null>(null);
  const notifRef = useRef<HTMLDivElement | null>(null);
  const mobileDrawerRef = useFocusTrap<HTMLDivElement>(mobileMenuOpen);

  useEffect(() => {
    if (!mobileMenuOpen && !notifOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
        setNotifOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (notifOpen && notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onPointerDown);
    };
  }, [mobileMenuOpen, notifOpen]);

  if (!session) return <>{children}</>;

  const role = session.activeAssignment.role;
  const navItems = getNavForRole(role);
  const unreadCount = notifications.filter((n) => n.deliveryState !== 'Read').length;

  const handleRoleSwitch = async (targetUserId: string) => {
    if (switchingRole || targetUserId === session.user.id) return;
    setSwitchingRole(true);
    setSwitchError(null);
    try {
      const nextSession = await signInDemoAccount(targetUserId);
      const targetPath = ROLE_METADATA[nextSession.activeAssignment.role].workspacePath;
      navigate(targetPath);
      setMobileMenuOpen(false);
    } catch (err) {
      setSwitchError(
        err instanceof Error
          ? err.message
          : 'Unable to switch demo role right now. Please try again.'
      );
    } finally {
      setSwitchingRole(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7FA] text-[#172B3A]">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:px-4 focus:py-2 focus:bg-[#16324F] focus:text-white focus:text-sm focus:font-semibold focus:rounded-md focus:outline-2 focus:outline-offset-2 focus:outline-[#D5A441]"
      >
        Skip to main content
      </a>
      <DemoBanner />

      <div className="flex flex-1 min-h-0">
        {/* Desktop Sidebar */}
        <aside className="print:hidden hidden lg:flex lg:flex-col lg:w-64 bg-[#16324F] text-white shrink-0 border-r border-slate-800">
          <div className="px-5 py-5 border-b border-white/10 flex items-center gap-3">
            <KiuEmblem className="w-9 h-9 shrink-0" />
            <div className="min-w-0">
              <p className="text-base font-bold tracking-tight truncate">KIU Campus</p>
              <p className="text-xs text-slate-200 truncate">{ROLE_METADATA[role].shortLabel} Portal</p>
            </div>
          </div>

          <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Workspace navigation">
            {navItems.map((item) => {
              const active = location.pathname === item.to;
              const Icon = item.icon;
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[#256D85] text-white'
                      : 'text-slate-200 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Demo Role Switcher (explicitly development/demo mode only) */}
          {session.demoMode && (
            <div className="p-3 border-t border-white/10 bg-[#10253B]">
              <label htmlFor="desktop-role-switcher" className="block text-xs font-medium text-[#F6D37A] mb-1.5">
                Demo Role Switcher
              </label>
              <select
                id="desktop-role-switcher"
                value={session.user.id}
                disabled={switchingRole}
                onChange={(e) => handleRoleSwitch(e.target.value)}
                className="w-full bg-[#16324F] text-white text-xs border border-white/25 rounded-md px-2.5 py-2 focus:outline-none focus:border-[#D5A441] disabled:opacity-60"
              >
                {DEMO_USERS_LIST.map((u) => (
                  <option key={u.userId} value={u.userId}>
                    {u.label} — {u.person.split(' · ')[0]}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="p-3 border-t border-white/10 space-y-2">
            <Link
              to="/"
              className="block w-full text-center px-3 py-2 text-xs font-medium text-slate-200 hover:text-white hover:bg-white/10 rounded-md transition-colors"
            >
              Public Portal (kiu.edu.pk)
            </Link>
            <button
              type="button"
              onClick={() => {
                signOut();
                navigate('/');
              }}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 hover:text-white hover:bg-white/10 rounded-md transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </div>
        </aside>

        {/* Mobile Drawer */}
        {mobileMenuOpen && (
          <div className="print:hidden fixed inset-0 z-50 lg:hidden flex" role="dialog" aria-modal="true" aria-label="Workspace navigation drawer">
            <div className="fixed inset-0 bg-black/50" onClick={() => setMobileMenuOpen(false)} aria-hidden="true" />
            <div ref={mobileDrawerRef} className="relative w-72 max-w-[85vw] bg-[#16324F] text-white flex flex-col h-full z-10">
              <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <KiuEmblem className="w-8 h-8" />
                  <span className="font-bold text-base">KIU Campus</span>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-2 min-w-[40px] min-h-[40px] flex items-center justify-center text-slate-200 hover:text-white"
                >
                  <X className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
              <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Mobile workspace navigation">
                {navItems.map((item) => {
                  const active = location.pathname === item.to;
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.to}
                      to={item.to}
                      aria-current={active ? 'page' : undefined}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-md text-sm font-medium ${
                        active ? 'bg-[#256D85] text-white' : 'text-slate-200 hover:bg-white/10'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </nav>
              <div className="p-3 border-t border-white/10 bg-[#10253B] space-y-2">
                <button
                  type="button"
                  onClick={() => setLowDataMode(!lowDataMode)}
                  aria-pressed={lowDataMode}
                  className={`w-full flex items-center justify-between px-2.5 py-2 text-xs font-medium border rounded-md transition-colors ${
                    lowDataMode
                      ? 'bg-[#256D85] text-white border-[#256D85]'
                      : 'bg-[#16324F] text-slate-200 border-white/25'
                  }`}
                >
                  <span>Low-Data Mode (Slow Networks)</span>
                  <span className="font-mono font-semibold">{lowDataMode ? 'ON' : 'OFF'}</span>
                </button>
                {session.demoMode && (
                  <>
                    <label htmlFor="mobile-role-switcher" className="block text-xs font-medium text-[#F6D37A]">
                      Demo Role Switcher
                    </label>
                    <select
                      id="mobile-role-switcher"
                      value={session.user.id}
                      disabled={switchingRole}
                      onChange={(e) => handleRoleSwitch(e.target.value)}
                      className="w-full bg-[#16324F] text-white text-xs border border-white/25 rounded-md px-2.5 py-2 disabled:opacity-60"
                    >
                      {DEMO_USERS_LIST.map((u) => (
                        <option key={u.userId} value={u.userId}>
                          {u.label} — {u.person.split(' · ')[0]}
                        </option>
                      ))}
                    </select>
                  </>
                )}
                <div className="flex items-center justify-between gap-2 pt-1">
                  <Link
                    to="/"
                    onClick={() => setMobileMenuOpen(false)}
                    className="flex-1 text-center px-2.5 py-1.5 text-xs text-slate-200 border border-white/20 rounded whitespace-nowrap"
                  >
                    Public Portal
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      signOut();
                      navigate('/');
                    }}
                    className="flex-1 px-2.5 py-1.5 text-xs text-slate-200 border border-white/20 rounded whitespace-nowrap"
                  >
                    Sign Out
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Main Workspace Area */}
        <div className="flex-1 flex flex-col min-w-0">
          <header className="print:hidden sticky top-0 z-20 bg-white/95 backdrop-blur-sm border-b border-[#E2E8F0] px-3 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden min-w-[40px] min-h-[40px] flex items-center justify-center text-[#16324F] hover:bg-[#F5F7FA] rounded-md shrink-0"
              >
                <Menu className="w-5 h-5" aria-hidden="true" />
              </button>
              <div className="min-w-0">
                <h1 className="text-base sm:text-xl font-bold text-[#16324F] leading-snug truncate sm:whitespace-normal">
                  {title}
                </h1>
                {subtitle && (
                  <p className="text-xs sm:text-sm text-[#475569] leading-snug truncate sm:whitespace-normal">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
              <PWAInstallButton />

              <button
                type="button"
                onClick={() => setLowDataMode(!lowDataMode)}
                className={`hidden sm:inline-flex items-center px-2.5 py-1.5 text-xs font-medium border rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  lowDataMode
                    ? 'bg-[#16324F] text-white border-[#16324F]'
                    : 'bg-white text-[#172B3A] border-[#CBD5E1] hover:bg-[#F5F7FA]'
                }`}
                aria-pressed={lowDataMode}
              >
                {lowDataMode ? 'Low-Data: On' : 'Low-Data: Off'}
              </button>

              <button
                type="button"
                onClick={() => setOfflineSimulated(!isOfflineSimulated)}
                aria-label={effectiveOnline ? 'Switch to simulated Offline Mode' : 'Reconnect to Online Mode'}
                aria-pressed={!effectiveOnline}
                className={`inline-flex items-center gap-1.5 min-h-[38px] px-2.5 py-1.5 text-xs font-medium border rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  effectiveOnline
                    ? 'bg-white text-[#14724E] border-[#CBD5E1] hover:bg-[#F5F7FA]'
                    : 'bg-[#92400E] text-white border-[#92400E]'
                }`}
                title="Toggle simulated Gilgit-Baltistan offline connectivity test"
              >
                {effectiveOnline ? (
                  <>
                    <Wifi className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden md:inline">Online</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Offline</span>
                  </>
                )}
              </button>

              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={() => setNotifOpen(!notifOpen)}
                  aria-expanded={notifOpen}
                  aria-label={`Notifications (${unreadCount} unread)`}
                  className="relative min-w-[38px] min-h-[38px] flex items-center justify-center p-2 text-[#16324F] hover:bg-[#F5F7FA] border border-[#E2E8F0] rounded-md transition-colors"
                >
                  <Bell className="w-4 h-4" aria-hidden="true" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 bg-[#C0392B] text-white text-[10px] font-bold rounded flex items-center justify-center tabular-nums">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div
                    role="region"
                    aria-label="Notifications feed"
                    className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white border border-[#E2E8F0] rounded-lg shadow-lg z-40 p-3"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
                      <span className="text-sm font-semibold text-[#16324F]">Notifications</span>
                      <div className="flex items-center gap-2.5">
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              notifications
                                .filter((n) => n.deliveryState !== 'Read')
                                .forEach((n) => markNotificationRead(n.id));
                            }}
                            className="text-xs font-medium text-[#1D5B70] hover:underline whitespace-nowrap"
                          >
                            Mark all read
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setNotifOpen(false)}
                          className="text-xs font-medium text-[#475569] hover:text-[#16324F] whitespace-nowrap"
                        >
                          Close
                        </button>
                      </div>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-[#E2E8F0]">
                      {notifications.length === 0 ? (
                        <p className="py-4 text-xs text-[#475569] text-center">No notifications yet.</p>
                      ) : (
                        notifications.map((n) => (
                          <div key={n.id} className={`py-2.5 text-xs ${n.deliveryState !== 'Read' ? 'bg-[#F5F7FA]/60 -mx-1 px-1 rounded' : ''}`}>
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-[#16324F]">{n.title}</span>
                              {n.deliveryState !== 'Read' && (
                                <button
                                  type="button"
                                  onClick={() => markNotificationRead(n.id)}
                                  className="text-[#1D5B70] font-medium hover:underline shrink-0 whitespace-nowrap"
                                >
                                  Mark read
                                </button>
                              )}
                            </div>
                            <p className="mt-0.5 text-[#475569]">{n.message}</p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="hidden md:flex flex-col items-end text-right">
                <span className="text-xs font-semibold text-[#16324F] truncate max-w-[180px]">
                  {session.user.displayName}
                </span>
                <span className="text-[11px] text-[#475569] font-mono">
                  {session.studentProfile?.studentNumber || session.staffProfile?.staffNumber || ROLE_METADATA[role].shortLabel}
                </span>
              </div>
            </div>
          </header>

          {!effectiveOnline && (
            <div className="print:hidden bg-[#92400E] text-white px-4 sm:px-6 py-2 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2">
              <span>
                Offline Mode active — read-only cached data displayed. Local drafts and attendance logs queue on this device and require KIU server confirmation.
              </span>
              {isOfflineSimulated && (
                <button
                  type="button"
                  onClick={() => setOfflineSimulated(false)}
                  className="px-2.5 py-1 bg-white text-[#16324F] font-semibold rounded text-xs whitespace-nowrap"
                >
                  Reconnect Now
                </button>
              )}
            </div>
          )}

          <main
            id="main-content"
            tabIndex={-1}
            className="flex-1 p-4 sm:p-6 pb-24 sm:pb-20 max-w-7xl w-full mx-auto space-y-6 focus:outline-none"
          >
            {switchError && (
              <ErrorBanner message={switchError} onRetry={() => setSwitchError(null)} retryLabel="Dismiss" />
            )}
            {children}
          </main>
        </div>
      </div>
      <AiAssistantDrawer />
    </div>
  );
};

