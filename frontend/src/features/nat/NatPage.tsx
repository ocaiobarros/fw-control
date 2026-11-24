/*
 * NAT — visão operacional (observado) + modelo candidato.
 *  - Publicações/redirecionamentos (DNAT, REDIRECT): entrada → destino interno, com a EVIDÊNCIA do destino
 *    (regra · conexões observadas · desconhecido). Regra opaca sem conexão observada = destino desconhecido (nunca inventado).
 *  - Saída (SNAT, MASQUERADE): redes de origem → interface → endereço traduzido; hairpin ligado ao DNAT que ele atende.
 *  - Conexões com NAT: amostra do conntrack (tupla original × resposta).
 */
import { ArrowRight, CornerDownRight, ExternalLink, Info, LogIn, LogOut, Repeat, Shuffle, Workflow } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useNatView } from '../../api/observed';
import type { NatInbound, NatOutbound, NatRule, NatTo, NatViewData } from '../../api/types';
import { useConfig } from '../../api/config';
import { CollectionPanel } from '../../candidate/CollectionPanel';
import { useCandidate } from '../../candidate/CandidateContext';
import { findingBadges } from '../../candidate/FindingsList';
import { nameOf } from '../../candidate/refs';
import { Badge, Card, ErrorState } from '../../design-system';
import { ago, num } from '../../lib/format';
import { EmptyNote, Kpis, PageShell, Panel, TabBar } from '../../ui/page';
import { cn, SemBadge, Shimmer, Tip } from '../../ui/primitives';
import { NatForm } from './NatForm';

type Tab = 'obs' | 'cand';
export const ruleLink = (id: string) => `/firewall/nat?view=list&rule=${encodeURIComponent(id)}`;
const fam = (f: string) => (f === 'ip' ? 'IPv4' : f === 'ip6' ? 'IPv6' : f);
const hitAgo = (s: number | null) => {
  if (!s) return null;
  const d = Math.max(0, Date.now() / 1000 - s);
  return d < 90 ? 'agora' : d < 3600 ? `há ${Math.round(d / 60)} min` : d < 86400 ? `há ${Math.round(d / 3600)} h` : `há ${Math.round(d / 86400)} d`;
};

const EVID: Record<NatTo['source'], { label: string; sem: 'allow' | 'info' | 'unknown' | 'inspect'; tip: string }> = {
  RULE: { label: 'na regra', sem: 'allow', tip: 'Destino escrito na própria regra do nftables.' },
  CONNTRACK: { label: 'visto nas conexões', sem: 'inspect', tip: 'A regra é opaca; o destino foi observado em conexões reais que casaram com ela (tupla de resposta do conntrack).' },
  INTERFACE: { label: 'IP da interface', sem: 'info', tip: 'MASQUERADE usa o endereço atual da interface de saída.' },
  DYNAMIC: { label: 'pela rota', sem: 'info', tip: 'MASQUERADE sem interface fixa: usa o endereço da interface escolhida pela rota.' },
  UNKNOWN: { label: 'desconhecido', sem: 'unknown', tip: 'Regra criada pelo iptables-nft com alvo "xt": o nftables não expõe o destino, e nenhuma conexão ativa casou com a regra. Não inventamos o destino.' },
};

function Counter({ r }: { r: { counter_present: boolean; packets: number | null; last_hit: number | null; usage: string } }) {
  if (!r.counter_present) return <Tip content="Regra sem contador no nftables: uso desconhecido (N/A, não zero)."><span className="font-mono text-[11px] text-fg-tertiary">sem contador</span></Tip>;
  const last = hitAgo(r.last_hit);
  return (
    <span className="inline-flex items-baseline gap-1.5 font-mono text-[11.5px]">
      <span className={cn((r.packets ?? 0) > 0 ? 'text-fg' : 'text-fg-tertiary')}>{num(r.packets)} pkt</span>
      {last && <span className="text-fg-tertiary">· último {last}</span>}
      {r.usage === 'UNUSED' && <SemBadge sem="alert">sem uso ≥ 24 h</SemBadge>}
    </span>
  );
}

