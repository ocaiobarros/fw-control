import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api, isApiError, rememberCsrf } from '../lib/api';
import type { LoginResponse, SessionUser } from '../api/types';

interface AuthCtx {
  user: SessionUser | null;
  loading: boolean;
  can: (perm: string) => boolean;
  canAny: (perms: string[]) => boolean;
  refresh: () => Promise<void>;
  login: (body: { username: string; password: string; totp_code?: string; recovery_code?: string }) => Promise<SessionUser>;
  logout: () => Promise<void>;
}
const Ctx = createContext<AuthCtx | null>(null);

/** UI permission checks are UX only — the backend enforces RBAC on every request (§445). */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);
  const qc = useQueryClient();
  const refresh = useCallback(async () => {
    try {
      setUser(await api<SessionUser>('/auth/me'));
    } catch (e) {
      if (isApiError(e) && e.status === 401) setUser(null);
      else throw e;
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => {
    refresh().catch(() => setLoading(false));
  }, [refresh]);
  const value = useMemo<AuthCtx>(() => {
    const perms = new Set(user?.permissions ?? []);
    return {
      user,
      loading,
      can: (p) => perms.has(p),
      canAny: (ps) => ps.some((p) => perms.has(p)),
      refresh,
      login: async (body) => {
        const r = await api<LoginResponse>('/auth/login', { method: 'POST', body });
        rememberCsrf(r.csrf);
        qc.clear();
        await refresh();
        return r.user;
      },
      logout: async () => {
        try {
          await api('/auth/logout', { method: 'POST' });
        } finally {
          rememberCsrf(null);
          qc.clear();
          setUser(null);
        }
      },
    };
  }, [user, loading, refresh, qc]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('AuthProvider ausente');
  return c;
}
