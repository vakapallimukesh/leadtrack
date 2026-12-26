import { useEffect, useRef } from 'react';
import type { NavItem, NavSectionId } from '../types/common';
import type { AuthUser } from '../types/auth';
import {
  AGENT_NAV_ITEMS,
  APP_METADATA,
  DO_NAV_ITEMS,
  MASTER_ADMIN_NAV_ITEMS,
  NAV_ITEMS,
} from '../utils/constants';
import { BrandMark } from './BrandMark';
import { CloseIcon, NavIcon } from './Icons';
import './Sidebar.css';

interface SidebarProps {
  readonly id?: string;
  readonly activeSection: NavSectionId;
  readonly isOpen: boolean;
  readonly isMobileDrawer: boolean;
  readonly onSelectSection: (section: NavSectionId) => void;
  readonly onClose: () => void;
  readonly onLogoutClick: () => void;
  readonly user?: AuthUser | null;
}

export function Sidebar({
  id = 'app-sidebar',
  activeSection,
  isOpen,
  isMobileDrawer,
  onSelectSection,
  onClose,
  onLogoutClick,
  user,
}: SidebarProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (isMobileDrawer && isOpen) {
      closeButtonRef.current?.focus();
    }
  }, [isMobileDrawer, isOpen]);

  const activeNavList =
    user?.role === 'master_admin'
      ? MASTER_ADMIN_NAV_ITEMS
      : user?.role === 'development_officer'
        ? DO_NAV_ITEMS
        : user?.role === 'agent'
          ? AGENT_NAV_ITEMS
          : NAV_ITEMS;
  const mainItems = activeNavList.filter((item) => item.group === 'main');
  const workspaceItems = activeNavList.filter((item) => item.group === 'workspace');

  const renderNavItem = (item: NavItem) => {
    const isActive = item.id === activeSection;
    return (
      <li key={item.id}>
        <button
          type="button"
          className={`sidebar__link${isActive ? ' sidebar__link--active' : ''}`}
          aria-current={isActive ? 'page' : undefined}
          onClick={() => onSelectSection(item.id)}
        >
          <span className="sidebar__link-icon">
            <NavIcon name={item.icon} size={18} />
          </span>
          <span className="sidebar__link-label">{item.label}</span>
          {item.badge && <span className="sidebar__link-badge">{item.badge}</span>}
        </button>
      </li>
    );
  };

  return (
    <>
      {isMobileDrawer && isOpen && (
        <div
          className="sidebar-backdrop"
          aria-hidden="true"
          onClick={onClose}
        />
      )}

      <aside
        id={id}
        className={`sidebar${isOpen ? ' sidebar--open' : ''}`}
        role={isMobileDrawer ? 'dialog' : undefined}
        aria-modal={isMobileDrawer && isOpen ? true : undefined}
        aria-label={isMobileDrawer ? 'Navigation drawer' : 'Sidebar navigation'}
      >
        <div className="sidebar__header">
          <button
            type="button"
            className="sidebar__brand"
            onClick={() => onSelectSection('dashboard')}
          >
            <BrandMark size={34} decorative />
            <span className="sidebar__brand-text">
              <span className="sidebar__brand-name">{APP_METADATA.name}</span>
              <span className="sidebar__brand-tag">Smart CRM</span>
            </span>
          </button>

          <button
            ref={closeButtonRef}
            type="button"
            className="sidebar__close-btn"
            aria-label="Close navigation menu"
            onClick={onClose}
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <nav className="sidebar__nav" aria-label="Primary">
          <div className="sidebar__group">
            <p className="sidebar__group-label" id="nav-group-main">
              Main Menu
            </p>
            <ul
              className="sidebar__list"
              aria-labelledby="nav-group-main"
              role="list"
            >
              {mainItems.map(renderNavItem)}
            </ul>
          </div>

          <div className="sidebar__group">
            <p className="sidebar__group-label" id="nav-group-workspace">
              Workspace
            </p>
            <ul
              className="sidebar__list"
              aria-labelledby="nav-group-workspace"
              role="list"
            >
              {workspaceItems.map(renderNavItem)}
            </ul>
          </div>
        </nav>

        <div className="sidebar__footer">
          <div className="sidebar__phase-card">
            <p className="sidebar__phase-title">
              {user ? user.roleLabel : APP_METADATA.phaseLabel}
            </p>
            <p className="sidebar__phase-desc">
              {user
                ? 'Supabase backend · RLS enabled'
                : 'Sign in with Supabase to continue'}
            </p>
          </div>

          <button
            type="button"
            className="sidebar__logout"
            onClick={onLogoutClick}
          >
            <span className="sidebar__link-icon">
              <NavIcon name="logout" size={18} />
            </span>
            <span className="sidebar__link-label">Logout</span>
          </button>
        </div>
      </aside>
    </>
  );
}
