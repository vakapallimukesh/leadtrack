import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { getSupabaseAccessToken, getSupabaseConfig } from '../lib/supabaseConfig';
import { APP_METADATA } from '../utils/constants';
import { ROLE_DASHBOARD_PATHS, ROLE_LABELS } from '../utils/roleConfig';
import type { UserRole } from '../types/auth';
import { useAuth } from '../hooks/useAuth';
import { BrandMark } from '../components/BrandMark';
import {
  AlertCircleIcon,
  ArrowRightIcon,
  EyeIcon,
  EyeOffIcon,
  ShieldIcon,
} from '../components/Icons';
import './LoginPage.css';

interface ChangePasswordPageProps {
  readonly onPasswordChanged: (redirectPath: string) => void;
}

function computeStrength(password: string): { label: string; score: number; color: string } {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/\d/.test(password)) score += 1;
  if (/[^A-Za-z0-9]/.test(password)) score += 1;
  if (password.length >= 12) score += 1;

  if (score <= 1) return { label: 'Weak', score: 25, color: 'var(--red-600)' };
  if (score <= 2) return { label: 'Fair', score: 50, color: 'var(--amber-700)' };
  if (score <= 3) return { label: 'Good', score: 75, color: 'var(--blue-600)' };
  return { label: 'Strong', score: 100, color: 'var(--green-700)' };
}

export function ChangePasswordPage({ onPasswordChanged }: ChangePasswordPageProps) {
  const { user, logout, clearMustChangePassword } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const strength = useMemo(() => computeStrength(newPassword), [newPassword]);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);

    if (newPassword.length < 8) {
      setFormError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setFormError('Passwords do not match.');
      return;
    }

    const config = getSupabaseConfig();
    const accessToken = getSupabaseAccessToken();
    if (!config.isConfigured || !accessToken || !user) {
      setFormError('Your session expired. Please sign in again.');
      return;
    }

    setIsSubmitting(true);
    try {
      // 1. Update password in Supabase Auth (never stored in PostgreSQL)
      const updateRes = await fetch(`${config.url}/auth/v1/user`, {
        method: 'PUT',
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password: newPassword }),
      });

      if (!updateRes.ok) {
        const errBody = (await updateRes.json().catch(() => null)) as {
          msg?: string;
          message?: string;
        } | null;
        throw new Error(
          errBody?.msg ?? errBody?.message ?? 'Failed to update password in Supabase Auth.'
        );
      }

      // 2. Clear must_change_password via SECURITY DEFINER RPC
      const rpcRes = await fetch(
        `${config.url}/rest/v1/rpc/complete_forced_password_change`,
        {
          method: 'POST',
          headers: {
            apikey: config.anonKey,
            Authorization: `Bearer ${accessToken}`,
            'Content-Type': 'application/json',
          },
          body: '{}',
        }
      );

      if (!rpcRes.ok) {
        const errBody = (await rpcRes.json().catch(() => null)) as { message?: string } | null;
        throw new Error(
          errBody?.message ?? 'Password updated, but failed to clear first-login flag.'
        );
      }

      const rpcData = (await rpcRes.json().catch(() => null)) as { role?: string } | null;
      const trustedRole: UserRole =
        rpcData?.role === 'master_admin' ||
        rpcData?.role === 'development_officer' ||
        rpcData?.role === 'agent'
          ? rpcData.role
          : user.role;

      // 3. Persist must_change_password = false and redirect to the user's actual role dashboard
      clearMustChangePassword();
      onPasswordChanged(ROLE_DASHBOARD_PATHS[trustedRole]);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Unable to save new password.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-shell">
        <aside className="auth-brand-panel" aria-label="Security notice">
          <div className="auth-brand-panel__top">
            <div className="auth-brand-lockup">
              <BrandMark size={40} decorative />
              <div className="auth-brand-lockup__text">
                <span className="auth-brand-lockup__name">{APP_METADATA.name}</span>
                <span className="auth-brand-lockup__sub">{APP_METADATA.subtitle}</span>
              </div>
            </div>
            <span className="auth-phase-pill">First Login Security</span>
            <h1 className="auth-hero-title">Protect your account with your own password.</h1>
            <p className="auth-hero-desc">
              Temporary passwords are only for initial access. Your new password is
              hashed and stored securely by Supabase Auth.
            </p>
          </div>
          <div className="auth-brand-panel__roles">
            <div className="auth-role-card">
              <ShieldIcon size={18} />
              <div>
                <strong>{user ? ROLE_LABELS[user.role] : 'LeadTrack User'}</strong>
                <p>{user?.email ?? ''}</p>
              </div>
            </div>
          </div>
        </aside>

        <main className="auth-form-panel">
          <div className="auth-card">
            <h2 className="auth-card__title">Create Your New Password</h2>
            <p className="auth-card__subtitle">
              Your administrator has created your account. For security, please create
              your own password before continuing.
            </p>

            {formError && (
              <div className="auth-alert auth-alert--error" role="alert">
                <AlertCircleIcon size={18} />
                <span>{formError}</span>
              </div>
            )}

            <form className="auth-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
              <div className="auth-field">
                <label htmlFor="new-password" className="auth-label">
                  New Password
                </label>
                <div className="auth-input-wrap">
                  <input
                    id="new-password"
                    type={showNew ? 'text' : 'password'}
                    className="auth-input"
                    placeholder="Minimum 8 characters"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                  />
                  <button
                    type="button"
                    className="auth-eye-btn"
                    aria-label={showNew ? 'Hide password' : 'Show password'}
                    onClick={() => setShowNew((prev) => !prev)}
                  >
                    {showNew ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
                  </button>
                </div>
                {newPassword && (
                  <div style={{ marginTop: '0.35rem' }}>
                    <div
                      style={{
                        height: '0.35rem',
                        borderRadius: '9999px',
                        backgroundColor: 'var(--neutral-200)',
                        overflow: 'hidden',
                      }}
                    >
                      <div
                        style={{
                          height: '100%',
                          width: `${strength.score}%`,
                          backgroundColor: strength.color,
                          transition: 'width 180ms ease',
                        }}
                      />
                    </div>
                    <span style={{ fontSize: '0.72rem', color: strength.color, fontWeight: 600 }}>
                      Strength: {strength.label}
                    </span>
                  </div>
                )}
              </div>

              <div className="auth-field">
                <label htmlFor="confirm-new-password" className="auth-label">
                  Confirm New Password
                </label>
                <div className="auth-input-wrap">
                  <input
                    id="confirm-new-password"
                    type={showConfirm ? 'text' : 'password'}
                    className="auth-input"
                    placeholder="Re-enter your new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                  />
                  <button
                    type="button"
                    className="auth-eye-btn"
                    aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                    onClick={() => setShowConfirm((prev) => !prev)}
                  >
                    {showConfirm ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
                  </button>
                </div>
              </div>

              <button type="submit" className="auth-submit-btn" disabled={isSubmitting}>
                {isSubmitting ? 'Saving...' : 'SAVE NEW PASSWORD'}
                <ArrowRightIcon size={18} />
              </button>

              <button
                type="button"
                className="btn-secondary"
                style={{ width: '100%', marginTop: '0.5rem' }}
                onClick={() => void logout()}
                disabled={isSubmitting}
              >
                Sign Out
              </button>
            </form>
          </div>
        </main>
      </div>
    </div>
  );
}
