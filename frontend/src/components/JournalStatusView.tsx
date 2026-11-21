import type { JournalGap, JournalStatus } from '../api/types';
import { useApi } from '../hooks/useApi';
import { fmtBytes, fmtDate, fmtNum } from '../format';
import { AsyncView, Badge, JsonBlock, KeyValue, Notice, StateBadge } from './ui';

function scalar(v: unknown, key: string): string {
  if (v === null || v === undefined) return 'sem dados';
  if (typeof v === 'boolean') return v ? 'sim' : 'não';
  if (typeof v === 'number') return /bytes|size|cap/i.test(key) ? fmtBytes(v) : fmtNum(v);
  if (typeof v === 'string') return /_at$|^ts$|time/i.test(key) ? fmtDate(v) : v;
  return JSON.stringify(v);
}

function gapRange(g: JournalGap): string {
  const a = g.start ?? g.from;
  const b = g.end ?? g.to;
  return `${a ? fmtDate(a) : '?'} → ${b ? fmtDate(b) : 'em aberto'}`;
}

/** /observability/journal (shape not fixed by the contract): known keys rendered, rest shown raw. */
export function JournalStatusView() {
  const state = useApi<JournalStatus>('/observability/journal', 30_000);
  return (
    <AsyncView state={state}>
      {(j) => {
        const gaps = Array.isArray(j.gaps) ? j.gaps : null;
        const consumers = Array.isArray(j.consumers) ? j.consumers : null;
        const scalars = Object.entries(j).filter(([k, v]) => !['gaps', 'consumers'].includes(k) && (v === null || typeof v !== 'object'));
        const nested = Object.entries(j).filter(([k, v]) => !['gaps', 'consumers'].includes(k) && v !== null && typeof v === 'object');
        return (
          <>
            <div className="row">
              {j.state !== undefined && (
                <span>
                  Estado: <StateBadge state={j.state ?? null} />
                </span>
              )}
              {j.pressure !== undefined && (
                <span>
                  Pressão: <StateBadge state={j.pressure ?? null} />
                </span>
              )}
            </div>
            <KeyValue rows={scalars.filter(([k]) => k !== 'state' && k !== 'pressure').map(([k, v]): [string, string] => [k, scalar(v, k)])} />
            <h3>Gaps de ingestão</h3>
            {gaps === null ? (
              <Notice tone="info">A API não informou a lista de gaps: sem dados (não significa ausência de gaps).</Notice>
            ) : gaps.length === 0 ? (
              <p>Nenhum gap registrado.</p>
            ) : (
              <>
                <Notice tone="warn">
                  <strong>INGEST_GAP</strong>: há períodos sem telemetria. Nesses intervalos a ausência de dado não significa
                  zero tráfego ou zero eventos.
                </Notice>
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th scope="col">Tipo</th>
                      <th scope="col">Período</th>
                      <th scope="col">Motivo</th>
                      <th scope="col">Registros perdidos</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gaps.map((g, i) => (
                      <tr key={i} className="row-gap">
                        <td>
                          <Badge tone="warn">{g.kind ?? 'INGEST_GAP'}</Badge>
                        </td>
                        <td>{gapRange(g)}</td>
                        <td>{g.reason ?? '—'}</td>
                        <td className="num">{g.records_lost === null || g.records_lost === undefined ? 'desconhecido' : fmtNum(g.records_lost)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
            {consumers && consumers.length > 0 && (
              <>
                <h3>Consumidores</h3>
                <JsonBlock value={consumers} />
              </>
            )}
            {nested.length > 0 && (
              <details>
                <summary>Detalhes adicionais</summary>
                <JsonBlock value={Object.fromEntries(nested)} />
              </details>
            )}
          </>
        );
      }}
    </AsyncView>
  );
}
