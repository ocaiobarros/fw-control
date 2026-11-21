import { useEffect, useId, useRef, type ReactNode } from 'react';
import { errorMessage, isApiError } from '../api/client';
import type { Source } from '../api/types';
import type { ApiState } from '../hooks/useApi';
import { NO_DATA } from '../format';

/* ------------------------------------------------------------------ badges */
export type Tone = 'ok' | 'warn' | 'crit' | 'info' | 'neutral' | 'accent';

export function Badge({ tone = 'neutral', children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span className={`badge badge-${tone}`} title={title}>
      {children}
    </span>
  );
}

/** Mandatory on every operational screen: where the data comes from. */
export function SourceBadge({ source }: { source: Source }) {
  return source === 'OBSERVED' ? (
    <span className="source source-observed" title="Estado real do host de produção, somente leitura">
      OBSERVADO <small>host real · somente leitura</small>
    </span>
  ) : (
    <span className="source source-candidate" title="Configuração candidata: não está aplicada ao firewall de produção">
      CANDIDATO <small>configuração candidata · não aplicada</small>
    </span>
  );
}

export function healthTone(state: string | null | undefined): Tone {
  switch ((state || '').toUpperCase()) {
    case 'OPERATIONAL':
    case 'OK':
    case 'HEALTHY':
    case 'UP':
    case 'IN_SYNC':
    case 'PASS_OBSERVED':
    case 'ON':
    case 'NORMAL':
      return 'ok';
    case 'DEGRADED':
    case 'WARNING':
    case 'DRIFT_DETECTED':
    case 'POTENTIAL_DEVIATION':
    case 'SHED':
    case 'ELEVATED':
    case 'SUSPICIOUS':
      return 'warn';
    case 'CRITICAL':
    case 'DOWN':
    case 'ERROR':
    case 'UNDER_ATTACK':
    case 'SATURATED':
      return 'crit';
    default:
      return 'neutral';
  }
}

export function StateBadge({ state }: { state: string | null | undefined }) {
  return <Badge tone={healthTone(state)}>{state || NO_DATA}</Badge>;
}

export function NoData({ label = NO_DATA }: { label?: string }) {
  return <span className="nodata">{label}</span>;
}

/** Render a formatted value, or "sem dados" when the formatter returned it. */
export function Val({ text }: { text: string }) {
  return text === NO_DATA ? <NoData /> : <>{text}</>;
}

/* ------------------------------------------------------------------ async states */
export function Loading({ label = 'Carregando…' }: { label?: string }) {
  return (
    <div className="state state-loading" role="status" aria-live="polite">
      <span className="spinner" aria-hidden="true" /> {label}
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const code = isApiError(error) ? error.code : null;
  const status = isApiError(error) ? error.status : null;
  return (
    <div className="state state-error" role="alert">
      <strong>Erro{status ? ` ${status}` : ''}{code ? ` · ${code}` : ''}</strong>
      <span>{errorMessage(error)}</span>
      {onRetry && (
        <button type="button" className="btn btn-small" onClick={onRetry}>
          Tentar novamente
        </button>
      )}
    </div>
  );
}

export function Empty({ children = 'Nenhum registro.' }: { children?: ReactNode }) {
  return <div className="state state-empty">{children}</div>;
}

export function AsyncView<T>({
  state,
  children,
  isEmpty,
  emptyText,
}: {
  state: ApiState<T>;
  children: (data: T) => ReactNode;
  isEmpty?: (data: T) => boolean;
  emptyText?: ReactNode;
}) {
  const { data, error, loading, reload } = state;
  if (data === undefined) {
    if (error) return <ErrorBox error={error} onRetry={reload} />;
    if (loading) return <Loading />;
    return <Empty>{emptyText ?? 'Sem dados.'}</Empty>;
  }
  return (
    <>
      {error ? <ErrorBox error={error} onRetry={reload} /> : null}
      {isEmpty && isEmpty(data) ? <Empty>{emptyText ?? 'Nenhum registro.'}</Empty> : children(data)}
    </>
  );
}

/* ------------------------------------------------------------------ layout pieces */
export function PageHeader({
  title,
  source,
  children,
}: {
  title: string;
  source?: Source | 'BOTH';
  children?: ReactNode;
}) {
  return (
    <header className="page-header">
      <h1>{title}</h1>
      <div className="page-header-badges">
        {source === 'BOTH' ? (
          <>
            <SourceBadge source="OBSERVED" />
            <SourceBadge source="CANDIDATE" />
          </>
        ) : source ? (
          <SourceBadge source={source} />
        ) : null}
      </div>
      {children ? <div className="page-header-actions">{children}</div> : null}
    </header>
  );
}

export function Card({
  title,
  children,
  actions,
  className = '',
}: {
  title?: ReactNode;
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <div className="card-head">
          {title ? <h2>{title}</h2> : <span />}
          {actions ? <div className="card-actions">{actions}</div> : null}
        </div>
      )}
      <div className="card-body">{children}</div>
    </section>
  );
}

