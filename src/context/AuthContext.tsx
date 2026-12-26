import { createContext, useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import type {
  AuthResult,
  AuthSession,
  AuthUser,
  LoginCredentials,
} from '../types/auth';
import { authService, updateStoredMustChangePassword } from '../services/authService';

export interface AuthContextValue {
  readonly user: AuthUser | null;
  readonly session: AuthSession | null;
  readonly isAuthenticated: boolean;
  readonly isInitializing: boolean;
  readonly login: (credentials: LoginCredentials) => Promise<AuthResult>;
  readonly logout: () => Promise<void>;
  readonly clearMustChangePassword: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

interface AuthProviderProps {
  readonly children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isInitializing, setIsInitializing] = useState(true);

  useEffect(() => {
    const existingSession = authService.getSession();
    setSession(existingSession);
    setIsInitializing(false);
  }, []);

  const login = useCallback(
    async (credentials: LoginCredentials): Promise<AuthResult> => {
      const result = await authService.signIn(credentials);
      if (result.ok) {
        setSession(result.session);
      }
      return result;
    },
    []
  );

  const logout = useCallback(async (): Promise<void> => {
    await authService.signOut();
    setSession(null);
  }, []);

  const clearMustChangePassword = useCallback(() => {
    updateStoredMustChangePassword(false);
    setSession((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        user: {
          ...prev.user,
          mustChangePassword: false,
        },
      };
    });
  }, []);

  const value: AuthContextValue = {
    user: session?.user ?? null,
    session,
    isAuthenticated: session !== null,
    isInitializing,
    login,
    logout,
    clearMustChangePassword,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
