import { Badge } from '../design-system';
import { useLive } from './LiveContext';

/** LIVE / RECONNECTING / OFFLINE (§466) + telemetry state. Never pretends to be live. */
export function ConnectionStatus() {
  const { stream, apiOnline, snapshot } = useLive();
  const state = !apiOnline ? 'OFFLINE' : stream;
  const tone = state === 'LIVE' ? 'ok' : state === 'RECONNECTING' ? 'warn' : 'crit';
  return (
    <span className="row" style={{ gap: 6 }} aria-live="polite">
      <Badge tone={tone} title="Conexão com o control plane (API)">{state === 'LIVE' ? '● LIVE' : state === 'RECONNECTING' ? '◌ RECONECTANDO' : '× OFFLINE'}</Badge>
      {snapshot && snapshot.telemetry === 'DEGRADED' && <Badge tone="warn">! TELEMETRY DEGRADED</Badge>}
    </span>
  );
}
