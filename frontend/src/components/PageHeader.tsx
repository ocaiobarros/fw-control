import type { ReactNode } from 'react';
import { SemBadge } from '../ui/primitives';
import { GateBadge } from './ObserveBanner';

/** Cabeçalho legado no padrão 2026: título compacto, linha operacional, fonte do dado (observado/candidato) e gate do módulo. */
export function PageHeader({ title, subtitle, source, gate, gateLabel, actions }: {
  title: string; subtitle?: ReactNode; source?: 'OBSERVED' | 'CANDIDATE' | 'BOTH'; gate?: string; gateLabel?: string; actions?: ReactNode;
}) {
  return (
    <header className="mb-3 flex flex-wrap items-center gap-3">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="m-0 text-[18px] font-semibold tracking-tight text-fg-strong">{title}</h1>
          {(source === 'OBSERVED' || source === 'BOTH') && <SemBadge sem="inspect">observado</SemBadge>}
          {(source === 'CANDIDATE' || source === 'BOTH') && <SemBadge sem="candidate">candidato</SemBadge>}
          {source === 'BOTH' && <a href="/historico" title="Diff candidato × versões (Histórico → Comparar)" className="no-underline"><SemBadge sem="info">diff</SemBadge></a>}
          {gate && <GateBadge gate={gate} label={gateLabel} />}
        </div>
        {subtitle && <p className="m-0 mt-0.5 text-[12.5px] text-fg-secondary">{subtitle}</p>}
      </div>
      <span className="flex-1" />
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
