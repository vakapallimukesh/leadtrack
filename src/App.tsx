import { useCallback, useEffect, useState } from 'react';
import type { NavSectionId } from './types/common';
import type { UserRole } from './types/auth';
import {
  AGENT_NAV_ITEMS,
  APP_METADATA,
  DO_NAV_ITEMS,
  MASTER_ADMIN_NAV_ITEMS,
  NAV_ITEMS,
  SECTION_PLACEHOLDERS,
} from './utils/constants';
import {
  ROLE_DASHBOARD_CONFIGS,
  ROLE_DASHBOARD_PATHS,
} from './utils/roleConfig';
import { AdminDataProvider } from './context/AdminDataContext';
import { AgentDataProvider } from './context/AgentDataContext';
import { DoDataProvider } from './context/DoDataContext';
import { NotificationProvider } from './context/NotificationContext';
import { useAdminData } from './hooks/useAdminData';
import { useAgentData } from './hooks/useAgentData';
import { useAuth } from './hooks/useAuth';
import { useRouter } from './hooks/useRouter';
import {
  clearCatalogCacheForUser,
  clearQueuedLeadsForUser,
  getUnsyncedCountForUser,
} from './services/offlineLeadQueue';
import { Modal } from './components/Modal';
import { ProtectedRoute } from './components/ProtectedRoute';
import { ToastContainer } from './components/ToastContainer';
import { DashboardLayout } from './layouts/DashboardLayout';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { AdvancedAnalyticsPage } from './pages/AdvancedAnalyticsPage';
import { LeadAssignmentsPage } from './pages/LeadAssignmentsPage';
import { NotificationSettingsPage } from './pages/NotificationSettingsPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { AdminSettingsPage } from './pages/AdminSettingsPage';
import { AgentAddLeadPage } from './pages/AgentAddLeadPage';
import { AgentDashboardPage } from './pages/AgentDashboardPage';
import { AgentFollowUpsPage } from './pages/AgentFollowUpsPage';
import { AgentLeadsPage } from './pages/AgentLeadsPage';
import { AgentMeetingsPage } from './pages/AgentMeetingsPage';
import { AgentPerformancePage } from './pages/AgentPerformancePage';
import { AgentPipelinePage } from './pages/AgentPipelinePage';
import { AgentProfilePage } from './pages/AgentProfilePage';
import { DoAgentsPage } from './pages/DoAgentsPage';
import { DoDashboardPage } from './pages/DoDashboardPage';
import { DoMeetingsPage } from './pages/DoMeetingsPage';
import { DoReportsPage } from './pages/DoReportsPage';
import { DoTargetsPage } from './pages/DoTargetsPage';
import { LoginPage } from './pages/LoginPage';
import { ManageAgentsPage } from './pages/ManageAgentsPage';
import { ManageDosPage } from './pages/ManageDosPage';
import { ManageLeadStagesPage } from './pages/ManageLeadStagesPage';
import { ManageLeadSourcesPage } from './pages/ManageLeadSourcesPage';
import { AdminTargetsPage } from './pages/AdminTargetsPage';
import { AdminMeetingsPage } from './pages/AdminMeetingsPage';
import { LeadDetailPage } from './pages/LeadDetailPage';
import { ManageProductsPage } from './pages/ManageProductsPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { SectionPlaceholderPage } from './pages/SectionPlaceholderPage';
import { SetupPasswordPage } from './pages/SetupPasswordPage';
import { WelcomePage } from './pages/WelcomePage';

