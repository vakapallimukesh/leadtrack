import { useEffect } from 'react';
import type { ReactNode } from 'react';
import type { UserRole } from '../types/auth';
import { useAuth } from '../hooks/useAuth';
import { AccessDeniedPage } from '../pages/AccessDeniedPage';

interface ProtectedRouteProps {
  readonly allowedRoles?: readonly UserRole[];
  readonly currentPath: string;
  readonly onRedirectToLogin: (message: string) => void;
  readonly onGoToOwnDashboard: (dashboardPath: string) => void;
  readonly children: ReactNode;
}

/**
 * Frontend route guard for UI navigation protection.
 * NOTE: Client-side guards are for UX and navigation control only; real
 * authorization must be enforced server-side (e.g., Supabase Auth + RLS).
 */
export function ProtectedRoute({
  allowedRoles,
  currentPath,
  onRedirectToLogin,
  onGoToOwnDashboard,
  children,
}: ProtectedRouteProps) {
  const { isAuthenticated, isInitializing, user } = useAuth();

  useEffect(() => {
    if (!isInitializing && !isAuthenticated) {
      onRedirectToLogin('Please sign in to access that page.');
    }
  }, [isInitializing, isAuthenticated, onRedirectToLogin]);

  if (isInitializing || !isAuthenticated || !user) {
    return null;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return (
      <AccessDeniedPage
        currentRole={user.role}
        allowedRoles={allowedRoles}
        attemptedPath={currentPath}
        onGoToOwnDashboard={() => onGoToOwnDashboard(user.dashboardPath)}
      />
    );
  }

  return <>{children}</>;
}
