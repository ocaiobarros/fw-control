import { useMemo, useState } from 'react';
import { useCompliance, useMatrix } from '../../api/observed';
import type { ComplianceObs } from '../../api/types';
import { PageHeader } from '../../components/PageHeader';
import { Badge, Card, DataTable, Input, QueryView, StatusBadge, Tabs } from '../../design-system';

const FAMILIES = ['IPv4', 'IPv6', 'Firewall', 'NAT', 'Routing', 'VPN', 'DNS/DHCP', 'QoS', 'API', 'Logging'];

/** Read-only observations. No "Corrigir tudo": findings never generate changes (§454). */
export default function CompliancePage() {
  const [tab, setTab] = useState('obs');
  const obs = useCompliance();
  const matrix = useMatrix();
  const [filter, setFilter] = useState('');
  return (
    <div className="page">
      <PageHeader title="Conformidade" source="OBSERVED" subtitle="Observações por família de standards. Toda observação tem production_change: NONE — conformidade ≠ auto-remediação." />
      <Tabs tabs={[{ id: 'obs', label: 'Observações da produção' }, { id: 'matrix', label: 'Matriz de standards' }]} active={tab} onChange={setTab}>
        {tab === 'obs' ? (
          <QueryView q={obs} what="avaliar conformidade">
            {(d) => <ObsView items={d.items} />}
          </QueryView>
        ) : (
          <QueryView q={matrix} what="ler a matriz">
            {(m) => (
              <div className="col">
                <div className="callout info small">{m.statement} Verificado em {m.verified_at} (RFC Editor).</div>
                <Input aria-label="Filtrar" placeholder="Filtrar (RFC, família, feature)…" value={filter} onChange={(e) => setFilter(e.target.value)} />
                <DataTable
                  rows={m.items.filter((r) => !filter || `${r.standard} ${r.family} ${r.feature} ${r.title}`.toLowerCase().includes(filter.toLowerCase()))}
                  rowKey={(r) => r.standard}
                  columns={[
                    { key: 's', header: 'Standard', render: (r) => <strong>{r.standard}</strong> },
                    { key: 't', header: 'Título', render: (r) => <span className="small">{r.title}</span> },
                    { key: 'r', header: 'Status RFC', render: (r) => r.rfc_status ?? r.kind },
                    { key: 'o', header: 'Obsoleta por', render: (r) => r.obsoleted_by.join(', ') || '—' },
                    { key: 'f', header: 'Família', render: (r) => r.family },
                    { key: 'a', header: 'Aplicável', render: (r) => r.applicable },
                    { key: 'x', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
                    { key: 'n', header: 'Notas', render: (r) => <span className="small">{r.notes}</span> },
                  ]}
                />
              </div>
            )}
          </QueryView>
        )}
      </Tabs>
    </div>
  );
}

function ObsView({ items }: { items: ComplianceObs[] }) {
  const by = useMemo(() => {
    const m = new Map<string, ComplianceObs[]>();
    for (const f of FAMILIES) m.set(f, []);
    for (const i of items) m.set(i.family, [...(m.get(i.family) ?? []), i]);
    return m;
  }, [items]);
  return (
    <div className="col">
      {[...by.entries()].map(([fam, list]) => (
        <Card key={fam} title={fam} actions={<span className="row small">{['PASS_OBSERVED', 'POTENTIAL_DEVIATION', 'UNKNOWN', 'NOT_APPLICABLE'].map((s) => <Badge key={s} tone="neutral">{s}: {list.filter((x) => x.state === s).length}</Badge>)}</span>}>
          {list.length === 0 ? (
            <span className="small muted">Sem observações (NOT_OBSERVED).</span>
          ) : (
            <ul style={{ listStyle: 'none', padding: 0, margin: 0 }} className="col">
              {list.map((o) => (
                <li key={o.id} className={`callout ${o.state === 'POTENTIAL_DEVIATION' ? 'warn' : o.state === 'PASS_OBSERVED' ? '' : 'info'}`}>
                  <div className="row"><StatusBadge status={o.state} /><strong>{o.standard}</strong><span className="small muted">{o.section}</span><code className="small">{o.id}</code></div>
                  <div>{o.requirement}</div>
                  <div className="small">Observado: {o.observed}</div>
                  {o.impact && <div className="small">Impacto: {o.impact} {o.classification && <Badge tone="warn">{o.classification}</Badge>}</div>}
                  <div className="small subtle">production_change: {o.production_change}{o.lab_test ? ` · teste LAB: ${o.lab_test}` : ''}</div>
                </li>
              ))}
            </ul>
          )}
        </Card>
      ))}
    </div>
  );
}