function ToCell({ to }: { to: NatTo }) {
  const e = EVID[to.source];
  const txt = to.addr ? `${to.addr}${to.port ? `:${to.port}` : ''}` : to.port ? `porta ${to.port}` : to.source === 'DYNAMIC' ? 'IP da interface de saída' : 'não exposto';
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <span className={cn('truncate font-mono text-[12.5px]', to.source === 'UNKNOWN' ? 'italic text-fg-tertiary' : 'text-fg')}>{txt}</span>
      <Tip content={e.tip}><span><SemBadge sem={e.sem}>{e.label}</SemBadge></span></Tip>
    </span>
  );
}

/* publicações agrupadas: mesma chain + mesmo destino de entrada + mesma tradução → uma linha com várias portas */
export interface InGroup { key: string; head: NatInbound; rules: NatInbound[] }
export function groupInbound(rows: NatInbound[]): InGroup[] {
  const m = new Map<string, InGroup>();
  for (const r of rows) {
    const k = [r.family, r.table, r.chain, r.kind, r.entry.dst.join(','), r.entry.iif.join(','), r.entry.src.join(','), r.to.source === 'UNKNOWN' ? '?' : `${r.to.addr}`, r.opaque].join('|');
    const g = m.get(k);
    if (g) g.rules.push(r); else m.set(k, { key: k, head: r, rules: [r] });
  }
  return [...m.values()];
}

function InboundRow({ g, byId }: { g: InGroup; byId: Map<string, NatOutbound> }) {
  const h = g.head;
  const sameTo = g.rules.every((r) => r.to.source === h.to.source && r.to.addr === h.to.addr && r.to.port === h.to.port);
  const flows = g.rules.reduce<number | null>((a, r) => (r.observed_flows == null ? a : (a ?? 0) + r.observed_flows), null);
  const translated = g.rules.reduce<number | null>((a, r) => (r.translated_flows == null ? a : (a ?? 0) + r.translated_flows), null);
  const hp = h.hairpin_by[0] ? byId.get(h.hairpin_by[0]) : undefined;
  return (
    <li className="rounded-lg border border-border bg-surface-1 px-3 py-2.5" data-testid="nat-in">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <SemBadge sem={h.kind === 'REDIRECT' ? 'inspect' : 'info'}>{h.kind}</SemBadge>
        {h.opaque && <Tip content={`Regra do iptables-nft (${h.unsupported.join('; ')}). Semântica parcial: ver Raw na tela de regras.`}><span><SemBadge sem="unknown">OPAQUE</SemBadge></span></Tip>}
        <span className="font-mono text-[12.5px] text-fg">
          {h.proto ? <span className="text-fg-tertiary">{h.proto} </span> : null}
          {h.entry.dst.length ? h.entry.dst.join(', ') : 'qualquer destino'}
        </span>
        {h.entry.iif.length > 0 && <span className="font-mono text-[11.5px] text-fg-tertiary">entrando por {h.entry.iif.join(', ')}</span>}
        {h.entry.src.length > 0 && <span className="font-mono text-[11.5px] text-fg-tertiary">de {h.entry.src.join(', ')}</span>}
        <ArrowRight className="size-3.5 text-fg-tertiary" aria-hidden />
        {sameTo ? <ToCell to={h.to} /> : <span className="text-[12px] text-fg-secondary">destino por porta</span>}
        <span className="flex-1" />
        <span className="font-mono text-[11px] text-fg-tertiary">{fam(h.family)} · {h.table}/{h.chain}</span>
      </div>
      <ul className="m-0 mt-2 flex list-none flex-wrap gap-1.5 p-0">
        {g.rules.map((r) => (
          <li key={r.id}>
            <Link to={ruleLink(r.id)} className="group inline-flex items-center gap-2 rounded-md border border-border bg-surface-2 px-2 py-1 text-[12px] hover:border-border-strong hover:bg-[var(--hover)]" title="abrir a regra na tela de regras">
              <span className="font-mono text-fg">{r.entry.dport.length ? `:${r.entry.dport.join(',')}` : 'todas as portas'}</span>
              {!sameTo && <><ArrowRight className="size-3 text-fg-tertiary" /><ToCell to={r.to} /></>}
              <Counter r={r} />
              <ExternalLink className="size-3 text-fg-tertiary opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
            </Link>
          </li>
        ))}
      </ul>
      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-fg-tertiary">
        <span>Dono: <span className="text-fg-secondary">{h.manager}</span></span>
        <span>Conexões ativas que casam: <span className="font-mono text-fg-secondary">{flows == null ? 'N/A' : num(flows)}</span>
          {flows != null && flows > 0 && <> (<span className="font-mono">{num(translated)}</span> traduzidas{(translated ?? 0) < flows ? '; as demais podem ser anteriores à regra — o NAT é decidido no 1º pacote' : ''})</>}
        </span>
        {h.to.source !== 'CONNTRACK' && g.rules.some((r) => r.observed_targets.length > 0) && (
          <span>Destinos vistos: <span className="font-mono text-fg-secondary">{[...new Set(g.rules.flatMap((r) => r.observed_targets.map((t) => `${t.to} (${t.flows})`)))].slice(0, 4).join(', ')}</span></span>
        )}
        {hp && (
          <span className="inline-flex items-center gap-1"><Repeat className="size-3" /> hairpin em <Link className="text-info" to={ruleLink(hp.id)}>{hp.table}/{hp.chain}</Link>: clientes internos também alcançam este serviço</span>
        )}
      </div>
    </li>
  );
}

