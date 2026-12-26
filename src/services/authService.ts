import type {
  AuthResult,
  AuthService,
  AuthSession,
  AuthUser,
  LoginCredentials,
  UserRole,
} from '../types/auth';
import { getSupabaseConfig } from '../lib/supabaseConfig';
import { ROLE_DASHBOARD_PATHS, ROLE_LABELS } from '../utils/roleConfig';

/**
 * Clean Supabase Auth service (no hardcoded demo accounts or seed sessions).
 *
 * Uses the standard `sb-<projectRef>-auth-token` key so `supabaseConfig.ts`
 * automatically attaches the caller's JWT to PostgREST and Edge Function calls.
 * Always enforces role and active status from `public.profiles` via RLS.
 */

const LEGACY_KEYS = [
  'leadtrack_phase3_demo_session',
  'leadtrack_phase4_admin_store_v1',
];

function getSupabaseStorageKey(): string | null {
  const { url } = getSupabaseConfig();
  if (!url) return null;
  try {
    const projectRef = new URL(url).hostname.split('.')[0];
    return projectRef ? `sb-${projectRef}-auth-token` : null;
  } catch {
    return null;
  }
}

export function clearLegacyLeadTrackStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    for (const key of LEGACY_KEYS) {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    }
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith('leadtrack_')) {
        keysToRemove.push(k);
      }
    }
    for (const k of keysToRemove) {
      window.localStorage.removeItem(k);
    }
  } catch {
    // Ignore restricted storage access.
  }
}

function getInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const first = parts[0];
  const last = parts[parts.length - 1];
  if (!first) return 'U';
  if (parts.length === 1 || !last) return first.slice(0, 2).toUpperCase();
  return `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
}

function isValidRole(value: unknown): value is UserRole {
  return (
    value === 'master_admin' ||
    value === 'development_officer' ||
    value === 'agent'
  );
}

interface StoredSupabasePayload {
  access_token?: unknown;
  refresh_token?: unknown;
  expires_at?: unknown;
  issued_at?: unknown;
  remember_me?: unknown;
  user?: {
    id?: unknown;
    name?: unknown;
    email?: unknown;
    role?: unknown;
    initials?: unknown;
    must_change_password?: unknown;
  };
}

function parseStoredSession(raw: string | null): AuthSession | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredSupabasePayload;
    if (
      typeof parsed.access_token !== 'string' ||
      !parsed.access_token ||
      !parsed.user ||
      typeof parsed.user.id !== 'string' ||
      typeof parsed.user.email !== 'string' ||
      typeof parsed.user.name !== 'string' ||
      !isValidRole(parsed.user.role)
    ) {
      return null;
    }

    const expiresAtIso =
      typeof parsed.expires_at === 'string'
        ? parsed.expires_at
        : typeof parsed.expires_at === 'number'
          ? new Date(parsed.expires_at * 1000).toISOString()
          : '';

    if (!expiresAtIso || Date.parse(expiresAtIso) <= Date.now()) {
      return null;
    }

    const role = parsed.user.role;
    return {
      accessToken: parsed.access_token,
      refreshToken:
        typeof parsed.refresh_token === 'string' ? parsed.refresh_token : undefined,
      rememberMe: Boolean(parsed.remember_me),
      issuedAt:
        typeof parsed.issued_at === 'string'
          ? parsed.issued_at
          : new Date().toISOString(),
      expiresAt: expiresAtIso,
      user: {
        id: parsed.user.id,
        name: parsed.user.name,
        email: parsed.user.email,
        role,
        roleLabel: ROLE_LABELS[role],
        initials:
          typeof parsed.user.initials === 'string' && parsed.user.initials.length > 0
            ? parsed.user.initials
            : getInitials(parsed.user.name),
        dashboardPath: ROLE_DASHBOARD_PATHS[role],
        mustChangePassword: Boolean(parsed.user.must_change_password),
      },
    };
  } catch {
    return null;
  }
}

function clearStoredSession(): void {
  const key = getSupabaseStorageKey();
  if (!key || typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(key);
    window.sessionStorage.removeItem(key);
  } catch {
    // Ignore storage errors.
  }
}

function saveSession(session: AuthSession): void {
  const key = getSupabaseStorageKey();
  if (!key || typeof window === 'undefined') return;
  clearStoredSession();
  const payload = {
    access_token: session.accessToken,
    refresh_token: session.refreshToken,
    expires_at: session.expiresAt,
    issued_at: session.issuedAt,
    remember_me: session.rememberMe,
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      role: session.user.role,
      initials: session.user.initials,
      must_change_password: Boolean(session.user.mustChangePassword),
    },
  };
  try {
    // Always persist to localStorage so supabaseConfig.getSupabaseAccessToken() finds it.
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // Ignore storage errors.
  }
}

interface SupabaseTokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  expires_at?: number;
  user: {
    id: string;
    email?: string;
    user_metadata?: {
      full_name?: string;
      role?: string;
    };
  };
}

interface SupabaseProfileRow {
  id: string;
  full_name: string;
  email: string;
  role: string;
  status: string;
  must_change_password?: boolean;
}

export const supabaseAuthService: AuthService = {
  async signIn(credentials: LoginCredentials): Promise<AuthResult> {
    const email = credentials.email.trim().toLowerCase();
    if (!email || !credentials.password) {
      return {
        ok: false,
        error: 'Please enter both your email address and password.',
      };
    }

    const config = getSupabaseConfig();
    if (!config.isConfigured) {
      return {
        ok: false,
        error:
          'Supabase is not configured. Copy LeadTrack/.env.example to LeadTrack/.env.local and add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.',
      };
    }

    try {
      const tokenRes = await fetch(
        `${config.url}/auth/v1/token?grant_type=password`,
        {
          method: 'POST',
          headers: {
            apikey: config.anonKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email,
            password: credentials.password,
          }),
        }
      );

      const tokenText = await tokenRes.text();
      const tokenData = tokenText ? (JSON.parse(tokenText) as Partial<SupabaseTokenResponse> & { error_description?: string; msg?: string }) : null;

      if (!tokenRes.ok || !tokenData?.access_token || !tokenData.user?.id) {
        return {
          ok: false,
          error:
            tokenData?.error_description ??
            tokenData?.msg ??
            'Invalid email or password.',
        };
      }

      // Fetch authoritative role & status from public.profiles
      const profileRes = await fetch(
        `${config.url}/rest/v1/profiles?id=eq.${encodeURIComponent(tokenData.user.id)}&select=id,full_name,email,role,status,must_change_password`,
        {
          headers: {
            apikey: config.anonKey,
            Authorization: `Bearer ${tokenData.access_token}`,
          },
        }
      );

      const profileText = await profileRes.text();
      let profileJson: unknown = null;
      try {
        profileJson = profileText ? JSON.parse(profileText) : null;
      } catch {
        profileJson = null;
      }

      if (!profileRes.ok) {
        const errObj =
          typeof profileJson === 'object' && profileJson !== null
            ? (profileJson as { message?: string; hint?: string; code?: string })
            : null;
        return {
          ok: false,
          error: errObj?.message
            ? `Could not load profile (HTTP ${profileRes.status}): ${errObj.message}`
            : `Could not load profile from Supabase (HTTP ${profileRes.status}).`,
        };
      }

      const profiles = Array.isArray(profileJson)
        ? (profileJson as SupabaseProfileRow[])
        : [];
      const profile = profiles[0] ?? null;

      if (!profile) {
        return {
          ok: false,
          error:
            'Your Supabase profile record was not found. Ask your Master Admin to create your row in public.profiles.',
        };
      }

      if (profile.status !== 'active') {
        return {
          ok: false,
          error:
            'Your account is currently inactive. Contact your Master Admin or Development Officer.',
        };
      }

      if (!isValidRole(profile.role)) {
        return {
          ok: false,
          error: `Unsupported account role "${profile.role}".`,
        };
      }

      const nowMs = Date.now();
      const expiresAtIso =
        typeof tokenData.expires_at === 'number'
          ? new Date(tokenData.expires_at * 1000).toISOString()
          : new Date(
              nowMs + (tokenData.expires_in ?? 3600) * 1000
            ).toISOString();

      const authUser: AuthUser = {
        id: profile.id,
        name: profile.full_name || tokenData.user.email || email,
        email: profile.email || tokenData.user.email || email,
        role: profile.role,
        roleLabel: ROLE_LABELS[profile.role],
        initials: getInitials(profile.full_name || tokenData.user.email || email),
        dashboardPath: ROLE_DASHBOARD_PATHS[profile.role],
        mustChangePassword: Boolean(profile.must_change_password),
      };

      const session: AuthSession = {
        user: authUser,
        accessToken: tokenData.access_token,
        refreshToken: tokenData.refresh_token,
        rememberMe: credentials.rememberMe,
        issuedAt: new Date(nowMs).toISOString(),
        expiresAt: expiresAtIso,
      };

      clearLegacyLeadTrackStorage();
      saveSession(session);
      return { ok: true, session };
    } catch (err) {
      return {
        ok: false,
        error:
          err instanceof Error
            ? `Unable to connect to Supabase Auth: ${err.message}`
            : 'Unable to connect to Supabase Auth.',
      };
    }
  },

  async signOut(): Promise<void> {
    const config = getSupabaseConfig();
    const existing = this.getSession();
    if (config.isConfigured && existing?.accessToken) {
      try {
        await fetch(`${config.url}/auth/v1/logout`, {
          method: 'POST',
          headers: {
            apikey: config.anonKey,
            Authorization: `Bearer ${existing.accessToken}`,
          },
        });
      } catch {
        // Proceed with local cleanup even if logout network call fails.
      }
    }
    clearStoredSession();
    clearLegacyLeadTrackStorage();
  },

  getSession(): AuthSession | null {
    clearLegacyLeadTrackStorage();
    const key = getSupabaseStorageKey();
    if (!key || typeof window === 'undefined') return null;
    try {
      const local = parseStoredSession(window.localStorage.getItem(key));
      if (local) return local;
      clearStoredSession();
      return null;
    } catch {
      return null;
    }
  },
};

export function updateStoredMustChangePassword(value: boolean): void {
  const key = getSupabaseStorageKey();
  if (!key || typeof window === 'undefined') return;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return;
    const parsed = JSON.parse(raw) as StoredSupabasePayload;
    if (!parsed.user) return;
    parsed.user.must_change_password = value;
    window.localStorage.setItem(key, JSON.stringify(parsed));
  } catch {
    // Ignore storage errors.
  }
}

export const authService: AuthService = supabaseAuthService;
