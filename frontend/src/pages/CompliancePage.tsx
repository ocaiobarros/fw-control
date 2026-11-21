import { useState } from 'react';
import type { ComplianceMatrix, ComplianceObservation } from '../api/types';
import { useApi } from '../hooks/useApi';
import { fmtDate } from '../format';
import { AsyncView, Badge, Card, JsonBlock, Notice, PageHeader, Tabs, type Tone } from '../components/ui';

const FAMILIES = ['IPv4', 'IPv6', 'Firewall', 'NAT', 'Routing', 'VPN', 'DNS/DHCP', 'QoS', 'API', 'Logging'];
const STATES = ['PASS_OBSERVED', 'POTENTIAL_DEVIATION', 'UNKNOWN', 'NOT_APPLICABLE', 'NOT_OBSERVED'];
const STATE_TONE: Record<string, Tone> = {
  PASS_OBSERVED: 'ok',
  POTENTIAL_DEVIATION: 'warn',
  UNKNOWN: 'neutral',
  NOT_APPLICABLE: 'neutral',
  NOT_OBSERVED: 'info',
};

function familyKey(f: string): string {
  const hit = FAMILIES.find((x) => x.toLowerCase() === f.toLowerCase());
  if (hit) return hit;
  if (/dns|dhcp/i.test(f)) return 'DNS/DHCP';
  return f;
}

function Observations() {
  const state = useApi<{ items: ComplianceObservation[] }>('/compliance/observations');
  const [stateFilter, setStateFilter] = useState('');
  return (
    <AsyncView state={state} isEmpty={(d) => d.items.length === 0} emptyText="Nenhuma observação de conformidade.">
      {(d) => {
        const items = stateFilter ? d.items.filter((i) => i.state === stateFilter) : d.items;
        const groups = new Map<string, ComplianceObservation[]>();
        for (const f of FAMILIES) groups.set(f, []);
        for (const it of items) {
          const k = familyKey(it.family);
          groups.set(k, [...(groups.get(k) ?? []), it]);
        }
        const counts = STATES.map((s) => [s, d.items.filter((i) => i.state === s).length] as const);
        return (
          <>
            <div className="stats">
              {counts.map(([s, n]) => (
                <button
                  key={s}
                  type="button"
                  className={`stat stat-btn ${stateFilter === s ? 'stat-active' : ''}`}
                  aria-pressed={stateFilter === s}
                  onClick={() => setStateFilter(stateFilter === s ? '' : s)}
                >
                  <span>{s}</span>
                  <strong>{n}</strong>
                </button>
              ))}
            </div>
            {[...groups.entries()].map(([fam, list]) => (
              <Card key={fam} title={`${fam} (${list.length})`}>
                {list.length === 0 ? (
                  <p className="muted small">Nenhuma observação nesta família{stateFilter ? ' com o filtro atual' : ''}.</p>
                ) : (
                  <div className="table-wrap">
                    <table className="table table-compact">
                      <thead>
                        <tr>
                          <th scope="col">Norma / seção</th>
                          <th scope="col">Requisito</th>
                          <th scope="col">Estado</th>
                          <th scope="col">Observado</th>
                          <th scope="col">Impacto</th>
                          <th scope="col">Mudança em produção</th>
                          <th scope="col">Evidência</th>
                        </tr>
                      </thead>
                      <tbody>
                        {list.map((o) => (
                          <tr key={o.id}>
                            <td>
                              {o.standard}
                              {o.section ? <div className="small muted">§ {o.section}</div> : null}
                            </td>
                            <td>{o.requirement}</td>
                            <td>
                              <Badge tone={STATE_TONE[o.state] ?? 'neutral'}>{o.state}</Badge>
                              {o.classification ? <div className="small muted">{o.classification}</div> : null}
                            </td>
                            <td>{o.observed ?? '—'}</td>
                            <td>{o.impact ?? '—'}</td>
                            <td>
                              <code>production_change: {o.production_change}</code>
                            </td>
                            <td>
                              {o.evidence === null || o.evidence === undefined ? (
                                '—'
                              ) : (
                                <details>
                                  <summary>ver</summary>
                                  <JsonBlock value={o.evidence} />
                                </details>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            ))}
          </>
        );
      }}
    </AsyncView>
  );
}

function Matrix() {
  const state = useApi<ComplianceMatrix>('/compliance/matrix');
  return (
    <AsyncView state={state} isEmpty={(d) => d.items.length === 0} emptyText="Matriz vazia.">
      {(d) => {
        const cols = [...new Set(d.items.flatMap((i) => Object.keys(i)))];
        return (
          <>
            <p className="muted small">Status das normas verificado em {fmtDate(d.verified_at)}.</p>
            <div className="table-wrap">
              <table className="table table-compact">
                <thead>
                  <tr>
                    {cols.map((c) => (
                      <th key={c} scope="col">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {d.items.map((row, i) => (
                    <tr key={i}>
                      {cols.map((c) => {
                        const v = row[c];
                        return (
                          <td key={c}>
                            {v === null || v === undefined ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v)}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        );
      }}
    </AsyncView>
  );
}

export function CompliancePage() {
  const [tab, setTab] = useState('obs');
  return (
    <div className="page">
      <PageHeader title="Conformidade" source="OBSERVED" />
      <Notice tone="info">
        Avaliação somente leitura: cada observação informa <code>production_change: NONE</code>. Desvios potenciais exigem
        análise e um ciclo de mudança próprio — não há correção automática.
      </Notice>
      <Tabs
        label="Conformidade"
        tabs={[
          { id: 'obs', label: 'Observações por família' },
          { id: 'matrix', label: 'Matriz de normas' },
        ]}
        active={tab}
        onChange={setTab}
      />
      {tab === 'obs' ? <Observations /> : <Matrix />}
    </div>
  );
}