function OutboundRow({ r, inById }: { r: NatOutbound; inById: Map<string, NatInbound> }) {
  return (
    <li className="rounded-lg border border-border bg-surface-1 px-3 py-2.5" data-testid="nat-out">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <SemBadge sem="info">{r.kind}</SemBadge>
        {r.opaque && <Tip content={r.unsupported.join('; ') || 'regra opaca'}><span><SemBadge sem="unknown">OPAQUE</SemBadge></span></Tip>}
        {r.hairpin && <Tip content="Reescreve a origem do tráfego já redirecionado (DNAT) para que a resposta volte pelo firewall — permite que clientes da própria rede acessem o serviço publicado."><span><SemBadge sem="inspect">hairpin</SemBadge></span></Tip>}
        <span className="font-mono text-[12.5px] text-fg">{r.src.length ? r.src.join(', ') : r.hairpin ? 'tráfego redirecionado' : 'qualquer origem'}</span>
        {r.dst.length > 0 && <span className="font-mono text-[11.5px] text-fg-tertiary">para {r.dst.join(', ')}{r.dport.length ? `:${r.dport.join(',')}` : ''}</span>}
        {r.other.filter((o) => !/dnat/i.test(o)).map((o) => <span key={o} className="font-mono text-[11px] text-fg-tertiary">{o}</span>)}
        <ArrowRight className="size-3.5 text-fg-tertiary" aria-hidden />
        <span className="font-mono text-[12px] text-fg-secondary">{r.oif.length ? `sai por ${r.oif.join(', ')}` : 'interface pela rota'}</span>
        <ArrowRight className="size-3.5 text-fg-tertiary" aria-hidden />
        <ToCell to={r.to} />
        <span className="flex-1" />
        <Link to={ruleLink(r.id)} className="font-mono text-[11px] text-fg-tertiary hover:text-info">{fam(r.family)} · {r.table}/{r.chain} #{r.order}</Link>
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11.5px] text-fg-tertiary">
        <span>Uso: <Counter r={r} /></span>
        <span>Conexões ativas traduzidas: <span className="font-mono text-fg-secondary">{r.observed_flows == null ? 'N/A' : num(r.observed_flows)}</span>
          {r.observed_translated.length > 0 && <> como <span className="font-mono text-fg-secondary">{r.observed_translated.join(', ')}</span></>}</span>
        <span>Dono: <span className="text-fg-secondary">{r.manager}</span></span>
        {r.hairpin_for.length > 0 && (
          <span className="inline-flex items-center gap-1"><CornerDownRight className="size-3" /> atende {r.hairpin_for.map((id) => { const i = inById.get(id); return i ? `${i.entry.dst.join(',')}:${i.entry.dport.join(',')} → ${i.to.addr}${i.to.port ? `:${i.to.port}` : ''}` : id; }).join(', ')}</span>
        )}
      </div>
    </li>
  );
}

