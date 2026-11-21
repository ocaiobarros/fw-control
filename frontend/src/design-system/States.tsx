import type { ReactNode } from 'react';
import { ControlPlaneOffline, isApiError } from '../lib/api';
import { t } from '../i18n';

export function Skeleton({ height = 16, width = '100%', count = 1 }: { height?: number; width?: number | string; count?: number }) {
  return (
    <div className="col" aria-busy="true" aria-label={t.loading}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="skeleton" style={{ height, width }} />
      ))}
    </div>
  );
}

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children && <div className="small" style={{ marginTop: 6 }}>{children}</div>}
      {action && <div style={{ marginTop: 12 }}>{action}</div>}
    </div>
  );
}

/** Explanatory error (never a bare "Error 500", §430). Distinguishes control-plane loss from data-plane state. */
export function ErrorState({ error, what, onRetry }: { error: unknown; what: string; onRetry?: () => void }) {
  let title = `Não foi possível ${what}.`;
  let detail = '';
  if (error instanceof ControlPlaneOffline) {
    title = `${t.controlPlaneOffline}`;
    detail = 'A API do produto não respondeu. Isso não indica falha do firewall.';
  } else if (isApiError(error)) {
    detail = `${error.code}${error.detail ? ` — ${error.detail}` : ''} (HTTP ${error.status})`;
    if (error.code === 'NOT_OBSERVED') title = `Dado ainda não coletado: ${what}. Telemetria ausente ≠ zero.`;
    if (error.code === 'FORBIDDEN') title = `Sem permissão para ${what}.`;
  } else if (error instanceof Error) detail = error.message;
  return (
    <div className="error-state" role="alert">
      <strong>{title}</strong>
      {detail && (
        <details>
          <summary className="small">Detalhes técnicos</summary>
          <code className="small">{detail}</code>
        </details>
      )}
      {onRetry && (
        <div style={{ marginTop: 8 }}>
          <button type="button" className="btn sm" onClick={onRetry}>
            {t.retry}
          </button>
        </div>
      )}
    </div>
  );
}

/** Renders loading / error / data for a TanStack query result. */
export function QueryView<T>({ q, what, children, skeleton = 4 }: {
  q: { data: T | undefined; error: unknown; isLoading: boolean; refetch: () => unknown }; what: string; children: (d: T) => ReactNode; skeleton?: number;
}) {
  if (q.isLoading) return <Skeleton count={skeleton} height={20} />;
  if (q.error || q.data === undefined) return <ErrorState error={q.error} what={what} onRetry={() => void q.refetch()} />;
  return <>{children(q.data)}</>;
}

/** Unknown is never zero: renders "sem dados" consistently. */
export const Unknown = ({ text = t.noData }: { text?: string }) => <span className="badge unknown">? {text}</span>;
