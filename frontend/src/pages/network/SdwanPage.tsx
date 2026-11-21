import { useMemo, useState, type FormEvent } from 'react';
import { api, errorMessage } from '../../api/client';
import type { LanNetwork, SdwanExplainRequest, SdwanExplainResponse, Topology, Vlan, WanLink } from '../../api/types';
import { CandidateWorkspace, type WorkspaceCtx } from '../../candidate/CandidateWorkspace';
import { CollectionEditor } from '../../candidate/CollectionEditor';
import { TopologyGraph } from '../../components/TopologyGraph';
import { Badge, Card, KeyValue, Notice, PageHeader, Tabs } from '../../components/ui';
import { FlowsNotice, NotMeasured, SDWAN_CRITERIA, SDWAN_PROFILES, metric, rankingByLink, toOptions, useCollection, useRanking } from './common';

function Overview({ ctx }: { ctx: WorkspaceCtx }) {
  const links = useCollection<WanLink>(ctx.configId, 'wan_links', ctx.refreshKey).items;
  const lans = useCollection<LanNetwork>(ctx.configId, 'lan_networks', ctx.refreshKey).items;
  const vlans = useCollection<Vlan>(ctx.configId, 'vlans', ctx.refreshKey).items;
  const ranking = useRanking(ctx.configId).data;
  const topo = useMemo<Topology>(() => {
    const byLink = rankingByLink(ranking);
    const nodes: Topology['nodes'] = [
      { id: 'internet', type: 'internet', label: 'Internet', data: null },
      { id: 'engine', type: 'sdwan', label: 'SD-WAN Engine', data: null },
      { id: 'fw', type: 'firewall', label: 'Firewall', data: null },
    ];
    const edges: Topology['edges'] = [{ id: 'e-engine-fw', source: 'engine', target: 'fw', data: null }];
    for (const l of links) {
      const q = byLink.get(l.id);
      nodes.push({
        id: `wan-${l.id}`,
        type: 'wan',
        label: `${l.name}${l.provider ? ` · ${l.provider}` : ''}`,
        data: { interface: l.interface, role: l.role ?? null, health: ranking?.measured ? q?.state ?? null : null },
      });
      edges.push({ id: `e-inet-${l.id}`, source: 'internet', target: `wan-${l.id}`, data: null });
      edges.push({ id: `e-${l.id}-engine`, source: `wan-${l.id}`, target: 'engine', data: null });
    }
    for (const n of lans) {
      nodes.push({ id: `lan-${n.id}`, type: 'lan', label: `${n.name} (${n.cidr})`, data: { interface: n.interface, zone: n.zone ?? null } });
      edges.push({ id: `e-fw-lan-${n.id}`, source: 'fw', target: `lan-${n.id}`, data: null });
    }
    for (const v of vlans) {
      nodes.push({ id: `vlan-${v.id}`, type: 'vlan', label: `VLAN ${v.vlan_id} · ${v.name}`, data: { parent: v.parent, cidr: v.cidr ?? null } });
      edges.push({ id: `e-fw-vlan-${v.id}`, source: 'fw', target: `vlan-${v.id}`, data: null });
    }
    return { nodes, edges };
  }, [links, lans, vlans, ranking]);
  return (
    <Card title="Visão SD-WAN (candidato)">
      <NotMeasured ranking={ranking} />
      <p className="muted small">Internet → links → SD-WAN Engine → Firewall → LANs/VLANs, montado a partir da configuração candidata.</p>
      <TopologyGraph topology={topo} height={460} candidate />
    </Card>
  );
}

function Policies({ ctx }: { ctx: WorkspaceCtx }) {
  const links = toOptions(useCollection<WanLink>(ctx.configId, 'wan_links', ctx.refreshKey).items);
  return (
    <CollectionEditor
      configId={ctx.configId}
      collection="sdwan_policies"
      title="Políticas SD-WAN"
      reorderable
      numbered
      enabledToggle
      findings={ctx.findings}
      onChanged={ctx.changed}
      refreshKey={ctx.refreshKey}
      newItem={{ enabled: true, src_addrs: [], profile: 'DEFAULT', preferred_links: [], criterion: 'BEST_QUALITY', fallback: [], description: '' }}
      fields={[
        { key: 'name', label: 'Nome', type: 'text', required: true },
        { key: 'src_addrs', label: 'Origem', type: 'multiselect', options: ctx.refs.addrs },
        { key: 'profile', label: 'Aplicação / perfil', type: 'select', required: true, options: SDWAN_PROFILES },
        { key: 'preferred_links', label: 'Preferência', type: 'multiselect', options: links },
        { key: 'criterion', label: 'Critério', type: 'select', required: true, options: SDWAN_CRITERIA },
        { key: 'fallback', label: 'Ordem de fallback', type: 'multiselect', options: links, help: 'A ordem segue a lista de links; ajuste na edição do link se necessário.' },
        { key: 'description', label: 'Descrição', type: 'textarea', table: false },
      ]}
    />
  );
}

