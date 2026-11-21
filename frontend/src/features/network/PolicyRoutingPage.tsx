import { useObservedRoutes } from '../../api/observed';
import { usePlan } from '../../api/config';
import { useCandidate } from '../../candidate/CandidateContext';
import { NeedCandidate } from '../../candidate/ConfigSelector';
import { PageHeader } from '../../components/PageHeader';
import { Card, CodeViewer, DataTable, QueryView } from '../../design-system';

export default function PolicyRoutingPage() {
  const routes = useObservedRoutes();
  const { configId } = useCandidate();
  const plan = usePlan(configId);
  return (
    <div className="page">
      <PageHeader title="Policy Routing" source="BOTH" gate="POLICY_ROUTING" subtitle="Regras observadas (ip rule) e o plano gerado a partir da intenção do candidato (nunca aplicado)." />
      <div className="grid cols-2">
        <Card title="Observado: ip rule">
          <QueryView q={routes} what="ler regras">
            {(d) => (
              <DataTable
                rows={d.rules}
                rowKey={(r, i) => `${r.family}-${r.priority}-${i}`}
                columns={[
                  { key: 'p', header: 'Prioridade', render: (r) => r.priority },
                  { key: 'f', header: 'Fam.', render: (r) => `IPv${r.family}` },
                  { key: 's', header: 'Seletor', render: (r) => <code>{Object.entries(r.selector).map(([k, v]) => `${k} ${v}`).join(' ') || 'from all'}</code> },
                  { key: 'a', header: 'Ação', render: (r) => `${r.action}${r.table !== null ? ` ${r.table}` : ''}` },
                ]}
              />
            )}
          </QueryView>
        </Card>
        <Card title="Candidato: plano técnico (Avançado)">
          {!configId ? (
            <NeedCandidate />
          ) : (
            <QueryView q={plan} what="gerar o plano">
              {(p) => (
                <div className="col">
                  <div className="callout info small">{p.gate} — applied: {String(p.applied)}</div>
                  <CodeViewer text={[...p.iproute2, '', ...p.nft].join('\n')} label="Plano iproute2/nft" />
                  <ul className="small muted">{p.notes.map((n) => <li key={n}>{n}</li>)}</ul>
                </div>
              )}
            </QueryView>
          )}
        </Card>
      </div>
    </div>
  );
}
