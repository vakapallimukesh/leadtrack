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
 * Attempts to read the active Supabase Auth access token from the standard
 * @supabase/supabase-js session storage key, if present in the browser.
 * Falls back to null (unauthenticated / anon key only).
 */
export function getSupabaseAccessToken(): string | null {
  if (typeof window === 'undefined') return null;

  const { url } = getSupabaseConfig();
  if (!url) return null;

  try {
    const projectRef = new URL(url).hostname.split('.')[0];
    if (projectRef) {
      const standardKey = `sb-${projectRef}-auth-token`;
      const raw = window.localStorage.getItem(standardKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { access_token?: unknown };
        if (typeof parsed.access_token === 'string' && parsed.access_token.length > 0) {
          return parsed.access_token;
        }
      }
    }
  } catch {
    // Ignore malformed storage or URL errors.
  }

  return null;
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

  const accessToken = getSupabaseAccessToken();
  const headers: Record<string, string> = {
    apikey: config.anonKey,
    Authorization: `Bearer ${accessToken ?? config.anonKey}`,
    'Content-Type': 'application/json',
  };

  if (options.prefer) {
    headers.Prefer = options.prefer;
  }

  try {
    const response = await fetch(`${config.url}/rest/v1/${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });

    const text = await response.text();
    const parsed: unknown = text ? JSON.parse(text) : null;

    if (!response.ok) {
      const errObj =
        typeof parsed === 'object' && parsed !== null
          ? (parsed as { message?: string; code?: string; details?: string; hint?: string })
          : null;

      return {
        ok: false,
        error: {
          status: response.status,
          code: errObj?.code,
          details: errObj?.details ?? errObj?.hint,
          message:
            errObj?.message ??
            `Supabase request failed with status ${response.status}.`,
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

  const accessToken = getSupabaseAccessToken();
  try {
    const response = await fetch(`${config.url}/functions/v1/${functionName}`, {
      method: 'POST',
      headers: {
        apikey: config.anonKey,
        Authorization: `Bearer ${accessToken ?? config.anonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const text = await response.text();
    const parsed: unknown = text ? JSON.parse(text) : null;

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
