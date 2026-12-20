import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AuthenticatedSession, NotificationItem, RoleCode } from '../shared/types';
import { apiRequest, setMemoryAuthToken } from './apiClient';

interface AuthContextValue {
  session: AuthenticatedSession | null;
  notifications: NotificationItem[];
  loading: boolean;
  isOfflineSimulated: boolean;
  isBrowserOnline: boolean;
  effectiveOnline: boolean;
  lowDataMode: boolean;
  setOfflineSimulated: (v: boolean) => void;
  setLowDataMode: (v: boolean) => void;
  signInDemoAccount: (userId: string, assignmentId?: string) => Promise<AuthenticatedSession>;
  signOut: () => void;
  refreshMe: () => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const DEMO_USERS_LIST: Array<{
  userId: string;
  role: RoleCode;
  label: string;
  person: string;
  scope: string;
}> = [
  { userId: 'USR-STU-001', role: 'STUDENT', label: 'Student (BSCS)', person: 'Amina Karim · DEMO-2026-001', scope: 'Gilgit Campus · CS Dept' },
  { userId: 'USR-STU-002', role: 'STUDENT', label: 'Student (BBA)', person: 'Tariq Mahmood · DEMO-2026-002', scope: 'Hunza Campus · BBA Dept' },
  { userId: 'USR-FAC-001', role: 'FACULTY', label: 'Faculty Member', person: 'Dr. Salman Abbas', scope: 'CS-301, CS-305, SE-302' },
  { userId: 'USR-HOD-001', role: 'HOD', label: 'Head of Department', person: 'Prof. Dr. Nadia Baig', scope: 'CS & SE Depts' },
  { userId: 'USR-DEAN-001', role: 'DEAN', label: 'Faculty Dean', person: 'Prof. Dr. Farooq Hussain', scope: 'Faculty of Computing & IT' },
  { userId: 'USR-CTRL-001', role: 'CONTROLLER', label: 'Controller of Exams', person: 'Tariq Aziz', scope: 'University Examinations' },
  { userId: 'USR-QEC-001', role: 'QEC', label: 'Quality Enhancement (QEC)', person: 'Dr. Saima Mir', scope: 'Program Outcomes & Reviews' },
  { userId: 'USR-FIN-001', role: 'FINANCE', label: 'Finance Officer', person: 'Kamran Ali', scope: 'Fee Challans & Reconciliation' },
  { userId: 'USR-REG-001', role: 'REGISTRAR', label: 'Registrar / Admin', person: 'Zubair Shah', scope: 'Academic Lifecycle' },
  { userId: 'USR-IT-001', role: 'IT_SUPPORT', label: 'IT Support Desk', person: 'Bilal Karim', scope: 'Tickets & Account Support' },
  { userId: 'USR-SYS-001', role: 'SYSTEM_ADMIN', label: 'System Admin', person: 'Imran Raza', scope: 'Roles & Audit Logs' },
  { userId: 'USR-VC-001', role: 'VC', label: 'Vice Chancellor (Read-Only)', person: 'Prof. Dr. Aslam Khan', scope: 'Institutional Executive KPIs' },
];

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<AuthenticatedSession | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [isOfflineSimulated, setOfflineSimulated] = useState(false);
  const [isBrowserOnline, setIsBrowserOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [lowDataMode, setLowDataMode] = useState(false);

  useEffect(() => {
    const onOnline = () => setIsBrowserOnline(true);
    const onOffline = () => setIsBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (lowDataMode) {
      document.documentElement.classList.add('low-data-mode');
    } else {
      document.documentElement.classList.remove('low-data-mode');
    }
  }, [lowDataMode]);

  const refreshMe = useCallback(async () => {
    if (!session) return;
    try {
      const me = await apiRequest<{ notifications: NotificationItem[] }>('/me');
      setNotifications(me.notifications || []);
    } catch {
      // Keep existing state when offline
    }
  }, [session]);

  const signInDemoAccount = useCallback(
    async (userId: string, assignmentId?: string) => {
      setLoading(true);
      try {
        const res = await apiRequest<AuthenticatedSession>('/auth/demo-session', {
          method: 'POST',
          body: { userId, assignmentId },
        });
        setMemoryAuthToken(res.token);
        setSession(res);
        if (Array.isArray(res.notifications)) {
          setNotifications(res.notifications);
        } else {
          const me = await apiRequest<{ notifications: NotificationItem[] }>('/me');
          setNotifications(me.notifications || []);
        }
        queryClient.clear();
        return res;
      } finally {
        setLoading(false);
      }
    },
    [queryClient]
  );

  const signOut = useCallback(() => {
    setMemoryAuthToken(null);
    setSession(null);
    setNotifications([]);
    queryClient.clear();
  }, [queryClient]);

  const markNotificationRead = useCallback(async (id: string) => {
    await apiRequest(`/notifications/${id}/read`, { method: 'PATCH' });
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, deliveryState: 'Read', readAt: new Date().toISOString() } : n))
    );
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        notifications,
        loading,
        isOfflineSimulated,
        isBrowserOnline,
        effectiveOnline: isBrowserOnline && !isOfflineSimulated,
        lowDataMode,
        setOfflineSimulated,
        setLowDataMode,
        signInDemoAccount,
        signOut,
        refreshMe,
        markNotificationRead,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
