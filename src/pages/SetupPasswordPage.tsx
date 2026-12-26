import { useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import type { UserRole } from '../types/auth';
import { getSupabaseConfig } from '../lib/supabaseConfig';
import { APP_METADATA } from '../utils/constants';
import { ROLE_DASHBOARD_PATHS, ROLE_LABELS } from '../utils/roleConfig';
import { BrandMark } from '../components/BrandMark';
import {
  AlertCircleIcon,
  ArrowRightIcon,
  EyeIcon,
  EyeOffIcon,
  ShieldIcon,
} from '../components/Icons';
import './LoginPage.css';

interface SetupPasswordPageProps {
  readonly onGoToLogin: () => void;
  readonly onSetupComplete: (dashboardPath: string) => void;
}

interface VerifiedInvite {
  readonly accessToken: string;
  readonly refreshToken?: string;
  readonly expiresAtIso: string;
  readonly userId: string;
  readonly email: string;
  readonly fullName: string;
  readonly role: UserRole;
}

function getStorageKey(): string | null {
  const { url } = getSupabaseConfig();
  if (!url) return null;
  try {
    const projectRef = new URL(url).hostname.split('.')[0];
    return projectRef ? `sb-${projectRef}-auth-token` : null;
  } catch {
    return null;
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'U';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]!.charAt(0)}${parts[parts.length - 1]!.charAt(0)}`.toUpperCase();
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

function isValidRole(value: string): value is UserRole {
  return value === 'master_admin' || value === 'development_officer' || value === 'agent';
}

export function SetupPasswordPage({
  onGoToLogin,
  onSetupComplete,
}: SetupPasswordPageProps) {
  const [status, setStatus] = useState<'verifying' | 'ready' | 'error' | 'success'>('verifying');
  const [verifyError, setVerifyError] = useState<string>('');
  const [invite, setInvite] = useState<VerifiedInvite | null>(null);

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const strength = useMemo(() => computeStrength(password), [password]);

  useEffect(() => {
    let cancelled = false;

    const verifyTokenFromUrl = async () => {
      const config = getSupabaseConfig();
      if (!config.isConfigured) {
        if (!cancelled) {
          setVerifyError('Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local.');
          setStatus('error');
        }
        return;
      }

      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
      const queryParams = new URLSearchParams(window.location.search);

      const urlError =
        hashParams.get('error_description') ?? queryParams.get('error_description');
      if (urlError) {
        if (!cancelled) {
          setVerifyError(
            `${decodeURIComponent(urlError.replace(/\+/g, ' '))} Please ask your Master Admin or Development Officer to resend the invitation.`
          );
          setStatus('error');
        }
        return;
      }

      const accessToken = hashParams.get('access_token') ?? '';
      const refreshToken = hashParams.get('refresh_token') ?? undefined;
      const expiresIn = Number(hashParams.get('expires_in') ?? '3600');

      if (!accessToken) {
        if (!cancelled) {
          setVerifyError(
            'Missing or expired invitation link. Please open the link directly from your invitation email, or ask your administrator to resend your invitation.'
          );
          setStatus('error');
        }
        return;
      }

      try {
        const userRes = await fetch(`${config.url}/auth/v1/user`, {
          headers: {
            apikey: config.anonKey,
            Authorization: `Bearer ${accessToken}`,
          },
        });
        if (!userRes.ok) {
          throw new Error('This invitation link is invalid or has already expired.');
        }
        const authUser = (await userRes.json()) as { id?: string; email?: string };
        if (!authUser.id) {
          throw new Error('Could not verify invited user identity.');
        }

        const profileRes = await fetch(
          `${config.url}/rest/v1/profiles?id=eq.${encodeURIComponent(authUser.id)}&select=id,full_name,email,role,status`,
          {
            headers: {
              apikey: config.anonKey,
              Authorization: `Bearer ${accessToken}`,
            },
          }
        );

        const profiles = (await profileRes.json()) as {
          id: string;
          full_name: string;
          email: string;
          role: string;
          status: string;
        }[];
        const profile = Array.isArray(profiles) ? profiles[0] : null;

        if (!profile) {
          throw new Error('Your LeadTrack profile was not found. Contact your administrator.');
        }
        if (profile.status !== 'active') {
          throw new Error('Your account is deactivated. Contact your Master Admin or Development Officer.');
        }
        if (!isValidRole(profile.role)) {
          throw new Error(`Unsupported account role "${profile.role}".`);
        }

        if (!cancelled) {
          setInvite({
            accessToken,
            refreshToken,
            expiresAtIso: new Date(Date.now() + expiresIn * 1000).toISOString(),
            userId: profile.id,
            email: profile.email || authUser.email || '',
            fullName: profile.full_name || authUser.email || 'User',
            role: profile.role,
          });
          setStatus('ready');
        }
      } catch (err) {
        if (!cancelled) {
          setVerifyError(
            err instanceof Error
              ? err.message
              : 'Unable to validate invitation link. Please request a new invitation.'
          );
          setStatus('error');
        }
      }
    };

    void verifyTokenFromUrl();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!invite) return;
    setFormError(null);

    if (password.length < 8) {
      setFormError('Password must be at least 8 characters long.');
      return;
    }
    if (password !== confirmPassword) {
      setFormError('Passwords do not match.');
      return;
    }

    const config = getSupabaseConfig();
    setIsSubmitting(true);
    try {
      // 1. Save password via Supabase Auth (never stored in PostgreSQL)
      const updateRes = await fetch(`${config.url}/auth/v1/user`, {
        method: 'PUT',
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${invite.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password }),
      });

      if (!updateRes.ok) {
        const errBody = (await updateRes.json().catch(() => null)) as { msg?: string; message?: string } | null;
        throw new Error(
          errBody?.msg ?? errBody?.message ?? 'Could not save your password. The link may have expired.'
        );
      }

      // 2. Mark account activated in public.profiles via secure RPC
      await fetch(`${config.url}/rest/v1/rpc/complete_password_setup`, {
        method: 'POST',
        headers: {
          apikey: config.anonKey,
          Authorization: `Bearer ${invite.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: '{}',
      });

      // 3. Persist authenticated session so user lands directly in their dashboard
      const key = getStorageKey();
      if (key) {
        window.localStorage.setItem(
          key,
          JSON.stringify({
            access_token: invite.accessToken,
            refresh_token: invite.refreshToken,
            expires_at: invite.expiresAtIso,
            issued_at: new Date().toISOString(),
            remember_me: false,
            user: {
              id: invite.userId,
              name: invite.fullName,
              email: invite.email,
              role: invite.role,
              initials: getInitials(invite.fullName),
            },
          })
        );
      }

      // Scrub sensitive hash tokens from browser URL
      window.history.replaceState(null, '', '/setup-password');
      setStatus('success');

      const dashboardPath = ROLE_DASHBOARD_PATHS[invite.role];
      window.setTimeout(() => {
        onSetupComplete(dashboardPath);
        window.location.href = dashboardPath;
      }, 1100);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : 'Network error while saving your password.'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-shell">
        <aside className="auth-brand-panel" aria-label="About LeadTrack">
          <div className="auth-brand-panel__top">
            <div className="auth-brand-lockup">
              <BrandMark size={40} decorative />
              <div className="auth-brand-lockup__text">
                <span className="auth-brand-lockup__name">{APP_METADATA.name}</span>
                <span className="auth-brand-lockup__sub">{APP_METADATA.subtitle}</span>
              </div>
            </div>
            <span className="auth-phase-pill">Account Activation</span>
            <h1 className="auth-hero-title">Set up your secure LeadTrack password.</h1>
            <p className="auth-hero-desc">
              Create your own password to activate your account. Passwords are encrypted
              by Supabase Auth and never stored in the application database.
            </p>
          </div>
          <div className="auth-brand-panel__roles">
            <div className="auth-role-card">
              <ShieldIcon size={18} />
              <div>
                <strong>Unified Role Access</strong>
                <p>Master Admin · Development Officer · Agent</p>
              </div>
            </div>
          </div>
        </aside>

        <main className="auth-form-panel">
          <div className="auth-card">
            <h2 className="auth-card__title">Create Your Password</h2>

            {status === 'verifying' && (
              <p className="auth-card__subtitle">
                Verifying your secure invitation link...
              </p>
            )}

            {status === 'error' && (
              <>
                <div className="auth-alert auth-alert--error" role="alert">
                  <AlertCircleIcon size={18} />
                  <span>{verifyError}</span>
                </div>
                <button
                  type="button"
                  className="auth-submit-btn"
                  style={{ marginTop: '1rem' }}
                  onClick={onGoToLogin}
                >
                  Back to Sign In
                </button>
              </>
            )}

            {status === 'success' && invite && (
              <div className="auth-alert auth-alert--info" role="status">
                <span>
                  Account activated! Redirecting to your{' '}
                  <strong>{ROLE_LABELS[invite.role]}</strong> dashboard...
                </span>
              </div>
            )}

            {status === 'ready' && invite && (
              <>
                <p className="auth-card__subtitle">
                  Welcome, <strong>{invite.fullName}</strong> ({invite.email}) ·{' '}
                  {ROLE_LABELS[invite.role]}
                </p>

                {formError && (
                  <div className="auth-alert auth-alert--error" role="alert">
                    <AlertCircleIcon size={18} />
                    <span>{formError}</span>
                  </div>
                )}

                <form className="auth-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
                  <div className="auth-field">
                    <label htmlFor="setup-password" className="auth-label">
                      New Password
                    </label>
                    <div className="auth-input-wrap">
                      <input
                        id="setup-password"
                        type={showPassword ? 'text' : 'password'}
                        className="auth-input"
                        placeholder="Minimum 8 characters"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        autoComplete="new-password"
                        required
                      />
                      <button
                        type="button"
                        className="auth-eye-btn"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword((prev) => !prev)}
                      >
                        {showPassword ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
                      </button>
                    </div>
                    {password && (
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
                    <label htmlFor="setup-confirm" className="auth-label">
                      Confirm Password
                    </label>
                    <div className="auth-input-wrap">
                      <input
                        id="setup-confirm"
                        type={showConfirm ? 'text' : 'password'}
                        className="auth-input"
                        placeholder="Re-enter your password"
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
                    {isSubmitting ? 'Activating Account...' : 'Create Password & Activate'}
                    <ArrowRightIcon size={18} />
                  </button>
                </form>
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