export function HelpBox({ title, children }: { title: string; children: ReactNode }) {
  return (
    <aside className="helpbox" aria-label={title}>
      <strong>{title}</strong>
      <div>{children}</div>
    </aside>
  );
}

export function Notice({ tone = 'info', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <div className={`notice notice-${tone}`} role={tone === 'crit' ? 'alert' : 'note'}>
      {children}
    </div>
  );
}

export function KeyValue({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <dl className="kv">
      {rows.map(([k, v], i) => (
        <div key={i} className="kv-row">
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function JsonBlock({ value }: { value: unknown }) {
  if (value === null || value === undefined) return <NoData />;
  return <pre className="code">{typeof value === 'string' ? value : JSON.stringify(value, null, 2)}</pre>;
}

/* ------------------------------------------------------------------ tabs */
export interface TabDef {
  id: string;
  label: ReactNode;
}
export function Tabs({
  tabs,
  active,
  onChange,
  label,
}: {
  tabs: TabDef[];
  active: string;
  onChange: (id: string) => void;
  label: string;
}) {
  const base = useId();
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {tabs.map((t) => (
        <button
          key={t.id}
          id={`${base}-${t.id}`}
          type="button"
          role="tab"
          aria-selected={active === t.id}
          className={`tab ${active === t.id ? 'tab-active' : ''}`}
          onClick={() => onChange(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ toggle */
export function Toggle({
  checked,
  onChange,
  label,
  disabled,
  title,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: ReactNode;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <label className={`toggle ${disabled ? 'toggle-disabled' : ''}`} title={title}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-track" aria-hidden="true" />
      <span>{label}</span>
    </label>
  );
}

/* ------------------------------------------------------------------ modal */
export function Modal({
  title,
  onClose,
  children,
  footer,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const titleId = useId();
  // keep the latest onClose without re-running the focus effect (parents re-render while polling)
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const first = ref.current?.querySelector<HTMLElement>('.modal-body input, .modal-body select, .modal-body textarea, .modal-body button');
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      prev?.focus();
    };
  }, []);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={ref}>
        <div className="modal-head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="btn btn-ghost" aria-label="Fechar" onClick={onClose}>
            ×
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ pagination */
export function Pagination({
  total,
  limit,
  offset,
  onChange,
}: {
  total: number;
  limit: number;
  offset: number;
  onChange: (offset: number) => void;
}) {
  const page = Math.floor(offset / limit) + 1;
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <nav className="pagination" aria-label="Paginação">
      <button type="button" className="btn btn-small" disabled={offset <= 0} onClick={() => onChange(0)}>
        « Primeira
      </button>
      <button
        type="button"
        className="btn btn-small"
        disabled={offset <= 0}
        onClick={() => onChange(Math.max(0, offset - limit))}
      >
        ‹ Anterior
      </button>
      <span>
        Página {page} de {pages} · {total.toLocaleString('pt-BR')} registros
      </span>
      <button
        type="button"
        className="btn btn-small"
        disabled={offset + limit >= total}
        onClick={() => onChange(offset + limit)}
      >
        Próxima ›
      </button>
    </nav>
  );
}

/* ------------------------------------------------------------------ disabled-with-reason button */
/** Disabled button that still shows its reason (tooltip + visible text for screen readers). */
export function BlockedButton({ label, reason }: { label: string; reason: string }) {
  const id = useId();
  return (
    <span className="blocked" title={reason} tabIndex={0} aria-describedby={id}>
      <button type="button" className="btn btn-danger" disabled aria-disabled="true">
        {label}
      </button>
      <span id={id} className="blocked-reason">
        {reason}
      </span>
    </span>
  );
}
