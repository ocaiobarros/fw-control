import { useHealth } from '../api/system';
import { Popover, StatusBadge } from '../design-system';
import { useLive } from './LiveContext';

const LABEL: Record<string, string> = {
  data_plane: 'DATA PLANE', control_plane: 'CONTROL PLANE', observability: 'OBSERVABILITY', history: 'ANALYTICS',
  security_plane: 'SECURITY', integrations: 'INTEGRATIONS',
};

/** Always-visible health (§502): live snapshot when available, otherwise the last /system/health. */
export function HealthPanel() {
  const h = useHealth();
  const { snapshot } = useLive();
  const overall = snapshot?.overall ?? h.data?.overall ?? 'UNKNOWN';
  const subs = h.data?.subsystems ?? {};
  return (
    <Popover label="Saúde do sistema" trigger={<StatusBadge status={overall} label={`Saúde: ${overall}`} />}>
      <div className="col" style={{ minWidth: 320 }}>
        {Object.entries(LABEL).map(([k, label]) => {
          const s = subs[k];
          return (
            <div key={k}>
              <div className="row between">
                <strong className="small">{label}</strong>
                <StatusBadge status={snapshot?.subsystems[k] ?? s?.state ?? 'UNKNOWN'} />
              </div>
              {s?.checks.filter((c) => !c.ok).map((c) => (
                <div key={c.name} className="small muted">× {c.name}{c.detail ? ` — ${c.detail}` : ''}</div>
              ))}
            </div>
          );
        })}
        <p className="small subtle">Unidade ativa ≠ saudável: cada item testa a função real.</p>
      </div>
    </Popover>
  );
}
