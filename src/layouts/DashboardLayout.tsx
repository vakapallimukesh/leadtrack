import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import type { NavSectionId } from '../types/common';
import type { AuthUser } from '../types/auth';
import { APP_METADATA } from '../utils/constants';
import { Header } from '../components/Header';
import { Sidebar } from '../components/Sidebar';
import './DashboardLayout.css';

interface DashboardLayoutProps {
  readonly activeSection: NavSectionId;
  readonly pageTitle: string;
  readonly pageSubtitle?: string;
  readonly searchQuery: string;
  readonly onSearchChange: (value: string) => void;
  readonly onSelectSection: (section: NavSectionId) => void;
  readonly onLogoutClick: () => void;
  readonly statusNotice: string | null;
  readonly onDismissNotice: () => void;
  readonly user?: AuthUser | null;
  readonly children: ReactNode;
}

const SIDEBAR_ID = 'leadtrack-sidebar';
const MOBILE_BREAKPOINT_QUERY = '(max-width: 63.99rem)';

export function DashboardLayout({
  activeSection,
  pageTitle,
  pageSubtitle,
  searchQuery,
  onSearchChange,
  onSelectSection,
  onLogoutClick,
  statusNotice,
  onDismissNotice,
  user,
  children,
}: DashboardLayoutProps) {
  const [isMobileDrawer, setIsMobileDrawer] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia(MOBILE_BREAKPOINT_QUERY).matches;
  });
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const mainShellRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mediaQuery = window.matchMedia(MOBILE_BREAKPOINT_QUERY);
    const handleChange = (event: MediaQueryListEvent) => {
      setIsMobileDrawer(event.matches);
      if (!event.matches) {
        setIsSidebarOpen(false);
      }
    };

    setIsMobileDrawer(mediaQuery.matches);
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const closeDrawer = useCallback((restoreFocus = false) => {
    setIsSidebarOpen(false);
    if (restoreFocus) {
      requestAnimationFrame(() => {
        menuButtonRef.current?.focus();
      });
    }
  }, []);

  useEffect(() => {
    const shell = mainShellRef.current;
    if (!shell) return;
    shell.inert = isMobileDrawer && isSidebarOpen;
  }, [isMobileDrawer, isSidebarOpen]);

  useEffect(() => {
    if (!isMobileDrawer || !isSidebarOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeDrawer(true);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isMobileDrawer, isSidebarOpen, closeDrawer]);

  const handleSelectSection = (section: NavSectionId) => {
    onSelectSection(section);
    if (isMobileDrawer) {
      closeDrawer(false);
    }
  };

  const handleLogout = () => {
    onLogoutClick();
    if (isMobileDrawer) {
      closeDrawer(true);
    }
  };

  return (
    <div className="dashboard-shell">
      <a href="#main-heading" className="skip-link visually-hidden">
        Skip to main content
      </a>

      <Sidebar
        id={SIDEBAR_ID}
        activeSection={activeSection}
        isOpen={isSidebarOpen}
        isMobileDrawer={isMobileDrawer}
        onSelectSection={handleSelectSection}
        onClose={() => closeDrawer(true)}
        onLogoutClick={handleLogout}
        user={user}
      />

      <div className="dashboard-shell__content" ref={mainShellRef}>
        <Header
          pageTitle={pageTitle}
          pageSubtitle={pageSubtitle}
          searchQuery={searchQuery}
          onSearchChange={onSearchChange}
          isSidebarOpen={isSidebarOpen}
          sidebarId={SIDEBAR_ID}
          onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
          menuButtonRef={menuButtonRef}
          onSelectSection={handleSelectSection}
          user={user}
        />

        {statusNotice && (
          <div className="dashboard-notice" role="status" aria-live="polite">
            <span className="dashboard-notice__text">{statusNotice}</span>
            <button
              type="button"
              className="dashboard-notice__dismiss"
              onClick={onDismissNotice}
            >
              Dismiss
            </button>
          </div>
        )}

        <main className="dashboard-shell__main">{children}</main>

        <footer className="dashboard-shell__footer">
          <p className="dashboard-shell__footer-brand">
            <strong>{APP_METADATA.name}</strong> — {APP_METADATA.subtitle}
          </p>
          <p className="dashboard-shell__footer-meta">
            {APP_METADATA.projectLabel} · {APP_METADATA.phaseLabel}
          </p>
        </footer>
      </div>
    </div>
  );
}
