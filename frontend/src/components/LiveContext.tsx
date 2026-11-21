import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { registerApiHooks } from '../lib/api';
import { useLiveStream, type LiveSnapshot, type LiveStatus } from '../lib/live';

interface LiveCtx {
  snapshot: LiveSnapshot | null;
  history: LiveSnapshot[];
  stream: LiveStatus;
  /** false when the last API call failed at network level: CONTROL PLANE unreachable (not the data plane). */
  apiOnline: boolean;
}
const Ctx = createContext<LiveCtx>({ snapshot: null, history: [], stream: 'RECONNECTING', apiOnline: true });

export function LiveProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const { snapshot, status, history } = useLiveStream(enabled);
  const [apiOnline, setOnline] = useState(true);
  useEffect(() => registerApiHooks({ connectivity: setOnline }), []);
  return <Ctx.Provider value={{ snapshot, history, stream: status, apiOnline }}>{children}</Ctx.Provider>;
}

export const useLive = (): LiveCtx => useContext(Ctx);