function SessionsBar({ s }: { s: NatViewData['sessions'] }) {
  if (!s) return <EmptyNote title="Conexões não coletadas" why="O coletor ainda não produziu a amostra do conntrack (ausente ≠ zero)." />;
  const parts = [
    { k: 'SNAT / MASQUERADE', v: s.snat, c: 'var(--info)' },
    { k: 'DNAT / REDIRECT', v: s.dnat, c: 'var(--inspect)' },
    { k: 'sem NAT', v: s.none, c: 'var(--fg-tertiary)' },
  ];
  const tot = Math.max(1, s.snat + s.dnat + s.none);
  return (
    <div className="space-y-2">
      <div className="flex h-2.5 overflow-hidden rounded-full bg-surface-3">
        {parts.map((p, i) => <motion.div key={p.k} style={{ background: p.c }} initial={{ width: 0 }} animate={{ width: `${(100 * p.v) / tot}%` }} transition={{ delay: i * 0.05, type: 'spring', stiffness: 80, damping: 18 }} />)}
      </div>
      <ul className="m-0 flex list-none flex-wrap gap-x-5 gap-y-1 p-0 text-[12px]">
        {parts.map((p) => <li key={p.k} className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: p.c }} />{p.k} <span className="font-mono text-fg">{num(p.v)}</span></li>)}
      </ul>
      <p className="m-0 text-[11.5px] text-fg-tertiary">Amostra de {num(s.sampled)} conexões do conntrack.</p>
      <Link to="/sessoes?nat=1" className="text-[11.5px] text-info">ver conexões com NAT →</Link>
    </div>
  );
}

