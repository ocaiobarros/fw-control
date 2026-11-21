import { useMemo, useState } from 'react';
import { useNetOwnership, useTopology } from '../../api/observed';
import { PageHeader } from '../../components/PageHeader';
import { TopologyCanvas, type TopoInputEdge, type TopoInputNode } from '../../components/TopologyCanvas';
import { Card, Drawer, QueryView, StatusBadge } from '../../design-system';

export default function NetworkOverviewPage() {
  const topo = useTopology();
  const own = useNetOwnership();
  const [sel, setSel] = useState<string | null>(null);
  const graph = useMemo(() => {
    const t = topo.data;
    if (!t) return null;
    const nodes: TopoInputNode[] = t.nodes.map((n) => {
      const role = String(n.data.role ?? n.type);
      const kind = n.type === 'interface' ? (role === 'WAN' ? 'wan' : role === 'VPN' ? 'vpn' : role === 'VLAN' ? 'vlan' : 'lan') : n.type;
      return { id: n.id, kind, label: n.label, health: String(n.data.health ?? n.data.state ?? 'UNKNOWN'), sub: Array.isArray(n.data.ipv4) ? (n.data.ipv4 as string[]).join(', ') : role };
    });
    const edges: TopoInputEdge[] = t.edges.map((e) => ({ id: e.id, source: e.source, target: e.target, bps: e.data.bps, pps: e.data.pps, drops: e.data.drops, health: e.data.health }));
    return { nodes, edges };
  }, [topo.data]);
  const node = topo.data?.nodes.find((n) => n.id === sel);
  return (
    <div className="page">
      <PageHeader title="Rede — Visão Geral" source="OBSERVED" subtitle="Topologia real (somente leitura). Arrastar nós altera só o layout visual." />
      <QueryView q={topo} what="montar a topologia">{() => graph && <TopologyCanvas id="network" nodes={graph.nodes} edges={graph.edges} onSelect={setSel} />}</QueryView>
      <div className="grid cols-2" style={{ marginTop: 16 }}>
        <Card title="Quem gerencia a rede">
          <QueryView q={own} what="ler ownership de rede">
            {(o) => (
              <div className="col small">
                <StatusBadge status={o.conflict ? 'WARNING' : 'OK'} label={o.classification} />
                <span>{o.network_manager}</span>
                <ul>{o.routing_owners.map((r) => <li key={r}>{r}</li>)}</ul>
                {o.dormant.length > 0 && <span className="muted">Dormentes: {o.dormant.join('; ')}</span>}
                <span className="muted">Sem ownership claro: nenhuma escrita de rede é permitida (adapter por gerenciador).</span>
              </div>
            )}
          </QueryView>
        </Card>
      </div>
      <Drawer open={!!node} onClose={() => setSel(null)} title={node?.label ?? ''}>
        {node && (
          <dl className="col small">
            {Object.entries(node.data).map(([k, v]) => (
              <div key={k} className="row between">
                <dt className="muted">{k}</dt>
                <dd style={{ margin: 0 }} className="mono">{Array.isArray(v) ? v.join(', ') : String(v)}</dd>
              </div>
            ))}
          </dl>
        )}
      </Drawer>
    </div>
  );
}
