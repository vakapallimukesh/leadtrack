import { useMemo, useState } from 'react';
import { NOTIFICATION_CATEGORIES, type NotificationCategory } from '../types/phase7';
import type { NavSectionId } from '../types/common';
import { useAdminData } from '../hooks/useAdminData';
import { useNotifications } from '../hooks/useNotifications';
import { formatIstDateTime } from '../utils/istDate';
import { AlertCircleIcon, InboxEmptyIcon, RefreshIcon } from '../components/Icons';
import './AdminShared.css';
import './AgentDashboard.css';

interface NotificationsPageProps {
  readonly onNavigate: (section: NavSectionId) => void;
}

export function NotificationsPage({ onNavigate }: NotificationsPageProps) {
  const {
    notifications,
    unreadCount,
    isLoading,
    error,
    refresh,
    markAsRead,
    markAllAsRead,
  } = useNotifications();
  const { notify } = useAdminData();

  const [categoryFilter, setCategoryFilter] = useState<'ALL' | NotificationCategory>('ALL');
  const [unreadOnly, setUnreadOnly] = useState(false);

  const filtered = useMemo(
    () =>
      notifications.filter((n) => {
        if (categoryFilter !== 'ALL' && n.notificationType !== categoryFilter) return false;
        if (unreadOnly && n.isRead) return false;
        return true;
      }),
    [notifications, categoryFilter, unreadOnly]
  );

  const handleMarkAll = async () => {
    const res = await markAllAsRead();
    if (!res.ok) notify('error', 'Failed', res.error);
    else notify('success', 'Updated', res.message);
  };

  return (
    <div className="admin-page">
      <section className="admin-banner">
        <div className="admin-banner__copy">
          <h2 className="admin-banner__title">Notification Center</h2>
          <p className="admin-banner__desc">
            Centralized, role-scoped alerts from Supabase. You currently have{' '}
            <strong>{unreadCount}</strong> unread notification
            {unreadCount === 1 ? '' : 's'}.
          </p>
        </div>

        <div className="agent-filter-group">
          <button
            type="button"
            className="btn-secondary"
            onClick={() => void refresh()}
            disabled={isLoading}
          >
            <RefreshIcon size={15} />
            Refresh
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={() => onNavigate('notification-settings')}
          >
            Preferences
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => void handleMarkAll()}
            disabled={unreadCount === 0}
          >
            Mark All Read
          </button>
        </div>
      </section>

      {error && (
        <div className="agent-warning-banner agent-warning-banner--error" role="alert">
          <AlertCircleIcon size={18} />
          <span>{error}</span>
        </div>
      )}

      <section className="panel">
        <div className="agent-toolbar-row" style={{ marginBlockEnd: '1rem' }}>
          <select
            className="admin-select"
            aria-label="Filter by notification category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | NotificationCategory)}
          >
            <option value="ALL">All Categories</option>
            {NOTIFICATION_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c.replace('_', ' ')}
              </option>
            ))}
          </select>

          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.875rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={unreadOnly}
              onChange={(e) => setUnreadOnly(e.target.checked)}
            />
            <span>Unread only</span>
          </label>
        </div>

        {filtered.length > 0 ? (
          <div>
            {filtered.map((n) => (
              <div
                key={n.id}
                className="agent-list-row"
                style={{
                  backgroundColor: !n.isRead ? 'var(--blue-50)' : undefined,
                  paddingInline: !n.isRead ? '0.85rem' : undefined,
                  borderRadius: !n.isRead ? '0.5rem' : undefined,
                }}
              >
                <div className="agent-list-row__top">
                  <span className="agent-list-row__title">{n.title}</span>
                  <div className="agent-filter-group">
                    <span className="pill pill--warning">
                      {n.notificationType.replace('_', ' ')}
                    </span>
                    {!n.isRead && (
                      <button
                        type="button"
                        className="btn-secondary btn-secondary--sm"
                        onClick={() => void markAsRead(n.id)}
                      >
                        Mark Read
                      </button>
                    )}
                  </div>
                </div>
                <span style={{ fontSize: '0.875rem', color: 'var(--color-text-primary)' }}>
                  {n.message}
                </span>
                <span className="agent-list-row__meta">
                  {formatIstDateTime(n.createdAt)}
                  {n.isRead && n.readAt ? ` · Read ${formatIstDateTime(n.readAt)}` : ' · Unread'}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="empty-state">
            <span className="empty-state__icon" aria-hidden="true">
              <InboxEmptyIcon size={24} />
            </span>
            <p className="empty-state__title">No notifications found</p>
            <p className="empty-state__desc">
              New follow-up reminders, meeting updates, and account alerts will appear here.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