export function ObservedNat() {
  const q = useNatView();
  const d = q.data;
  const [showStruct, setShowStruct] = useState(false);
  const outById = useMemo(() => new Map((d?.outbound ?? []).map((o) => [o.id, o])), [d]);
  const inById = useMemo(() => new Map((d?.inbound ?? []).map((o) => [o.id, o])), [d]);
  const groups = useMemo(() => groupInbound(d?.inbound ?? []), [d]);
  if (q.isLoading) return <div className="space-y-3"><Shimmer className="h-16" /><Shimmer className="h-40" /><Shimmer className="h-32" /></div>;
  if (q.error) return <ErrorState error={q.error} what="ler NAT" onRetry={() => void q.refetch()} />;
  if (!d) return null;
  const s = d.summary;
  const natNow = d.sessions ? d.sessions.snat + d.sessions.dnat : null;
  return (
    <div className="space-y-3">
      <Kpis items={[
        { label: 'Publicações / redirecionamentos', value: num(s.inbound), hint: `${s.dnat} DNAT · ${s.redirect} REDIRECT` },
        { label: 'Saída (SNAT/MASQUERADE)', value: num(s.outbound), hint: `${s.masquerade} MASQUERADE · ${s.snat} SNAT` },
        { label: 'Hairpin', value: num(s.hairpin), hint: 'acesso interno a serviço publicado' },
        { label: 'Destino desconhecido', value: num(s.unknown_target), sem: s.unknown_target ? 'unknown' : undefined, hint: 'regras opacas sem conexão observada' },
        { label: 'Conexões com NAT agora', value: natNow == null ? 'N/A' : num(natNow), hint: d.sessions ? `de ${num(d.sessions.sampled)} na amostra` : 'conntrack não coletado' },
      ]} />

      {s.unknown_target > 0 && (
        <div className="flex items-start gap-2 rounded-md px-3 py-2 text-[12px]" style={{ background: 'var(--unknown-bg)' }}>
          <Info className="mt-0.5 size-4 shrink-0 text-unknown" />
          <span className="text-fg"><b>{s.unknown_target} redirecionamento(s) com destino não exposto.</b> Foram criados com <span className="font-mono">iptables</span> (modo nft): o alvo fica num bloco “xt” que o <span className="font-mono">nft</span> não decodifica. O destino aparece aqui assim que uma conexão real passar pela regra; os contadores mostram se ela está em uso.</span>
        </div>
      )}

      <Panel title="Publicações e redirecionamentos (entrada)" icon={LogIn} right={<span className="text-[11.5px] text-fg-tertiary">DNAT · REDIRECT</span>}>
        {groups.length === 0 ? <EmptyNote title="Nenhuma publicação" why="Não há regras DNAT ou REDIRECT no ruleset observado: nenhum serviço interno é exposto por NAT." /> : (
          <ul className="m-0 list-none space-y-2 p-0">{groups.map((g) => <InboundRow key={g.key} g={g} byId={outById} />)}</ul>
        )}
      </Panel>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Panel title="Saída (tradução de origem)" icon={LogOut} right={<span className="text-[11.5px] text-fg-tertiary">SNAT · MASQUERADE</span>}>
          {d.outbound.length === 0 ? <EmptyNote title="Sem tradução de origem" why="Nenhuma regra SNAT/MASQUERADE: as redes internas sairiam com o próprio endereço." /> : (
            <ul className="m-0 list-none space-y-2 p-0">{d.outbound.map((r) => <OutboundRow key={r.id} r={r} inById={inById} />)}</ul>
          )}
        </Panel>
        <div className="space-y-3">
          <Panel title="Conexões com NAT" icon={Shuffle}><SessionsBar s={d.sessions} /></Panel>
          <Panel title="Encaminhamentos" icon={Workflow} right={d.structural.length > 0 ? <button type="button" className="text-[11.5px] text-info" onClick={() => setShowStruct((v) => !v)}>{showStruct ? 'ocultar' : 'mostrar'}</button> : undefined}>
            <p className="m-0 text-[12px] text-fg-secondary">{d.structural.length} regra(s) só desviam para outra chain de NAT (JUMP/GOTO), sem traduzir nada.</p>
            {showStruct && (
              <ul className="m-0 mt-2 list-none space-y-1 p-0 font-mono text-[11.5px]">
                {d.structural.map((r) => (
                  <li key={r.id}><Link to={ruleLink(r.id)} className="hover:text-info">{fam(r.family)} {r.table}/{r.chain} #{r.order} → {r.action} {r.target}</Link> <span className="text-fg-tertiary">· {r.packets == null ? 'sem contador' : `${num(r.packets)} pkt`}</span></li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
      <p className="m-0 text-[11.5px] text-fg-tertiary">{d.note} Regras coletadas {ago(d.collected_at)}; conexões {ago(d.conntrack_at)}.</p>
    </div>
  );
}

function CandidateNat() {
  const { doc, configId } = useCandidate();
  const cfg = useConfig(configId);
  return (
    <Card>
      <CollectionPanel<NatRule>
        collection="nat"
        noun="regra NAT"
        sortable
        renderSortable={(r, i, handle) => (
          <div className="sortable-row card" style={{ padding: 10, opacity: r.enabled ? 1 : 0.6 }}>
            {handle}
            <span className="muted mono">#{i + 1}</span>
            <strong>{r.name}</strong>
            <Badge tone="info">{r.kind}</Badge>
            <span className="small">
              {r.in_zones.join(', ') || r.out_zones.join(', ')} {r.dst_addrs.length ? `→ ${r.dst_addrs.map((x) => nameOf(doc, x)).join(', ')}` : ''}
              {r.translate_addr ? ` ⇒ ${r.translate_addr}${r.translate_port ? `:${r.translate_port}` : ''}` : ''}
              {r.hairpin_zones.length ? ` · hairpin ${r.hairpin_zones.join(', ')}` : ''}
            </span>
            {findingBadges(cfg.data?.validation, r.id)}
          </div>
        )}
        columns={[]}
        form={(init, done) => (doc ? <NatForm initial={init} doc={doc} done={done} /> : null)}
      />
    </Card>
  );
}

export default function NatPage() {
  const [tab, setTab] = useState<Tab>('obs');
  return (
    <PageShell icon={Shuffle} title="NAT" subtitle="O que é publicado para dentro (DNAT/redirect), como as redes saem para fora (SNAT/masquerade) e o que está passando agora.">
      <TabBar id="nat" value={tab} onChange={setTab} tabs={[{ id: 'obs', label: 'Observado' }, { id: 'cand', label: 'Candidato', candidate: true }]} />
      {tab === 'obs' ? <ObservedNat /> : <CandidateNat />}
    </PageShell>
  );
}
