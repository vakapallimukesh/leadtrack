import { useEffect, useId, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type { AuthUser } from '../types/auth';
import type { NavSectionId } from '../types/common';
import { useNotifications } from '../hooks/useNotifications';
import { DEMO_USER } from '../utils/constants';
import { formatIstDateTime } from '../utils/istDate';
import { BellIcon, MenuIcon, SearchIcon } from './Icons';
import './Header.css';

interface HeaderProps {
  readonly pageTitle: string;
  readonly pageSubtitle?: string;
  readonly searchQuery: string;
  readonly onSearchChange: (value: string) => void;
  readonly isSidebarOpen: boolean;
  readonly sidebarId: string;
  readonly onToggleSidebar: () => void;
  readonly menuButtonRef: RefObject<HTMLButtonElement | null>;
  readonly onSelectSection?: (section: NavSectionId) => void;
  readonly user?: AuthUser | null;
}

export function Header({
  pageTitle,
  pageSubtitle,
  searchQuery,
  onSearchChange,
  isSidebarOpen,
  sidebarId,
  onToggleSidebar,
  menuButtonRef,
  onSelectSection,
  user,
}: HeaderProps) {
  const displayName = user?.name ?? DEMO_USER.name;
  const displayRole = user?.roleLabel ?? DEMO_USER.role;
  const displayInitials = user?.initials ?? DEMO_USER.initials;
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const notificationWrapperRef = useRef<HTMLDivElement>(null);
  const searchInputId = useId();
  const notificationsPanelId = useId();
  const { notifications, unreadCount, markAsRead, markAllAsRead } = useNotifications();
  const recentNotifications = notifications.slice(0, 6);

  useEffect(() => {
    if (!notificationsOpen) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (
        notificationWrapperRef.current &&
        event.target instanceof Node &&
        !notificationWrapperRef.current.contains(event.target)
      ) {
        setNotificationsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setNotificationsOpen(false);
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [notificationsOpen]);

  return (
    <header className="topbar">
      <div className="topbar__left">
        <button
          ref={menuButtonRef}
          type="button"
          className="topbar__menu-btn"
          aria-label="Open navigation menu"
          aria-expanded={isSidebarOpen}
          aria-controls={sidebarId}
          onClick={onToggleSidebar}
        >
          <MenuIcon size={20} />
        </button>

        <div className="topbar__heading">
          <h1 id="main-heading" className="topbar__title" tabIndex={-1}>
            {pageTitle}
          </h1>
          {pageSubtitle && (
            <p className="topbar__subtitle">{pageSubtitle}</p>
          )}
        </div>
      </div>

      <div className="topbar__right">
        <form
          className="topbar__search"
          role="search"
          onSubmit={(event) => event.preventDefault()}
        >
          <label htmlFor={searchInputId} className="visually-hidden">
            Search dashboard items
          </label>
          <span className="topbar__search-icon" aria-hidden="true">
            <SearchIcon size={16} />
          </span>
          <input
            id={searchInputId}
            type="search"
            className="topbar__search-input"
            placeholder={
              user?.role === 'master_admin'
                ? 'Search DOs, agents, products...'
                : 'Search leads, meetings...'
            }
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
            autoComplete="off"
          />
        </form>

        <div className="topbar__notif-wrap" ref={notificationWrapperRef}>
          <button
            type="button"
            className="topbar__icon-btn"
            aria-label={`Notifications (${unreadCount} unread)`}
            aria-expanded={notificationsOpen}
            aria-controls={notificationsPanelId}
            onClick={() => setNotificationsOpen((prev) => !prev)}
          >
            <BellIcon size={19} />
            {unreadCount > 0 && (
              <span className="topbar__notif-dot" aria-hidden="true" />
            )}
          </button>

          {notificationsOpen && (
            <div
              id={notificationsPanelId}
              className="notif-panel"
              role="region"
              aria-label="Notifications"
            >
              <div className="notif-panel__header">
                <h2 className="notif-panel__title">
                  Notifications {unreadCount > 0 ? `(${unreadCount})` : ''}
                </h2>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    className="notif-panel__badge"
                    style={{ border: 'none', cursor: 'pointer' }}
                    onClick={() => void markAllAsRead()}
                  >
                    Mark all read
                  </button>
                )}
              </div>
              {recentNotifications.length > 0 ? (
                <ul className="notif-panel__list" role="list">
                  {recentNotifications.map((item) => (
                    <li
                      key={item.id}
                      className={`notif-panel__item${!item.isRead ? ' notif-panel__item--unread' : ''}`}
                      onClick={() => {
                        if (!item.isRead) void markAsRead(item.id);
                      }}
                      style={{ cursor: !item.isRead ? 'pointer' : 'default' }}
                    >
                      <p className="notif-panel__item-title">{item.title}</p>
                      <p className="notif-panel__item-message">{item.message}</p>
                      <span className="notif-panel__item-time">
                        {item.notificationType} · {formatIstDateTime(item.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div style={{ padding: '1rem', fontSize: '0.82rem', color: 'var(--color-text-secondary)' }}>
                  No notifications yet.
                </div>
              )}
              {onSelectSection && (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                    padding: '0.65rem 0.9rem',
                    borderTop: '1px solid var(--color-border)',
                  }}
                >
                  <button
                    type="button"
                    className="btn-secondary btn-secondary--sm"
                    onClick={() => {
                      setNotificationsOpen(false);
                      onSelectSection('notifications');
                    }}
                  >
                    View all
                  </button>
                  <button
                    type="button"
                    className="btn-secondary btn-secondary--sm"
                    onClick={() => {
                      setNotificationsOpen(false);
                      onSelectSection('notification-settings');
                    }}
                  >
                    Preferences
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="topbar__profile" aria-label="Signed-in user profile">
          <span className="topbar__avatar" aria-hidden="true">
            {displayInitials}
          </span>
          <div className="topbar__profile-meta">
            <span className="topbar__profile-name">{displayName}</span>
            <span className="topbar__profile-role">{displayRole}</span>
          </div>
        </div>
      </div>
    </header>
  );
}
