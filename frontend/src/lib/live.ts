import { useEffect, useRef, useState } from 'react';
import { API_BASE } from './api';

// Aggregated live snapshot via SSE (/live, event "snapshot", bounded ~5 min server-side).
// Reconnects with exponential backoff (1s → 30s). One connection for the whole app.
export interface LiveSnapshot {
  ts: string;
  overall: 'OPERATIONAL' | 'ATTENTION' | 'DEGRADED' | 'CRITICAL' | 'UNKNOWN';
  subsystems: Record<string, string>;
  rates: Record<string, { rx_bps: number; tx_bps: number; rx_pps: number; tx_pps: number; rx_drops: number; tx_drops: number }> | null;
  conntrack: { count: number | null; [k: string]: number | null } | null;
  drift: string;
  telemetry: 'LIVE' | 'DEGRADED';
}

export type LiveStatus = 'LIVE' | 'RECONNECTING' | 'OFFLINE';

export function useLiveStream(enabled: boolean): { snapshot: LiveSnapshot | null; status: LiveStatus; history: LiveSnapshot[] } {
  const [snapshot, setSnapshot] = useState<LiveSnapshot | null>(null);
  const [status, setStatus] = useState<LiveStatus>('RECONNECTING');
  const [history, setHistory] = useState<LiveSnapshot[]>([]);
  const attempt = useRef(0);
  useEffect(() => {
    if (!enabled) return undefined;
    let es: EventSource | null = null;
    let timer: number | undefined;
    let closed = false;
    const connect = () => {
      es = new EventSource(`${API_BASE}/live`, { withCredentials: true });
      es.addEventListener('snapshot', (ev) => {
        attempt.current = 0;
        setStatus('LIVE');
        try {
          const s = JSON.parse((ev as MessageEvent<string>).data) as LiveSnapshot;
          setSnapshot(s);
          setHistory((h) => [...h.slice(-149), s]); // bounded client history (~5 min @ 2 s)
        } catch {
          /* malformed frame ignored */
        }
      });
      es.onerror = () => {
        es?.close();
        if (closed) return;
        attempt.current += 1;
        setStatus(attempt.current > 4 ? 'OFFLINE' : 'RECONNECTING');
        const delay = Math.min(30_000, 1000 * 2 ** Math.min(attempt.current, 5));
        timer = window.setTimeout(connect, delay);
      };
    };
    connect();
    return () => {
      closed = true;
      es?.close();
      if (timer) window.clearTimeout(timer);
    };
  }, [enabled]);
  return { snapshot, status, history };
}