const SECTION_PATHS: Readonly<Record<Exclude<NavSectionId, 'dashboard'>, string>> = {
  overview: '/overview',
  leads: '/leads',
  meetings: '/meetings',
  targets: '/targets',
  reports: '/reports',
  settings: '/settings',
  'admin-dos': '/admin/dos',
  'admin-agents': '/admin/agents',
  'admin-products': '/admin/products',
  'admin-stages': '/admin/lead-stages',
  'admin-lead-sources': '/admin/lead-sources',
  'admin-targets': '/admin/targets',
  'admin-meetings': '/admin/meetings',
  'do-agents': '/do/agents',
  'do-targets': '/do/targets',
  'do-meetings': '/do/meetings',
  'do-reports': '/do/reports',
  'agent-leads': '/agent/leads',
  'agent-add-lead': '/agent/add-customer',
  'agent-pipeline': '/agent/pipeline',
  'agent-follow-ups': '/agent/follow-ups',
  'agent-meetings': '/agent/meetings',
  'agent-performance': '/agent/performance',
  'agent-profile': '/agent/profile',
  notifications: '/notifications',
  'notification-settings': '/notifications/settings',
  'lead-assignments': '/assignments',
  'advanced-analytics': '/analytics',
};

const ROLE_ROUTE_ALLOWLIST: Readonly<Record<string, readonly UserRole[]>> = {
  [ROLE_DASHBOARD_PATHS.master_admin]: ['master_admin'],
  '/admin/dos': ['master_admin'],
  '/admin/agents': ['master_admin'],
  '/admin/products': ['master_admin'],
  '/admin/lead-stages': ['master_admin'],
  '/admin/lead-sources': ['master_admin'],
  '/admin/targets': ['master_admin'],
  '/admin/meetings': ['master_admin'],
  [ROLE_DASHBOARD_PATHS.development_officer]: ['development_officer'],
  '/do/agents': ['development_officer'],
  '/do/targets': ['development_officer'],
  '/do/meetings': ['development_officer'],
  '/do/reports': ['development_officer'],
  [ROLE_DASHBOARD_PATHS.agent]: ['agent'],
  '/agent/leads': ['agent'],
  '/agent/add-customer': ['agent'],
  '/agent/pipeline': ['agent'],
  '/agent/follow-ups': ['agent'],
  '/agent/meetings': ['agent'],
  '/agent/performance': ['agent'],
  '/agent/profile': ['agent'],
  '/assignments': ['master_admin', 'development_officer'],
  '/analytics': ['master_admin', 'development_officer'],
};

function getActiveSectionFromPath(
  pathname: string,
  roleDashboardPath: string
): NavSectionId {
  if (pathname === roleDashboardPath || pathname === '/dashboard') {
    return 'dashboard';
  }
  if (pathname === '/admin/dos') return 'admin-dos';
  if (pathname === '/admin/agents') return 'admin-agents';
  if (pathname === '/admin/products') return 'admin-products';
  if (pathname === '/admin/lead-stages') return 'admin-stages';
  if (pathname === '/admin/lead-sources') return 'admin-lead-sources';
  if (pathname === '/admin/targets') return 'admin-targets';
  if (pathname === '/admin/meetings') return 'admin-meetings';
  if (pathname === '/do/agents') return 'do-agents';
  if (pathname === '/do/targets') return 'do-targets';
  if (pathname === '/do/meetings') return 'do-meetings';
  if (pathname === '/do/reports') return 'do-reports';
  if (pathname === '/agent/leads') return 'agent-leads';
  if (pathname === '/agent/add-customer') return 'agent-add-lead';
  if (pathname === '/agent/pipeline') return 'agent-pipeline';
  if (pathname === '/agent/follow-ups') return 'agent-follow-ups';
  if (pathname === '/agent/meetings') return 'agent-meetings';
  if (pathname === '/agent/performance') return 'agent-performance';
  if (pathname === '/agent/profile') return 'agent-profile';
  if (pathname === '/notifications') return 'notifications';
  if (pathname === '/notifications/settings') return 'notification-settings';
  if (pathname === '/assignments') return 'lead-assignments';
  if (pathname === '/analytics') return 'advanced-analytics';
  if (pathname === '/overview') return 'overview';
  if (pathname === '/leads') return 'leads';
  if (pathname === '/meetings') return 'meetings';
  if (pathname === '/targets') return 'targets';
  if (pathname === '/reports') return 'reports';
  if (pathname === '/settings') return 'settings';
  return 'dashboard';
}

