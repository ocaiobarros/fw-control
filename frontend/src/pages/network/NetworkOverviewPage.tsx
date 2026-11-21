import type { NetworkOwnership, Topology } from '../../api/types';
import { useApi } from '../../hooks/useApi';
import { TopologyGraph } from '../../components/TopologyGraph';
import { AsyncView, Badge, Card, KeyValue, Notice, PageHeader } from '../../components/ui';

export function NetworkOverviewPage() {
  const topo = useApi<Topology>('/topology', 30_000);
  const own = useApi<NetworkOwnership>('/network/ownership');
  return (
    <div className="page">
      <PageHeader title="Rede — Visão Geral" source="OBSERVED" />
      <Card title="Propriedade da configuração de rede">
        <AsyncView state={own}>
          {(o) => (
            <>
              {o.conflict ? <Badge tone="crit">{o.conflict}</Badge> : <Badge tone="ok">sem conflito</Badge>}
              <KeyValue
                rows={[
                  ['Gerenciador de rede', o.network_manager ?? '—'],
                  ['Donos do roteamento', o.routing_owners.length ? o.routing_owners.join(', ') : '—'],
                  ['Classificação', o.classification ?? '—'],
                ]}
              />
              <p className="muted small">
                A configuração de rede do host permanece com o gerenciador atual. O modelo de rede do produto é apenas
                CANDIDATO.
              </p>
            </>
          )}
        </AsyncView>
      </Card>
      <Card title="Topologia operacional">
        <AsyncView state={topo} isEmpty={(t) => t.nodes.length === 0} emptyText="Topologia sem nós observados.">
          {(t) => (
            <>
              {t.edges.some((e) => !e.data) && (
                <Notice tone="warn">Alguns enlaces não têm telemetria (GAP) — exibidos tracejados, nunca como zero.</Notice>
              )}
              <TopologyGraph topology={t} />
            </>
          )}
        </AsyncView>
      </Card>
    </div>
  );
}
