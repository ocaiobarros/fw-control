import { useNetOwnership, useProbeCatalog } from '../../api/observed';
import { PageHeader } from '../../components/PageHeader';
import { Badge, Card, DataTable, QueryView } from '../../design-system';
import { FirewallWriters } from './FirewallWriters';

export default function NetworkAdvancedPage() {
  const own = useNetOwnership();
  const cat = useProbeCatalog();
  return (
    <div className="page">
      <PageHeader title="Rede — Avançado" source="OBSERVED" subtitle="Quem escreve no firewall (por processo, via auditoria do kernel), ownership de rede e catálogo de probes." />
      <div className="col">
        <FirewallWriters />
        <Card title="Ownership de rede e roteamento">
          <QueryView q={own} what="ler ownership">
            {(o) => (
              <div className="small col">
                <Badge tone={o.conflict ? 'warn' : 'ok'}>{o.classification}</Badge>
                <div>Gerenciador: {o.network_manager}</div>
                <div>Protocolos de rota observados: {o.route_protocols.join(', ')}</div>
                <ul>{o.routing_owners.map((r) => <li key={r}>{r}</li>)}</ul>
              </div>
            )}
          </QueryView>
        </Card>
        <Card title="Catálogo de probes">
          <QueryView q={cat} what="ler catálogo">
            {(c) => (
              <div className="col">
                <div className="callout warn small">{c.note}</div>
                <DataTable
                  rows={c.items}
                  rowKey={(r) => `${r.provider}-${r.service}`}
                  columns={[
                    { key: 'p', header: 'Provedor', render: (r) => r.provider },
                    { key: 's', header: 'Serviço', render: (r) => r.service },
                    { key: 'v', header: 'Verificação', render: (r) => <Badge tone={r.verification_status.startsWith('DOCUMENTED') ? 'info' : 'unknown'}>{r.verification_status}</Badge> },
                    { key: 'm', header: 'O que mede', render: (r) => r.measures ?? '—' },
                    { key: 'f', header: 'Fonte', render: (r) => <span className="small">{r.source}</span> },
                  ]}
                />
              </div>
            )}
          </QueryView>
        </Card>
      </div>
    </div>
  );
}
