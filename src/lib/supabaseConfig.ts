/**
 * Browser-safe Supabase configuration reader.
 *
 * SECURITY:
 * - Only public project URL and anon/publishable key are read from Vite env.
 * - NEVER read or embed a service_role key in frontend code.
 * - Authorization is enforced server-side by PostgreSQL Row Level Security (RLS).
 */

export interface SupabaseEnvConfig {
  readonly url: string;
  readonly anonKey: string;
  readonly isConfigured: boolean;
}

export function getSupabaseConfig(): SupabaseEnvConfig {
  const url = (import.meta.env.VITE_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY ?? '').trim();

  const isPlaceholder =
    !url ||
    !anonKey ||
    url.includes('YOUR_PROJECT_REF') ||
    anonKey.includes('YOUR_SUPABASE_ANON_KEY');

  return {
    url,
    anonKey,
    isConfigured: !isPlaceholder,
  };
}

/**
 * Reads the stored Supabase Auth session record from localStorage.
 */
interface StoredAuthRecord {
  access_token?: unknown;
  refresh_token?: unknown;
  expires_at?: unknown;
  [key: string]: unknown;
}

function getAuthStorageKey(): string | null {
  const { url } = getSupabaseConfig();
  if (!url) return null;
  try {
    const projectRef = new URL(url).hostname.split('.')[0];
    return projectRef ? `sb-${projectRef}-auth-token` : null;
  } catch {
    return null;
  }
}

function readStoredAuthRecord(): StoredAuthRecord | null {
  if (typeof window === 'undefined') return null;
  const key = getAuthStorageKey();
  if (!key) return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as StoredAuthRecord;
  } catch {
    return null;
  }
}

