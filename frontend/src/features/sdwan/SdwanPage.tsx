import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { LinkGroup, ProbeSet, SdwanPolicy } from '../../api/types';
import { CollectionPanel } from '../../candidate/CollectionPanel';
import { useCandidate } from '../../candidate/CandidateContext';
import { nameOf } from '../../candidate/refs';
import { PageHeader } from '../../components/PageHeader';
import { TopologyCanvas, type TopoInputEdge, type TopoInputNode } from '../../components/TopologyCanvas';
import { Badge, Card, Tabs } from '../../design-system';
import { t } from '../../i18n';
import { GateBadge } from '../../components/ObserveBanner';
import { LinkGroupForm, ProbeSetForm } from './GroupProbeForms';
import { SdwanPolicyForm } from './SdwanPolicyForm';
import { SteeringExplainer } from './SteeringExplainer';
import { PREF_LABEL } from './profiles';

export default function SdwanPage() {
  const [sp] = useSearchParams();
  const [tab, setTab] = useState(sp.get('aba') === 'explicar' ? 'why' : 'overview');
  const { doc } = useCandidate();
  return (
    <div className="page">
      <PageHeader title="SD-WAN" source="CANDIDATE" subtitle="Intenção → candidato. O backend gera tabelas, marks, NAT e probes; nada é aplicado ao host." />
      <div className="row" style={{ marginBottom: 12 }}>
        <GateBadge gate="SDWAN_FAILOVER" label="Failover" />
        <GateBadge gate="SDWAN_LOAD_BALANCE" label="Balanceamento" />
        <GateBadge gate="POLICY_ROUTING" label="Policy routing" />
      </div>
      <Tabs
        tabs={[{ id: 'overview', label: 'Visão' }, { id: 'policies', label: 'Políticas' }, { id: 'groups', label: 'Grupos de links' }, { id: 'probes', label: 'Health checks' }, { id: 'why', label: 'Por que usou este link?' }]}
        active={tab}
        onChange={setTab}
      >
        {tab === 'overview' && <Overview />}
        {tab === 'policies' && (
          <Card>
            <CollectionPanel<SdwanPolicy>
              collection="sdwan_policies"
              noun="política SD-WAN"
              sortable
              renderSortable={(p, i, handle) => (
                <div className="sortable-row card" style={{ padding: 10 }}>
                  {handle}
                  <span className="muted">#{i + 1}</span>
                  <strong>{p.name}</strong>
                  <Badge tone="info">{p.profile ?? '—'}</Badge>
                  <Badge tone="neutral">{PREF_LABEL[p.preference]}</Badge>
                  {p.fallback.length > 0 && <span className="small muted">fallback: {p.fallback.map((f) => nameOf(doc, f)).join(' → ')}</span>}
                  {!p.enabled && <Badge tone="unknown">desabilitada</Badge>}
                </div>
              )}
              columns={[]}
              form={(init, done) => (doc ? <SdwanPolicyForm initial={init} doc={doc} done={done} /> : null)}
            />
          </Card>
        )}
        {tab === 'groups' && (
          <Card>
            <CollectionPanel<LinkGroup>
              collection="link_groups"
              noun="grupo de links"
              columns={[
                { key: 'n', header: 'Nome', render: (g) => g.name },
                { key: 'k', header: 'Tipo', render: (g) => g.kind },
                { key: 'm', header: 'Modo', render: (g) => g.mode },
                { key: 'l', header: 'Links', render: (g) => g.members.map((m) => nameOf(doc, m)).join(' → ') },
              ]}
              form={(init, done) => (doc ? <LinkGroupForm initial={init} doc={doc} done={done} /> : null)}
            />
          </Card>
        )}
        {tab === 'probes' && (
          <Card>
            <CollectionPanel<ProbeSet>
              collection="probe_sets"
              noun="conjunto de probes"
              columns={[
                { key: 'n', header: 'Nome', render: (p) => p.name },
                { key: 'c', header: 'Probes', render: (p) => p.probes.map((x) => `${x.kind} ${x.target}`).join(', ') },
                { key: 'q', header: 'Quorum', render: (p) => `UP ≥ ${p.quorum_up} · DEGRADED ≥ ${p.quorum_degraded}` },
                { key: 'i', header: 'Intervalo', render: (p) => `${p.interval_s}s ±${p.jitter_pct}%` },
              ]}
              form={(init, done) => <ProbeSetForm initial={init} done={done} />}
            />
          </Card>
        )}
        {tab === 'why' && <SteeringExplainer />}
      </Tabs>
    </div>
  );
}

function Overview() {
  const { doc } = useCandidate();
  const graph = useMemo(() => {
    const nodes: TopoInputNode[] = [{ id: 'inet', kind: 'internet', label: 'Internet', health: 'UNKNOWN', column: 0 }];
    const edges: TopoInputEdge[] = [];
    for (const l of doc?.wan_links ?? []) {
      nodes.push({ id: `l:${l.id}`, kind: 'wan', label: l.name, health: l.enabled ? 'UNKNOWN' : 'DOWN', sub: `${l.down_mbps}/${l.up_mbps} Mbps`, column: 1 });
      edges.push({ id: `e:inet:${l.id}`, source: 'inet', target: `l:${l.id}`, bps: null, pps: null, drops: null, health: 'UNKNOWN' });
      edges.push({ id: `e:${l.id}:eng`, source: `l:${l.id}`, target: 'eng', bps: null, pps: null, drops: null, health: 'UNKNOWN' });
    }
    nodes.push({ id: 'eng', kind: 'sdwan', label: 'SD-WAN Engine', health: 'UNKNOWN', sub: 'sem medição', column: 2 });
    nodes.push({ id: 'fw', kind: 'firewall', label: 'Firewall', health: 'UNKNOWN', column: 3 });
    edges.push({ id: 'e:eng:fw', source: 'eng', target: 'fw', bps: null, pps: null, drops: null, health: 'UNKNOWN' });
    for (const v of doc?.vlans ?? []) {
      nodes.push({ id: `v:${v.id}`, kind: 'vlan', label: `VLAN ${v.vlan_id} ${v.name}`, health: 'UNKNOWN', sub: v.ipv4 ?? undefined, column: 4 });
      edges.push({ id: `e:fw:${v.id}`, source: 'fw', target: `v:${v.id}`, bps: null, pps: null, drops: null, health: 'UNKNOWN' });
    }
    for (const n of doc?.lan_networks ?? []) {
      nodes.push({ id: `n:${n.id}`, kind: 'lan', label: n.name, health: 'UNKNOWN', sub: n.ipv4_cidr ?? undefined, column: 4 });
      edges.push({ id: `e:fw:${n.id}`, source: 'fw', target: `n:${n.id}`, bps: null, pps: null, drops: null, health: 'UNKNOWN' });
    }
    return { nodes, edges };
  }, [doc]);
  return (
    <div className="col">
      <div className="callout candidate small">Topologia do CANDIDATO (sem tráfego real: arestas tracejadas = sem dados). {t.ecmpNote}</div>
      <TopologyCanvas id="sdwan" nodes={graph.nodes} edges={graph.edges} height={460} />
      <p className="small muted">{t.failoverNote}</p>
    </div>
  );
}
