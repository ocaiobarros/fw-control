import { useSystemInfo } from '../api/system';
import { Badge } from '../design-system';
import { t } from '../i18n';
import { useLive } from './LiveContext';

/** Persistent mode banner + control-plane-offline distinction (§467-468). */
export function ObserveBanner() {
  const info = useSystemInfo();
  const { apiOnline } = useLive();
  return (
    <div className="no-print" role="region" aria-label="Modo do produto">
      {!apiOnline && (
        <div className="callout crit" role="alert" style={{ borderRadius: 0 }}>
          <strong>{t.controlPlaneOffline}</strong> Operações críticas estão bloqueadas até a reconexão.
        </div>
      )}
      <div className="callout candidate" style={{ borderRadius: 0, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <Badge tone="candidate">{info.data?.mode ?? 'OBSERVE_ONLY'}</Badge>
        <span className="small">{t.observeOnly}</span>
      </div>
    </div>
  );
}

/** Per-module gate badge, e.g. "Firewall Policies: OBSERVE ONLY" (§475). */
export function GateBadge({ gate, label }: { gate: string; label?: string }) {
  const info = useSystemInfo();
  const all = { ...(info.data?.gates ?? {}), ...(info.data?.networking_gates ?? {}) };
  const enabled = all[gate] === true;
  return (
    <Badge tone={enabled ? 'ok' : 'neutral'} title={`Gate ${gate}`}>
      {label ? `${label}: ` : ''}
      {enabled ? 'WRITE ENABLED' : 'OBSERVE ONLY'}
    </Badge>
  );
}
