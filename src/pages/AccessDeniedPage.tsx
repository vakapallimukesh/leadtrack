import type { UserRole } from '../types/auth';
import { ROLE_LABELS } from '../utils/roleConfig';
import { ArrowRightIcon, LockIcon } from '../components/Icons';
import { StatusBadge } from '../components/StatusBadge';
import './AccessDeniedPage.css';

interface AccessDeniedPageProps {
  readonly currentRole: UserRole;
  readonly allowedRoles: readonly UserRole[];
  readonly attemptedPath: string;
  readonly onGoToOwnDashboard: () => void;
}

export function AccessDeniedPage({
  currentRole,
  allowedRoles,
  attemptedPath,
  onGoToOwnDashboard,
}: AccessDeniedPageProps) {
  const requiredRoleNames = allowedRoles
    .map((role) => ROLE_LABELS[role])
    .join(', ');

  return (
    <section className="access-denied" aria-labelledby="access-denied-heading">
      <div className="access-denied__icon" aria-hidden="true">
        <LockIcon size={28} />
      </div>

      <StatusBadge label="Restricted Role Route" tone="subtle" />

      <h2 id="access-denied-heading" className="access-denied__title">
        Access restricted for your role
      </h2>

      <p className="access-denied__desc">
        You attempted to open <code>{attemptedPath}</code> while signed in as{' '}
        <strong>{ROLE_LABELS[currentRole]}</strong>. This route is reserved for{' '}
        <strong>{requiredRoleNames}</strong>.
      </p>

      <p className="access-denied__note">
        Security note: Frontend route guards only manage UI navigation. Real
        authorization will be enforced server-side with Supabase Row Level
        Security in a later phase.
      </p>

      <button
        type="button"
        className="btn-primary"
        onClick={onGoToOwnDashboard}
      >
        Return to My Dashboard
        <ArrowRightIcon size={16} />
      </button>
    </section>
  );
}
