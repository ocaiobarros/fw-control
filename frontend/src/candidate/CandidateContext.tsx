import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { createConfig, itemApi, useConfig, useDiff, useInvalidateCandidate } from '../api/config';
import type { CollectionName, ConfigDocument, ConfigVersion, MutationView } from '../api/types';
import { isApiError, type ApiError } from '../lib/api';
import { useAuth } from '../auth/AuthContext';

export type SaveState = 'idle' | 'saving' | 'saved' | 'error';

interface CandidateCtx {
  configId: string | null;
  select: (id: string | null) => void;
  version: ConfigVersion | undefined;
  doc: ConfigDocument | undefined;
  loading: boolean;
  pending: number;
  saveState: SaveState;
  conflict: ApiError | null;
  clearConflict: () => void;
  create: (name: string, from: string, comment?: string) => Promise<ConfigVersion>;
  /** All writes carry If-Match: revision (optimistic locking). Drag/toggle/wizard = candidate only. */
  add: (c: CollectionName, item: Record<string, unknown>) => Promise<MutationView>;
  update: (c: CollectionName, id: string, item: Record<string, unknown>) => Promise<MutationView>;
  remove: (c: CollectionName, id: string) => Promise<MutationView>;
  reorder: (c: CollectionName, ids: string[]) => Promise<MutationView>;
}
const Ctx = createContext<CandidateCtx | null>(null);
const KEY = 'fwc.candidate';

export function CandidateProvider({ children }: { children: ReactNode }) {
  const [configId, setId] = useState<string | null>(() => {
    try {
      return window.sessionStorage.getItem(KEY);
    } catch {
      return null;
    }
  });
  const [saveState, setSave] = useState<SaveState>('idle');
  const [conflict, setConflict] = useState<ApiError | null>(null);
  const { can } = useAuth();
  const readable = can('policy.read');
  const q = useConfig(configId, readable);
  const diff = useDiff(configId, null, readable);
  const invalidate = useInvalidateCandidate();
  const select = useCallback((id: string | null) => {
    setId(id);
    try {
      if (id) window.sessionStorage.setItem(KEY, id);
      else window.sessionStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  }, []);
  const run = useCallback(
    async (fn: (id: string, rev: number | undefined) => Promise<MutationView>) => {
      if (!configId) throw new Error('Nenhum candidato selecionado');
      setSave('saving');
      try {
        const r = await fn(configId, q.data?.revision);
        setSave('saved');
        return r;
      } catch (e) {
        setSave('error');
        if (isApiError(e) && e.code === 'CONFLICT') setConflict(e);
        throw e;
      } finally {
        invalidate(configId);
      }
    },
    [configId, q.data?.revision, invalidate],
  );
  const value = useMemo<CandidateCtx>(
    () => ({
      configId,
      select,
      version: q.data,
      doc: q.data?.document,
      loading: q.isLoading,
      pending: diff.data?.pending_changes ?? 0,
      saveState,
      conflict,
      clearConflict: () => setConflict(null),
      create: async (name, from, comment = '') => {
        const v = await createConfig({ name, from, comment });
        select(v.id);
        return v;
      },
      add: (c, item) => run((id, rev) => itemApi.add(id, c, item, rev)),
      update: (c, itemId, item) => run((id, rev) => itemApi.update(id, c, itemId, item, rev)),
      remove: (c, itemId) => run((id, rev) => itemApi.remove(id, c, itemId, rev)),
      reorder: (c, ids) => run((id, rev) => itemApi.reorder(id, c, ids, rev)),
    }),
    [configId, select, q.data, q.isLoading, diff.data?.pending_changes, saveState, conflict, run],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCandidate(): CandidateCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('CandidateProvider ausente');
  return c;
}
