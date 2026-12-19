import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ENV } from '@/config/env';
import type { UserRole } from '@/config/permissions';
import { services, type ServiceActor } from '@/services';
import type { RegisterPatientInput } from '@/services/contracts';
import { getStoredToken, setStoredToken } from '@/services/httpClient';
import type { AuthSession, UserAccount } from '@/types/models';

const SESSION_KEY = 'medinest_auth_session_v1';

interface AuthContextValue {
  user: UserAccount | null;
  session: AuthSession | null;
  actor: ServiceActor | null;
  isAuthenticated: boolean;
  verifying: boolean;
  login: (email: string, password: string) => Promise<UserAccount>;
  register: (input: RegisterPatientInput) => Promise<UserAccount>;
  switchDemoRole: (role: UserRole) => Promise<UserAccount>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function loadInitialSession(): AuthSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as AuthSession) : null;
  } catch {
    return null;
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<AuthSession | null>(loadInitialSession);
  const [verifying, setVerifying] = useState<boolean>(!ENV.useMocks && Boolean(loadInitialSession()));

  const saveSession = useCallback((next: AuthSession | null) => {
    setSession(next);
    setStoredToken(next?.accessToken ?? null);
    try {
      if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next));
      else localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
  }, []);

  // In live MongoDB mode, verify the stored JWT against /auth/me on startup
  // so revoked/deactivated/spoofed sessions are immediately cleared.
  useEffect(() => {
    if (ENV.useMocks) {
      setVerifying(false);
      return;
    }
    const existing = loadInitialSession();
    if (!existing) {
      setVerifying(false);
      return;
    }
    if (!getStoredToken() && existing.accessToken) {
      setStoredToken(existing.accessToken);
    }
    let active = true;
    services.auth
      .me()
      .then((res) => {
        if (!active) return;
        const freshToken = getStoredToken() ?? existing.accessToken;
        saveSession({ ...existing, accessToken: freshToken, user: res.data });
      })
      .catch(() => {
        if (active) saveSession(null);
      })
      .finally(() => {
        if (active) setVerifying(false);
      });
    return () => {
      active = false;
    };
  }, [saveSession]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await services.auth.login(email, password);
      saveSession(res.data);
      return res.data.user;
    },
    [saveSession]
  );

  const register = useCallback(
    async (input: RegisterPatientInput) => {
      const res = await services.auth.register(input);
      saveSession(res.data);
      return res.data.user;
    },
    [saveSession]
  );

  const switchDemoRole = useCallback(
    async (role: UserRole) => {
      const res = await services.auth.switchDemoRole(role);
      saveSession(res.data);
      return res.data.user;
    },
    [saveSession]
  );

  const logout = useCallback(async () => {
    try {
      await services.auth.logout();
    } catch {
      // Always clear local auth state even if network fails
    }
    saveSession(null);
  }, [saveSession]);

  const user = session?.user ?? null;
  const actor: ServiceActor | null = user ? { id: user.id, name: user.name, role: user.role } : null;

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        actor,
        isAuthenticated: Boolean(user),
        verifying,
        login,
        register,
        switchDemoRole,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
