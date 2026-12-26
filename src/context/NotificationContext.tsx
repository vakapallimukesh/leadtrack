import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import type {
  AppNotification,
  NotificationPreferences,
  Phase7Result,
} from '../types/phase7';
import { useAuth } from '../hooks/useAuth';
import { notificationService } from '../services/notificationService';

export interface NotificationContextValue {
  readonly notifications: readonly AppNotification[];
  readonly preferences: NotificationPreferences | null;
  readonly unreadCount: number;
  readonly isLoading: boolean;
  readonly error: string | null;
  readonly refresh: () => Promise<void>;
  readonly markAsRead: (notificationId: string) => Promise<void>;
  readonly markAllAsRead: () => Promise<Phase7Result<null>>;
  readonly savePreferences: (
    prefs: Omit<NotificationPreferences, 'updatedAt'>
  ) => Promise<Phase7Result<NotificationPreferences>>;
}

export const NotificationContext = createContext<NotificationContextValue | undefined>(
  undefined
);

export function NotificationProvider({ children }: { readonly children: ReactNode }) {
  const { user, isAuthenticated } = useAuth();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const userId = isAuthenticated && user ? user.id : null;

  const refresh = useCallback(async () => {
    if (!userId) return;
    setIsLoading(true);
    try {
      const res = await notificationService.loadNotifications(userId);
      setNotifications(res.notifications);
      setPreferences(res.preferences);
      setError(res.error);
    } finally {
      setIsLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!userId) {
      setNotifications([]);
      setPreferences(null);
      setError(null);
      return;
    }
    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [userId, refresh]);

  const markAsRead = useCallback(
    async (notificationId: string) => {
      if (!userId) return;
      const res = await notificationService.markAsRead(userId, notificationId);
      if (res.ok) {
        setNotifications((prev) =>
          prev.map((n) =>
            n.id === notificationId
              ? { ...n, isRead: true, readAt: new Date().toISOString() }
              : n
          )
        );
      }
    },
    [userId]
  );

  const markAllAsRead = useCallback(async () => {
    if (!userId) return { ok: false, error: 'Not signed in.' };
    const res = await notificationService.markAllAsRead(userId);
    if (res.ok) {
      setNotifications((prev) =>
        prev.map((n) => ({ ...n, isRead: true, readAt: new Date().toISOString() }))
      );
    }
    return res;
  }, [userId]);

  const savePreferences = useCallback(
    async (prefs: Omit<NotificationPreferences, 'updatedAt'>) => {
      const res = await notificationService.savePreferences(prefs);
      if (res.ok && res.data) {
        setPreferences(res.data);
      }
      return res;
    },
    []
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );

  const value = useMemo<NotificationContextValue>(
    () => ({
      notifications,
      preferences,
      unreadCount,
      isLoading,
      error,
      refresh,
      markAsRead,
      markAllAsRead,
      savePreferences,
    }),
    [
      notifications,
      preferences,
      unreadCount,
      isLoading,
      error,
      refresh,
      markAsRead,
      markAllAsRead,
      savePreferences,
    ]
  );

  return (
    <NotificationContext.Provider value={value}>
      {children}
    </NotificationContext.Provider>
  );
}
