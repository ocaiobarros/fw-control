import { useMemo, useState } from 'react';
import type { Timeline } from '../api/types';
import { useApi } from '../hooks/useApi';
import { fmtDate } from '../format';
import { AsyncView, Badge, JsonBlock, type Tone } from './ui';

function kindTone(kind: string): Tone {
  const k = kind.toLowerCase();
  if (/attack|threat|incident|critical|lockout|tamper/.test(k)) return 'crit';
  if (/drift|alert|warn|gap|conflict|ownership|deviation/.test(k)) return 'warn';
  if (/audit|login|config/.test(k)) return 'info';
  return 'neutral';
}

/** /forensics/timeline rendered as a vertical timeline with kind filter. */
export function TimelineView({ preFilter, limit = 200 }: { preFilter?: RegExp; limit?: number }) {
  const state = useApi<Timeline>(`/forensics/timeline?limit=${limit}`, 60_000);
  const [kind, setKind] = useState('');
  const [all, setAll] = useState(false);
  const kinds = useMemo(() => [...new Set((state.data?.items ?? []).map((i) => i.kind))].sort(), [state.data]);
  return (
    <AsyncView state={state} isEmpty={(d) => d.items.length === 0} emptyText="Nenhum evento registrado.">
      {(d) => {
        let items = d.items;
        if (preFilter && !all) items = items.filter((i) => preFilter.test(i.kind) || preFilter.test(i.summary));
        if (kind) items = items.filter((i) => i.kind === kind);
        items = [...items].sort((a, b) => b.ts.localeCompare(a.ts));
        return (
          <>
            <div className="filters">
              <label className="field field-inline">
                <span>Tipo</span>
                <select value={kind} onChange={(e) => setKind(e.target.value)}>
                  <option value="">todos</option>
                  {kinds.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </label>
              {preFilter && (
                <label className="field-check">
                  <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> mostrar todos os eventos
                </label>
              )}
              <span className="muted small">{items.length} eventos (últimos {limit} consultados)</span>
            </div>
            {items.length === 0 ? (
              <p className="muted">Nenhum evento corresponde ao filtro.</p>
            ) : (
              <ol className="timeline">
                {items.map((i, idx) => (
                  <li key={`${i.ts}-${idx}`} className={`tl-${kindTone(i.kind)}`}>
                    <time dateTime={i.ts}>{fmtDate(i.ts)}</time>
                    <div>
                      <Badge tone={kindTone(i.kind)}>{i.kind}</Badge> {i.source && <span className="muted small">{i.source}</span>}
                      <p>{i.summary}</p>
                      {i.data !== null && i.data !== undefined && (
                        <details>
                          <summary>dados</summary>
                          <JsonBlock value={i.data} />
                        </details>
                      )}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </>
        );
      }}
    </AsyncView>
  );
}
