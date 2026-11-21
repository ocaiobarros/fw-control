import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

// Selected candidate config version, shared by every CANDIDATO tab. Kept in memory and in
// sessionStorage (it is an identifier, not a credential); storage failures are ignored.
const KEY = 'fwc.selectedConfig';

interface CandidateState {
  configId: string | null;
  setConfigId: (id: string | null) => void;
}

const Ctx = createContext<CandidateState | null>(null);

function initial(): string | null {
  try {
    return window.sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function CandidateProvider({ children }: { children: ReactNode }) {
  const [configId, setId] = useState<string | null>(initial);
  const setConfigId = useCallback((id: string | null) => {
    setId(id);
    try {
      if (id) window.sessionStorage.setItem(KEY, id);
      else window.sessionStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
  }, []);
  const value = useMemo(() => ({ configId, setConfigId }), [configId, setConfigId]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useCandidate(): CandidateState {
  const c = useContext(Ctx);
  if (!c) throw new Error('useCandidate fora do CandidateProvider');
  return c;
}
