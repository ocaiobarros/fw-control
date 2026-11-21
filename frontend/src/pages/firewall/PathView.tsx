import type { ReactNode } from 'react';
import { Badge, type Tone } from '../../components/ui';

export interface PathStep {
  key: string;
  label: string;
  /** null = not evaluated in this path. */
  result: string | null;
  tone?: Tone;
  detail?: ReactNode;
}

/** Horizontal pipeline: ingress → conntrack → DNAT → routing → filter → SNAT → final. */
export function PathPipeline({ steps }: { steps: PathStep[] }) {
  return (
    <ol className="pipeline" aria-label="Caminho do pacote">
      {steps.map((s) => (
        <li key={s.key} className={`pipeline-step ${s.result === null ? 'pipeline-skip' : ''} pipeline-${s.tone ?? 'neutral'}`}>
          <span className="pipeline-label">{s.label}</span>
          <span className="pipeline-result">{s.result ?? 'não avaliado'}</span>
          {s.detail ? <span className="pipeline-detail">{s.detail}</span> : null}
        </li>
      ))}
    </ol>
  );
}

export function verdictTone(v: string | null | undefined): Tone {
  const x = (v || '').toUpperCase();
  if (x.startsWith('ACCEPT') || x === 'FORWARD' || x === 'LOCAL' || x === 'MATCH') return 'ok';
  if (x.startsWith('DROP') || x.startsWith('REJECT') || x.includes('UNREACHABLE') || x === 'NO_ROUTE' || x === 'BLACKHOLE' || x === 'PROHIBIT') return 'crit';
  if (x.includes('UNCERTAIN') || x.includes('UNKNOWN')) return 'warn';
  return 'neutral';
}

export function VerdictBadge({ v }: { v: string | null | undefined }) {
  return <Badge tone={verdictTone(v)}>{v || '—'}</Badge>;
}
