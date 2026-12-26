export type UserRole = 'master_admin' | 'development_officer' | 'agent';

export interface AuthUser {
  readonly id: string;
  readonly name: string;
  readonly email: string;
  readonly role: UserRole;
  readonly roleLabel: string;
  readonly initials: string;
  readonly dashboardPath: string;
  readonly mustChangePassword?: boolean;
}

export interface AuthSession {
  readonly user: AuthUser;
  readonly accessToken: string;
  readonly refreshToken?: string;
  readonly rememberMe: boolean;
  readonly issuedAt: string;
  readonly expiresAt: string;
}

export interface LoginCredentials {
  readonly email: string;
  readonly password: string;
  readonly rememberMe: boolean;
}

export type AuthResult =
  | { readonly ok: true; readonly session: AuthSession }
  | { readonly ok: false; readonly error: string };

/**
 * Contract for authentication providers (backed by Supabase Auth).
 */
export interface AuthService {
  signIn(credentials: LoginCredentials): Promise<AuthResult>;
  signOut(): Promise<void>;
  getSession(): AuthSession | null;
}