function Explain({ configId }: { configId: string }) {
  const [f, setF] = useState({ src: '', dst: '', proto: 'TCP', dport: '', profile: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<SdwanExplainResponse | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setRes(null);
    const body: SdwanExplainRequest = { src: f.src.trim(), dst: f.dst.trim(), proto: f.proto };
    if ((f.proto === 'TCP' || f.proto === 'UDP') && f.dport) body.dport = Number(f.dport);
    if (f.profile) body.profile = f.profile;
    try {
      setRes(await api.post<SdwanExplainResponse>(`/configs/${encodeURIComponent(configId)}/sdwan/explain`, body));
    } catch (e2) {
      setErr(errorMessage(e2));
    } finally {
      setBusy(false);
    }
  };
  const anyMeasured = res?.candidates.some((c) => c.latency_ms !== null && c.latency_ms !== undefined) ?? false;
  return (
    <Card title="Por que usou este link?">
      <p className="muted">
        Decisão determinística sobre a configuração candidata: políticas, critérios e elegibilidade de cada link, com o
        motivo explícito. Nenhum pacote é enviado.
      </p>
      <form className="form form-grid" onSubmit={submit}>
        <label className="field">
          <span>Origem</span>
          <input required className="mono" value={f.src} onChange={(e) => setF({ ...f, src: e.target.value })} />
        </label>
        <label className="field">
          <span>Destino</span>
          <input required className="mono" value={f.dst} onChange={(e) => setF({ ...f, dst: e.target.value })} />
        </label>
        <label className="field">
          <span>Protocolo</span>
          <select value={f.proto} onChange={(e) => setF({ ...f, proto: e.target.value })}>
            {['TCP', 'UDP', 'ICMP'].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
        </label>
        {(f.proto === 'TCP' || f.proto === 'UDP') && (
          <label className="field">
            <span>Porta de destino</span>
            <input type="number" min={0} max={65535} value={f.dport} onChange={(e) => setF({ ...f, dport: e.target.value })} />
          </label>
        )}
        <label className="field">
          <span>Perfil (opcional)</span>
          <select value={f.profile} onChange={(e) => setF({ ...f, profile: e.target.value })}>
            <option value="">— conforme política —</option>
            {SDWAN_PROFILES.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <div className="form-actions field-wide">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Calculando…' : 'Explicar escolha'}
          </button>
        </div>
      </form>
      {err && (
        <div className="state state-error" role="alert">
          {err}
        </div>
      )}
      {res && (
        <>
          <KeyValue
            rows={[
              ['Link selecionado', res.selected_link ? <Badge key="s" tone="ok">{res.selected_link}</Badge> : <Badge key="s" tone="crit">nenhum</Badge>],
              ['Motivo', res.reason ?? '—'],
              ['Política', res.policy ?? 'nenhuma (rota padrão)'],
              ['Tabela de roteamento', res.routing_table ?? '—'],
              ['Next-hop', res.nexthop ?? '—'],
              ['NAT', res.nat ?? '—'],
            ]}
          />
          {!anyMeasured && <Notice tone="warn">Métricas dos candidatos: sem medição (probes desabilitados). A escolha usou apenas critérios configurados.</Notice>}
          <div className="table-wrap">
            <table className="table table-compact">
              <thead>
                <tr>
                  <th scope="col">Link</th>
                  <th scope="col">Elegível</th>
                  <th scope="col">Score</th>
                  <th scope="col">Latência</th>
                  <th scope="col">Jitter</th>
                  <th scope="col">Perda</th>
                  <th scope="col">Por quê</th>
                </tr>
              </thead>
              <tbody>
                {res.candidates.map((c) => (
                  <tr key={c.name} className={c.name === res.selected_link ? 'row-selected' : ''}>
                    <td>{c.name}</td>
                    <td>{c.eligible ? <Badge tone="ok">sim</Badge> : <Badge tone="crit">não</Badge>}</td>
                    <td className="num">{metric(anyMeasured, c.score, '', 0)}</td>
                    <td className="num">{metric(anyMeasured, c.latency_ms, 'ms')}</td>
                    <td className="num">{metric(anyMeasured, c.jitter_ms, 'ms')}</td>
                    <td className="num">{metric(anyMeasured, c.loss_pct, '%', 2)}</td>
                    <td className="small">{c.why ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}

export function SdwanPage() {
  const [tab, setTab] = useState('policies');
  return (
    <div className="page">
      <PageHeader title="SD-WAN" source="CANDIDATE" />
      <FlowsNotice />
      <Tabs
        label="SD-WAN"
        tabs={[
          { id: 'policies', label: 'Políticas' },
          { id: 'overview', label: 'Visão geral' },
          { id: 'explain', label: 'Por que usou este link?' },
        ]}
        active={tab}
        onChange={setTab}
      />
      <CandidateWorkspace network hideActions={tab !== 'policies'}>
        {(ctx) => (
          <>
            {tab === 'policies' && <Policies ctx={ctx} />}
            {tab === 'overview' && <Overview ctx={ctx} />}
            {tab === 'explain' && <Explain configId={ctx.configId} />}
          </>
        )}
      </CandidateWorkspace>
    </div>
  );
}
