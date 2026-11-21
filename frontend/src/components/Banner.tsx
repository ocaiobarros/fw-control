import { useApi } from '../hooks/useApi';
import type { SystemHealth } from '../api/types';
import { healthTone } from './ui';

/** Persistent top banner: product mode + live health pill. */
export function Banner() {
  const health = useApi<SystemHealth>('/system/health', 30_000);
  const overall = health.data?.overall;
  const tone = overall ? healthTone(overall) : 'neutral';
  return (
    <div className="banner" role="region" aria-label="Modo do produto">
      <span className="banner-text">
        <strong>MODO OBSERVE_ONLY — ADOPTION_NOT_AUTHORIZED:</strong> nenhuma alteração é aplicada ao firewall de produção
      </span>
      <span
        className={`pill pill-${tone}`}
        role="status"
        aria-live="polite"
        title={health.error ? 'Falha ao consultar /system/health' : 'Saúde global (/system/health)'}
      >
        <span className="pill-dot" aria-hidden="true" />
        Saúde: {overall ?? (health.error ? 'INDISPONÍVEL' : health.loading ? '…' : 'sem dados')}
      </span>
    </div>
  );
}
