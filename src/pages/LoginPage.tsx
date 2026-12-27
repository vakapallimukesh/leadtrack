import { lazy, Suspense, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { getSupabaseConfig } from '../lib/supabaseConfig';
import { APP_METADATA } from '../utils/constants';
import { useAuth } from '../hooks/useAuth';
import { BrandMark } from '../components/BrandMark';
import { InsuranceShieldScene } from '../components/InsuranceShieldScene';
import {
  AlertCircleIcon,
  ArrowRightIcon,
  EyeIcon,
  EyeOffIcon,
  ShieldIcon,
} from '../components/Icons';
import './LoginPage.css';

const Aurora = lazy(() => import('../components/reactbits/Aurora'));

interface LoginPageProps {
  readonly notice?: string | null;
  readonly onLoginSuccess: (dashboardPath: string) => void;
}

interface FieldErrors {
  readonly email?: string;
  readonly password?: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function LoginPage({ notice, onLoginSuccess }: LoginPageProps) {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [tabHidden, setTabHidden] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      setReducedMotion(mq.matches);
      const onMotion = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
      mq.addEventListener('change', onMotion);
      const onVis = () => setTabHidden(document.hidden);
      document.addEventListener('visibilitychange', onVis);
      return () => {
        mq.removeEventListener('change', onMotion);
        document.removeEventListener('visibilitychange', onVis);
      };
    }
    return undefined;
  }, []);

  const validate = (): FieldErrors => {
    const errors: { email?: string; password?: string } = {};
    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      errors.email = 'Email address is required.';
    } else if (!EMAIL_PATTERN.test(trimmedEmail)) {
      errors.email = 'Enter a valid email address (e.g. name@example.com).';
    }

    if (!password) {
      errors.password = 'Password is required.';
    } else if (password.length < 6) {
      errors.password = 'Password must be at least 6 characters.';
    }

    return errors;
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);

    const errors = validate();
    setFieldErrors(errors);

    if (errors.email || errors.password) {
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await login({
        email: email.trim(),
        password,
        rememberMe,
      });

      if (result.ok) {
        onLoginSuccess(result.session.user.dashboardPath);
      } else {
        setFormError(result.error);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const supabaseConfig = getSupabaseConfig();

  return (
    <div className="auth-page">
      <div className="auth-shell">
        <aside className="auth-brand-panel" aria-label="About LeadTrack">
          <div className="auth-brand-panel__aurora" aria-hidden="true">
            {!reducedMotion && (
              <Suspense fallback={null}>
                <Aurora
                  colorStops={['#7DD3FC', '#38BDF8', '#2563EB']}
                  amplitude={0.85}
                  blend={0.62}
                  speed={0.42}
                  lightMode={true}
                  opacity={0.78}
                  paused={tabHidden}
                  dpr={1.25}
                />
              </Suspense>
            )}
          </div>

          <div className="auth-brand-panel__content">
            <div className="auth-brand-panel__top">
              <div className="auth-brand-lockup">
                <BrandMark size={38} decorative />
                <div className="auth-brand-lockup__text">
                  <span className="auth-brand-lockup__name">
                    {APP_METADATA.name}
                  </span>
                  <span className="auth-brand-lockup__sub">
                    {APP_METADATA.subtitle}
                  </span>
                </div>
              </div>

              <div className="auth-brand-copy">
                <h2 className="auth-brand-copy__title">
                  Protecting every lead, every family.
                </h2>
                <p className="auth-brand-copy__desc">
                  Track leads, meetings and monthly targets.
                </p>
              </div>

              <InsuranceShieldScene />

              <ul className="auth-role-highlights" role="list">
                <li className="auth-role-highlights__item">
                  <span className="auth-role-highlights__icon" aria-hidden="true">
                    <ShieldIcon size={14} />
                  </span>
                  <div>
                    <p className="auth-role-highlights__title">Master Admin</p>
                    <p className="auth-role-highlights__desc">
                      Organization overview &amp; officer management
                    </p>
                  </div>
                </li>
                <li className="auth-role-highlights__item">
                  <span className="auth-role-highlights__icon" aria-hidden="true">
                    <ShieldIcon size={14} />
                  </span>
                  <div>
                    <p className="auth-role-highlights__title">
                      Development Officer (DO)
                    </p>
                    <p className="auth-role-highlights__desc">
                      Team roster, meetings &amp; unit targets
                    </p>
                  </div>
                </li>
                <li className="auth-role-highlights__item">
                  <span className="auth-role-highlights__icon" aria-hidden="true">
                    <ShieldIcon size={14} />
                  </span>
                  <div>
                    <p className="auth-role-highlights__title">Agent</p>
                    <p className="auth-role-highlights__desc">
                      Personal pipeline &amp; daily follow-ups
                    </p>
                  </div>
                </li>
              </ul>
            </div>

            <p className="auth-brand-panel__footer">
              {APP_METADATA.projectLabel} · Powered by Supabase Auth and
              PostgreSQL Row Level Security.
            </p>
          </div>
        </aside>

        <main className="auth-card-panel">
          <div className="auth-card">
            <div className="auth-card__mobile-brand">
              <BrandMark size={36} decorative />
              <div className="auth-brand-lockup__text">
                <span className="auth-card__mobile-brand-name">
                  {APP_METADATA.name}
                </span>
                <span className="auth-card__mobile-brand-sub">
                  {APP_METADATA.subtitle}
                </span>
              </div>
            </div>

            <div className="auth-card__header">
              <h1 id="main-heading" className="auth-card__title" tabIndex={-1}>
                Welcome back
              </h1>
              <p className="auth-card__subtitle">
                Sign in to your {APP_METADATA.name} workspace to continue.
              </p>
            </div>

            {notice && (
              <div className="auth-notice" role="status">
                <span>{notice}</span>
              </div>
            )}

            {formError && (
              <div className="auth-error-banner" role="alert">
                <AlertCircleIcon size={18} />
                <span>{formError}</span>
              </div>
            )}

            <form className="auth-form" onSubmit={handleSubmit} noValidate>
              <div className="auth-field">
                <label htmlFor="email" className="auth-label">
                  Email address
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  className={`auth-input${fieldErrors.email ? ' auth-input--invalid' : ''}`}
                  placeholder="name@company.com"
                  autoComplete="username"
                  spellCheck={false}
                  enterKeyHint="next"
                  required
                  value={email}
                  aria-invalid={fieldErrors.email ? true : undefined}
                  aria-describedby={fieldErrors.email ? 'email-error' : undefined}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    if (fieldErrors.email) {
                      setFieldErrors((prev) => ({ ...prev, email: undefined }));
                    }
                    if (formError) setFormError(null);
                  }}
                />
                {fieldErrors.email && (
                  <p id="email-error" className="auth-field__error">
                    {fieldErrors.email}
                  </p>
                )}
              </div>

              <div className="auth-field">
                <label htmlFor="password" className="auth-label">
                  Password
                </label>
                <div className="auth-password-wrap">
                  <input
                    id="password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    className={`auth-input auth-input--password${fieldErrors.password ? ' auth-input--invalid' : ''}`}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    enterKeyHint="done"
                    required
                    value={password}
                    aria-invalid={fieldErrors.password ? true : undefined}
                    aria-describedby={
                      fieldErrors.password ? 'password-error' : undefined
                    }
                    onChange={(event) => {
                      setPassword(event.target.value);
                      if (fieldErrors.password) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          password: undefined,
                        }));
                      }
                      if (formError) setFormError(null);
                    }}
                  />
                  <button
                    type="button"
                    className="auth-password-toggle"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword((prev) => !prev)}
                  >
                    {showPassword ? (
                      <EyeOffIcon size={18} />
                    ) : (
                      <EyeIcon size={18} />
                    )}
                  </button>
                </div>
                {fieldErrors.password && (
                  <p id="password-error" className="auth-field__error">
                    {fieldErrors.password}
                  </p>
                )}
              </div>

              <div className="auth-options">
                <label htmlFor="remember-me" className="auth-checkbox-label">
                  <input
                    id="remember-me"
                    name="rememberMe"
                    type="checkbox"
                    className="auth-checkbox"
                    checked={rememberMe}
                    onChange={(event) => setRememberMe(event.target.checked)}
                  />
                  <span>Remember me on this device</span>
                </label>
              </div>

              <button
                type="submit"
                className="auth-submit"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Signing in...' : 'Sign In'}
                {!isSubmitting && <ArrowRightIcon size={16} />}
              </button>
            </form>

            {!supabaseConfig.isConfigured && (
              <section
                className="demo-panel"
                aria-labelledby="supabase-setup-heading"
              >
                <div className="demo-panel__header">
                  <h2 id="supabase-setup-heading" className="demo-panel__title">
                    Supabase Setup Required
                  </h2>
                  <span className="demo-panel__badge">Clean Start</span>
                </div>
                <p className="demo-panel__note">
                  All demo and local browser data has been removed. Copy{' '}
                  <code>LeadTrack/.env.example</code> to{' '}
                  <code>LeadTrack/.env.local</code>, add your{' '}
                  <code>VITE_SUPABASE_URL</code> and{' '}
                  <code>VITE_SUPABASE_ANON_KEY</code>, and run the SQL migration
                  in <code>supabase/migrations/20261223_phase5_do_dashboard.sql</code>.
                </p>
              </section>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