function AppShell() {
  const { user, isAuthenticated, isInitializing, logout } = useAuth();
  const { toasts, dismissToast, notify } = useAdminData();
  const { syncOfflineLeads } = useAgentData();
  const { pathname, navigate } = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [loginNotice, setLoginNotice] = useState<string | null>(null);
  const [logoutWarnCount, setLogoutWarnCount] = useState(0);
  const [isHandlingLogout, setIsHandlingLogout] = useState(false);

  const handleRedirectToLogin = useCallback(
    (message: string) => {
      setLoginNotice(message);
      navigate('/login', { replace: true });
    },
    [navigate]
  );

  useEffect(() => {
    if (isInitializing) return;

    if (pathname === '/') {
      if (isAuthenticated && user) {
        navigate(user.dashboardPath, { replace: true });
      } else {
        navigate('/login', { replace: true });
      }
      return;
    }

    if (pathname === '/login' && isAuthenticated && user) {
      navigate(user.dashboardPath, { replace: true });
      return;
    }

    if (pathname === '/dashboard' && isAuthenticated && user) {
      navigate(user.dashboardPath, { replace: true });
    }
  }, [isInitializing, isAuthenticated, user, pathname, navigate]);

  const roleDashboardPath = user?.dashboardPath ?? '/login';
  const activeSection = getActiveSectionFromPath(pathname, roleDashboardPath);
  const allowedRolesForPath = ROLE_ROUTE_ALLOWLIST[pathname];
  const isRoleBlockedRoute =
    Boolean(allowedRolesForPath) &&
    Boolean(user) &&
    !allowedRolesForPath?.includes(user!.role);

  const activeRoleConfig = user ? ROLE_DASHBOARD_CONFIGS[user.role] : null;
  const activeNavList =
    user?.role === 'master_admin'
      ? MASTER_ADMIN_NAV_ITEMS
      : user?.role === 'development_officer'
        ? DO_NAV_ITEMS
        : user?.role === 'agent'
          ? AGENT_NAV_ITEMS
          : NAV_ITEMS;
  const activeNav = activeNavList.find((item) => item.id === activeSection);

  const pageTitle = !isAuthenticated || pathname === '/login'
    ? 'Sign In'
    : isRoleBlockedRoute
      ? 'Access Restricted'
      : activeSection === 'dashboard' && activeRoleConfig
        ? activeRoleConfig.headerTitle
        : (activeNav?.label ?? 'Dashboard');

  const pageSubtitle = !isAuthenticated || pathname === '/login'
    ? undefined
    : isRoleBlockedRoute
      ? 'You do not have permission to open this role route'
      : activeSection === 'dashboard' && activeRoleConfig
        ? activeRoleConfig.headerSubtitle
        : activeNav?.description;

  useEffect(() => {
    document.title = `${pageTitle} | ${APP_METADATA.name}`;
  }, [pageTitle]);

  const handleLoginSuccess = (dashboardPath: string) => {
    setLoginNotice(null);
    setStatusNotice(null);
    setSearchQuery('');
    navigate(dashboardPath, { replace: true });
  };

  const handleSelectSection = (section: NavSectionId) => {
    setStatusNotice(null);
    setSearchQuery('');
    if (section === 'dashboard') {
      navigate(user ? user.dashboardPath : '/login');
      return;
    }
    navigate(SECTION_PATHS[section]);
  };

  const finishLogout = async (discardUserQueue: boolean) => {
    const uid = user?.id ?? null;
    if (uid) {
      await clearCatalogCacheForUser(uid);
      if (discardUserQueue) {
        await clearQueuedLeadsForUser(uid);
      }
    }
    setLogoutWarnCount(0);
    await logout();
    setSearchQuery('');
    setStatusNotice(null);
    setLoginNotice('You have been signed out.');
    navigate('/login', { replace: true });
  };

  const handleLogoutClick = async () => {
    if (user?.role === 'agent') {
      const unsynced = await getUnsyncedCountForUser(user.id);
      if (unsynced > 0) {
        setLogoutWarnCount(unsynced);
        return;
      }
    }
    await finishLogout(false);
  };

  const handleSyncThenLogout = async () => {
    if (!user) return;
    setIsHandlingLogout(true);
    try {
      const summary = await syncOfflineLeads();
      const remaining = await getUnsyncedCountForUser(user.id);
      if (remaining === 0) {
        notify('success', 'Offline leads synced', summary.message);
        await finishLogout(false);
      } else {
        setLogoutWarnCount(remaining);
        notify('warning', 'Some leads could not sync', summary.message);
      }
    } finally {
      setIsHandlingLogout(false);
    }
  };

  if (isInitializing) {
    return null;
  }

  if (isAuthenticated && user?.mustChangePassword) {
    if (pathname !== '/change-password') {
      window.history.replaceState(null, '', '/change-password');
    }
    return (
      <ChangePasswordPage
        onPasswordChanged={(dashboardPath) => navigate(dashboardPath, { replace: true })}
      />
    );
  }

  if (pathname === '/setup-password') {
    return (
      <SetupPasswordPage
        onGoToLogin={() => navigate('/login', { replace: true })}
        onSetupComplete={(dashboardPath) => navigate(dashboardPath, { replace: true })}
      />
    );
  }

  if (pathname === '/login' || !isAuthenticated) {
    if (pathname !== '/login' && !isAuthenticated) {
      return (
        <ProtectedRoute
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <LoginPage
            notice={loginNotice}
            onLoginSuccess={handleLoginSuccess}
          />
        </ProtectedRoute>
      );
    }

    return (
      <LoginPage
        notice={loginNotice}
        onLoginSuccess={handleLoginSuccess}
      />
    );
  }

  const renderPageContent = () => {
    if (pathname === ROLE_DASHBOARD_PATHS.master_admin) {
      return (
        <ProtectedRoute
          allowedRoles={['master_admin']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          {user && (
            <AdminDashboardPage
              user={user}
              searchQuery={searchQuery}
              onNavigate={handleSelectSection}
            />
          )}
        </ProtectedRoute>
      );
    }

    if (pathname === '/admin/dos') {
      return (
        <ProtectedRoute
          allowedRoles={['master_admin']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <ManageDosPage globalSearch={searchQuery} />
        </ProtectedRoute>
      );
    }

    if (pathname === '/admin/agents') {
      return (
        <ProtectedRoute
          allowedRoles={['master_admin']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <ManageAgentsPage globalSearch={searchQuery} />
        </ProtectedRoute>
      );
    }

    if (pathname === '/admin/products') {
      return (
        <ProtectedRoute
          allowedRoles={['master_admin']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <ManageProductsPage globalSearch={searchQuery} />
        </ProtectedRoute>
      );
    }

    if (pathname === '/admin/lead-stages') {
      return (
        <ProtectedRoute
          allowedRoles={['master_admin']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <ManageLeadStagesPage />
        </ProtectedRoute>
      );
    }

    if (pathname === '/admin/lead-sources') {
      return (
        <ProtectedRoute
          allowedRoles={['master_admin']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <ManageLeadSourcesPage />
        </ProtectedRoute>
      );
    }

    if (pathname === '/admin/targets') {
      return (
        <ProtectedRoute
          allowedRoles={['master_admin']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <AdminTargetsPage />
        </ProtectedRoute>
      );
    }

    if (pathname === '/admin/meetings') {
      return (
        <ProtectedRoute
          allowedRoles={['master_admin']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <AdminMeetingsPage globalSearch={searchQuery} />
        </ProtectedRoute>
      );
    }

    if (pathname === '/settings' && user?.role === 'master_admin') {
      return (
        <AdminSettingsPage
          user={user}
          onNavigate={handleSelectSection}
        />
      );
    }

    if (pathname === ROLE_DASHBOARD_PATHS.development_officer) {
      return (
        <ProtectedRoute
          allowedRoles={['development_officer']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          {user && (
            <DoDashboardPage
              user={user}
              searchQuery={searchQuery}
              onNavigate={handleSelectSection}
            />
          )}
        </ProtectedRoute>
      );
    }

    if (pathname === '/do/agents') {
      return (
        <ProtectedRoute
          allowedRoles={['development_officer']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <DoAgentsPage globalSearch={searchQuery} />
        </ProtectedRoute>
      );
    }

    if (pathname === '/do/targets') {
      return (
        <ProtectedRoute
          allowedRoles={['development_officer']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <DoTargetsPage />
        </ProtectedRoute>
      );
    }

    if (pathname === '/do/meetings') {
      return (
        <ProtectedRoute
          allowedRoles={['development_officer']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <DoMeetingsPage globalSearch={searchQuery} />
        </ProtectedRoute>
      );
    }

    if (pathname === '/do/reports') {
      return (
        <ProtectedRoute
          allowedRoles={['development_officer']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <DoReportsPage />
        </ProtectedRoute>
      );
    }

    if (pathname === ROLE_DASHBOARD_PATHS.agent) {
      return (
        <ProtectedRoute
          allowedRoles={['agent']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          {user && (
            <AgentDashboardPage
              user={user}
              searchQuery={searchQuery}
              onNavigate={handleSelectSection}
            />
          )}
        </ProtectedRoute>
      );
    }

    if (pathname === '/agent/leads') {
      return (
        <ProtectedRoute
          allowedRoles={['agent']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <AgentLeadsPage globalSearch={searchQuery} onNavigate={handleSelectSection} />
        </ProtectedRoute>
      );
    }

    if (pathname === '/agent/add-customer') {
      return (
        <ProtectedRoute
          allowedRoles={['agent']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <AgentAddLeadPage onNavigate={handleSelectSection} />
        </ProtectedRoute>
      );
    }

    if (pathname === '/agent/pipeline') {
      return (
        <ProtectedRoute
          allowedRoles={['agent']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <AgentPipelinePage />
        </ProtectedRoute>
      );
    }

    if (pathname === '/agent/follow-ups') {
      return (
        <ProtectedRoute
          allowedRoles={['agent']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <AgentFollowUpsPage />
        </ProtectedRoute>
      );
    }

    if (pathname === '/agent/meetings') {
      return (
        <ProtectedRoute
          allowedRoles={['agent']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <AgentMeetingsPage />
        </ProtectedRoute>
      );
    }

    if (pathname === '/agent/performance') {
      return (
        <ProtectedRoute
          allowedRoles={['agent']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <AgentPerformancePage />
        </ProtectedRoute>
      );
    }

    if (pathname === '/agent/profile') {
      return (
        <ProtectedRoute
          allowedRoles={['agent']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <AgentProfilePage />
        </ProtectedRoute>
      );
    }

    if (pathname === '/notifications') {
      return <NotificationsPage onNavigate={handleSelectSection} />;
    }

    if (pathname === '/notifications/settings') {
      return <NotificationSettingsPage />;
    }

    if (pathname === '/assignments') {
      return (
        <ProtectedRoute
          allowedRoles={['master_admin', 'development_officer']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <LeadAssignmentsPage />
        </ProtectedRoute>
      );
    }

    if (pathname === '/analytics') {
      return (
        <ProtectedRoute
          allowedRoles={['master_admin', 'development_officer']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <AdvancedAnalyticsPage />
        </ProtectedRoute>
      );
    }

    if (pathname.startsWith('/leads/') && pathname.length > '/leads/'.length) {
      const leadId = decodeURIComponent(pathname.slice('/leads/'.length).split('/')[0] ?? '');
      return (
        <ProtectedRoute
          allowedRoles={['master_admin', 'development_officer', 'agent']}
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          <LeadDetailPage
            leadId={leadId}
            onBack={() => navigate(user ? user.dashboardPath : '/login')}
          />
        </ProtectedRoute>
      );
    }

    if (pathname === '/overview') {
      return <WelcomePage />;
    }

    if (
      activeSection !== 'dashboard' &&
      activeSection !== 'overview' &&
      activeSection !== 'admin-dos' &&
      activeSection !== 'admin-agents' &&
      activeSection !== 'admin-products' &&
      activeSection !== 'admin-stages' &&
      activeSection !== 'admin-lead-sources' &&
      activeSection !== 'admin-targets' &&
      activeSection !== 'admin-meetings' &&
      activeSection !== 'do-agents' &&
      activeSection !== 'do-targets' &&
      activeSection !== 'do-meetings' &&
      activeSection !== 'do-reports' &&
      activeSection !== 'agent-leads' &&
      activeSection !== 'agent-add-lead' &&
      activeSection !== 'agent-pipeline' &&
      activeSection !== 'agent-follow-ups' &&
      activeSection !== 'agent-meetings' &&
      activeSection !== 'agent-performance' &&
      activeSection !== 'agent-profile' &&
      activeSection !== 'notifications' &&
      activeSection !== 'notification-settings' &&
      activeSection !== 'lead-assignments' &&
      activeSection !== 'advanced-analytics' &&
      Object.values(SECTION_PATHS).includes(pathname)
    ) {
      return (
        <SectionPlaceholderPage
          section={SECTION_PLACEHOLDERS[activeSection]}
          onBackToDashboard={() => handleSelectSection('dashboard')}
        />
      );
    }

    if (user?.role === 'master_admin') {
      return (
        <AdminDashboardPage
          user={user}
          searchQuery={searchQuery}
          onNavigate={handleSelectSection}
        />
      );
    }
    if (user?.role === 'development_officer') {
      return (
        <DoDashboardPage
          user={user}
          searchQuery={searchQuery}
          onNavigate={handleSelectSection}
        />
      );
    }
    if (user) {
      return (
        <AgentDashboardPage
          user={user}
          searchQuery={searchQuery}
          onNavigate={handleSelectSection}
        />
      );
    }
    return null;
  };

  return (
    <>
      <DashboardLayout
        activeSection={activeSection}
        pageTitle={pageTitle}
        pageSubtitle={pageSubtitle}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSelectSection={handleSelectSection}
        onLogoutClick={handleLogoutClick}
        statusNotice={statusNotice}
        onDismissNotice={() => setStatusNotice(null)}
        user={user}
      >
        <ProtectedRoute
          currentPath={pathname}
          onRedirectToLogin={handleRedirectToLogin}
          onGoToOwnDashboard={(path) => navigate(path, { replace: true })}
        >
          {renderPageContent()}
        </ProtectedRoute>
      </DashboardLayout>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />

      <Modal
        isOpen={logoutWarnCount > 0}
        title="Unsynced Offline Leads"
        subtitle={`You have ${logoutWarnCount} unsynced lead${logoutWarnCount === 1 ? '' : 's'} saved on this device.`}
        size="sm"
        onClose={() => {
          if (!isHandlingLogout) setLogoutWarnCount(0);
        }}
        footer={
          <>
            <button
              type="button"
              className="btn-secondary"
              disabled={isHandlingLogout}
              onClick={() => setLogoutWarnCount(0)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn-secondary"
              disabled={isHandlingLogout}
              onClick={() => void finishLogout(true)}
            >
              Discard &amp; Log Out
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={isHandlingLogout}
              onClick={() => void handleSyncThenLogout()}
            >
              {isHandlingLogout ? 'Syncing...' : 'Sync Now & Log Out'}
            </button>
          </>
        }
      >
        <p style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)', lineHeight: 1.55 }}>
          If you log out before syncing, these leads will <strong>not</strong> sync under
          another user&apos;s account. Sync now while online, keep them safely by cancelling,
          or knowingly discard them to clear this device for the next user.
        </p>
      </Modal>
    </>
  );
}

export function App() {
  return (
    <AdminDataProvider>
      <DoDataProvider>
        <AgentDataProvider>
          <NotificationProvider>
            <AppShell />
          </NotificationProvider>
        </AgentDataProvider>
      </DoDataProvider>
    </AdminDataProvider>
  );
}

export default App;