function getExpiresAtMs(expiresAt: unknown): number | null {
  if (typeof expiresAt === 'number' && Number.isFinite(expiresAt)) {
    return expiresAt > 1e12 ? expiresAt : expiresAt * 1000;
  }
  if (typeof expiresAt === 'string' && expiresAt.trim()) {
    const parsed = Date.parse(expiresAt);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

function isTokenExpiredOrExpiring(record: StoredAuthRecord, bufferMs = 60_000): boolean {
  const expMs = getExpiresAtMs(record.expires_at);
  if (expMs === null) return false;
  return expMs <= Date.now() + bufferMs;
}

let inFlightRefresh: Promise<string | null> | null = null;

async function refreshStoredAccessToken(): Promise<string | null> {
  if (inFlightRefresh) return inFlightRefresh;

  inFlightRefresh = (async () => {
    const config = getSupabaseConfig();
    const key = getAuthStorageKey();
    const record = readStoredAuthRecord();
    if (!config.isConfigured || !key || !record) return null;
    if (typeof record.refresh_token !== 'string' || !record.refresh_token) return null;

    try {
      const res = await fetch(`${config.url}/auth/v1/token?grant_type=refresh_token`, {
        method: 'POST',
        headers: {
          apikey: config.anonKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refresh_token: record.refresh_token }),
      });

      if (!res.ok) return null;
      const data = (await res.json()) as {
        access_token?: string;
        refresh_token?: string;
        expires_in?: number;
        expires_at?: number;
      };
      if (!data.access_token) return null;

      const nextExpiresAt =
        typeof data.expires_at === 'number'
          ? new Date(data.expires_at * 1000).toISOString()
          : new Date(Date.now() + (data.expires_in ?? 3600) * 1000).toISOString();

      const updated: StoredAuthRecord = {
        ...record,
        access_token: data.access_token,
        refresh_token: data.refresh_token ?? record.refresh_token,
        expires_at: nextExpiresAt,
      };
      window.localStorage.setItem(key, JSON.stringify(updated));
      return data.access_token;
    } catch {
      return null;
    }
  })().finally(() => {
    inFlightRefresh = null;
  });

  return inFlightRefresh;
}

/**
 * Attempts to read the active Supabase Auth access token from the standard
 * @supabase/supabase-js session storage key, if present in the browser.
 * Falls back to null (unauthenticated / anon key only).
 */
export function getSupabaseAccessToken(): string | null {
  const record = readStoredAuthRecord();
  if (record && typeof record.access_token === 'string' && record.access_token.length > 0) {
    return record.access_token;
  }
  return null;
}

async function getValidAccessToken(forceRefresh = false): Promise<string | null> {
  const record = readStoredAuthRecord();
  if (!record) return null;

  const hasAccessToken =
    typeof record.access_token === 'string' && record.access_token.length > 0;

  if (!forceRefresh && hasAccessToken && !isTokenExpiredOrExpiring(record)) {
    return record.access_token as string;
  }

  const refreshed = await refreshStoredAccessToken();
  if (refreshed) return refreshed;

  return hasAccessToken && !isTokenExpiredOrExpiring(record, 0)
    ? (record.access_token as string)
    : null;
}

export interface SupabaseQueryError {
  readonly message: string;
  readonly code?: string;
  readonly details?: string;
  readonly status: number;
}

export type SupabaseResponse<T> =
  | { readonly ok: true; readonly data: T }
  | { readonly ok: false; readonly error: SupabaseQueryError };

/**
 * Minimal, strictly typed PostgREST helper using the existing Supabase URL
 * and anon key. Sends the user's Supabase Auth JWT when signed in so
 * PostgreSQL Row Level Security (RLS) enforces authorization.
 */
export async function supabaseRestRequest<T>(
  path: string,
  options: {
    readonly method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    readonly body?: unknown;
    readonly prefer?: string;
  } = {}
): Promise<SupabaseResponse<T>> {
  const config = getSupabaseConfig();
  if (!config.isConfigured) {
    return {
      ok: false,
      error: {
        status: 0,
        code: 'SUPABASE_NOT_CONFIGURED',
        message:
          'Supabase environment variables (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY) are not configured yet. Add them to .env.local and apply the Phase 5 SQL migration.',
      },
    };
  }

  const doFetch = async (token: string | null) => {
    const headers: Record<string, string> = {
      apikey: config.anonKey,
      Authorization: `Bearer ${token ?? config.anonKey}`,
      'Content-Type': 'application/json',
    };
    if (options.prefer) {
      headers.Prefer = options.prefer;
    }
    const response = await fetch(`${config.url}/rest/v1/${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
    const text = await response.text();
    const parsed: unknown = text ? JSON.parse(text) : null;
    return { response, parsed };
  };

  try {
    let accessToken = await getValidAccessToken(false);
    let { response, parsed } = await doFetch(accessToken);

    if (response.status === 401 && readStoredAuthRecord()?.refresh_token) {
      const refreshed = await getValidAccessToken(true);
      if (refreshed && refreshed !== accessToken) {
        accessToken = refreshed;
        ({ response, parsed } = await doFetch(accessToken));
      }
    }

    if (!response.ok) {
      const errObj =
        typeof parsed === 'object' && parsed !== null
          ? (parsed as { message?: string; code?: string; details?: string; hint?: string })
          : null;

      const isExpiredOrAnon =
        response.status === 401 &&
        (errObj?.code === '42501' || /jwt|expired/i.test(errObj?.message ?? ''));

      return {
        ok: false,
        error: {
          status: response.status,
          code: errObj?.code,
          details: errObj?.details ?? errObj?.hint,
          message: isExpiredOrAnon
            ? 'Your session has expired. Please sign out and sign in again.'
            : (errObj?.message ?? `Request failed with status ${response.status}.`),
        },
      };
    }

    return { ok: true, data: parsed as T };
  } catch (err) {
    return {
      ok: false,
      error: {
        status: 0,
        code: 'NETWORK_ERROR',
        message:
          err instanceof Error
            ? `Unable to reach Supabase: ${err.message}`
            : 'Unable to reach Supabase. Check your network and CORS settings.',
      },
    };
  }
}

/**
 * Invokes a Supabase Edge Function (used for privileged operations such as
 * creating Auth users server-side without exposing the service role key).
 */
export async function supabaseInvokeFunction<T>(
  functionName: string,
  body: unknown
): Promise<SupabaseResponse<T>> {
  const config = getSupabaseConfig();
  if (!config.isConfigured) {
    return {
      ok: false,
      error: {
        status: 0,
        code: 'SUPABASE_NOT_CONFIGURED',
        message:
          'Supabase is not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local.',
      },
    };
  }

  let accessToken = await getValidAccessToken(false);
  const doCall = async (token: string | null) => {
    const response = await fetch(`${config.url}/functions/v1/${functionName}`, {
      method: 'POST',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${token ?? config.anonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    const text = await response.text();
    const parsed: unknown = text ? JSON.parse(text) : null;
    return { response, parsed };
  };
  try {
    let { response, parsed } = await doCall(accessToken);
    if (response.status === 401 && readStoredAuthRecord()?.refresh_token) {
      const refreshed = await getValidAccessToken(true);
      if (refreshed && refreshed !== accessToken) {
        accessToken = refreshed;
        ({ response, parsed } = await doCall(accessToken));
      }
    }

    if (!response.ok) {
      const errObj =
        typeof parsed === 'object' && parsed !== null
          ? (parsed as { error?: string; message?: string })
          : null;
      return {
        ok: false,
        error: {
          status: response.status,
          message:
            errObj?.error ??
            errObj?.message ??
            `Edge Function "${functionName}" failed with status ${response.status}.`,
        },
      };
    }

    return { ok: true, data: parsed as T };
  } catch (err) {
    return {
      ok: false,
      error: {
        status: 0,
        code: 'NETWORK_ERROR',
        message:
          err instanceof Error
            ? `Unable to reach Edge Function: ${err.message}`
            : 'Unable to reach Supabase Edge Function.',
      },
    };
  }
}
