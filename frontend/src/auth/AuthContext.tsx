import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, isApiError } from '../api/client';
import type { Me } from '../api/types';

interface AuthState {
  /** undefined = still probing; null = not authenticated. */
  me: Me | null | undefined;
  /** Set when /auth/me failed for a reason other than 401 (API down etc.). */
  probeError: unknown;
  refresh: () => Promise<Me | null>;
  logout: () => Promise<void>;
  can: (perm: string) => boolean;
  canAny: (perms: string[]) => boolean;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  const [probeError, setProbeError] = useState<unknown>(undefined);

  const refresh = useCallback(async (): Promise<Me | null> => {
    try {
      const m = await api.get<Me>('/auth/me', { noRedirect: true });
      setMe(m);
      setProbeError(undefined);
      return m;
    } catch (e) {
      if (isApiError(e) && (e.status === 401 || e.status === 403)) {
        setMe(null);
        setProbeError(undefined);
      } else {
        setMe(null);
        setProbeError(e);
      }
      return null;
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.post('/auth/logout', undefined, { noRedirect: true });
    } catch {
      /* session may already be gone */
    }
    setMe(null);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo<AuthState>(() => {
    const perms = new Set(me?.permissions ?? []);
    return {
      me,
      probeError,
      refresh,
      logout,
      can: (p: string) => perms.has(p),
      canAny: (ps: string[]) => ps.some((p) => perms.has(p)),
    };
  }, [me, probeError, refresh, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth fora do AuthProvider');
  return ctx;
}
