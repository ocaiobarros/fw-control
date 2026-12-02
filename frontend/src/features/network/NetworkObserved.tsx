/*
 * Zonas / Links de Internet / Redes Internas — abrem no OBSERVADO (inferido do host, com evidência).
 * O candidato (modelo do produto) fica na segunda aba. Nada aqui altera o host.
 */
import { DualLinks } from './DualLinks';
import { AlertTriangle, Boxes, Globe2, Info, Network, ScrollText, type LucideIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { useInterfaces, useNetworkView, useTrafficAll } from '../../api/observed';
import type { NetWan, NetworkView } from '../../api/types';
import { ErrorState } from '../../design-system';
import { ago, bits, bytes } from '../../lib/format';
import { baseOption, cssVar, EChart, type EOption } from '../../ui/EChart';
import { cn, SemBadge, Shimmer, StatusDot, Tip, type Sem } from '../../ui/primitives';

const LegacyZones = lazy(() => import('./ZonesPage'));
const LegacyLinks = lazy(() => import('../sdwan/WanLinksPage'));
const LegacyLan = lazy(() => import('./LanNetworksPage'));
const ZONE_SEM: Record<string, Sem> = { WAN: 'info', LAN: 'allow', VPN: 'inspect', TAILSCALE: 'inspect', UNKNOWN: 'unknown' };
const zs = (n: string): Sem => ZONE_SEM[n] ?? (n.startsWith('VLAN') ? 'allow' : 'unknown');
const INFERRED_TIP = 'Inferida a partir de interface, endereçamento, routing e regras observadas. Zona é modelo do produto, não objeto do kernel.';

function Shell({ icon: Icon, title, subtitle, legacy, children }: { icon: LucideIcon; title: string; subtitle: string; legacy: ReactNode; children: (v: NetworkView) => ReactNode }) {
  const q = useNetworkView();
  const [tab, setTab] = useState<'obs' | 'cand'>('obs');
  return (
    <div className="mx-auto flex max-w-[1800px] flex-col gap-3 px-4 pb-24 pt-4">
      <header className="flex flex-wrap items-center gap-3">
        <span className="grid size-9 place-items-center rounded-lg bg-surface-2 text-fg-strong shadow-[inset_0_0_0_1px_var(--border-subtle)]"><Icon className="size-[18px]" /></span>
        <div><h1 className="m-0 text-[18px] font-semibold tracking-tight text-fg-strong">{title}</h1><p className="m-0 text-[12.5px] text-fg-secondary">{subtitle}</p></div>
        <span className="flex-1" />
        {q.data?.collected_at && <span className="font-mono text-[11px] text-fg-tertiary">snapshot {ago(q.data.collected_at)}</span>}
      </header>
      <nav className="flex gap-0.5 border-b border-subtle" role="tablist">
        {([['obs', 'Observado'], ['cand', 'Candidato']] as const).map(([id, l]) => (
          <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setTab(id)} className={cn('relative h-10 px-3 text-[12.5px] font-medium', tab === id ? 'text-fg-strong' : 'text-fg-secondary hover:text-fg', id === 'cand' && 'text-candidate')}>
            {l}{tab === id && <motion.span layoutId={`net-${title}`} className="absolute inset-x-2 -bottom-px h-0.5 rounded bg-accent" />}
          </button>
        ))}
      </nav>
      {tab === 'obs' && q.isLoading && <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]">{[0, 1, 2, 3].map((i) => <Shimmer key={i} className="h-28" />)}</div>}
      {tab === 'obs' && q.error && <ErrorState error={q.error} what="inferir a rede observada" onRetry={() => void q.refetch()} />}
      {tab === 'obs' && q.data && children(q.data)}
      {tab === 'cand' && <Suspense fallback={<Shimmer className="h-40" />}>{legacy}</Suspense>}
    </div>
  );
}

const card = 'rounded-[10px] bg-surface-1 p-3 shadow-[inset_0_0_0_1px_var(--border-subtle)]';
const rise = { hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } };

export function ZonesObservedPage() {
  return (
    <Shell icon={Boxes} title="Zonas" subtitle="Zonas inferidas do host real (interfaces, endereços, rotas e regras)." legacy={<LegacyZones />}>
      {(v) => (
        <motion.div initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.05 } } }} className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(280px,1fr))]">
          {v.zones.map((z) => (
            <motion.section key={z.name} variants={rise} className={card} style={{ boxShadow: `inset 3px 0 0 var(--${zs(z.name)}), inset 0 0 0 1px var(--border-subtle)` }}>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[14px] font-semibold text-fg-strong">{z.name}</span>
                <Tip content={INFERRED_TIP}><span><SemBadge sem="unknown">inferred</SemBadge></span></Tip>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">{z.interfaces.map((i) => <span key={i} className="rounded bg-surface-3 px-1.5 py-0.5 font-mono text-[11px] text-fg">{i}</span>)}</div>
              <div className="mt-2 font-mono text-[12px] text-fg-secondary">{z.prefixes.join('  ') || 'sem prefixo'}</div>
              <ul className="mt-2 space-y-0.5">{z.evidence.map((e) => <li key={e} className="text-[11px] text-fg-tertiary">• {e}</li>)}</ul>
            </motion.section>
          ))}
        </motion.div>
      )}
    </Shell>
  );
}

const NEIGH: Record<string, { sem: Sem; text: string }> = {
  REACHABLE: { sem: 'allow', text: 'sim (ARP ativo)' }, STALE: { sem: 'allow', text: 'sim (visto há pouco)' },
  DELAY: { sem: 'alert', text: 'verificando…' }, PROBE: { sem: 'alert', text: 'verificando…' },
  FAILED: { sem: 'drop', text: 'NÃO responde' }, INCOMPLETE: { sem: 'drop', text: 'sem resposta' },
  PERMANENT: { sem: 'unknown', text: 'entrada estática' }, ABSENT: { sem: 'unknown', text: 'sem registro agora' },
};

function WanTraffic({ name, live }: { name: string; live?: { rx: number | null; tx: number | null; err: number | null; drop: number | null } }) {
  const h = useTrafficAll(24).data?.interfaces[name];
  const last = [...(h?.points ?? [])].reverse().find((p) => p.rx != null);
  const nowRx = live?.rx ?? last?.rx ?? null;
  const nowTx = live?.tx ?? last?.tx ?? null;
  const option = useMemo<EOption>(() => {
    const b = baseOption() as Record<string, unknown>;
    const rx = cssVar('--chart-rx'); const tx = cssVar('--chart-tx');
    return {
      ...b, legend: { show: false }, grid: { left: 52, right: 8, top: 8, bottom: 22 },
      tooltip: { ...(b.tooltip as object), valueFormatter: (v: number | null) => (v == null ? 'N/A' : bits(v)) },
      xAxis: { ...(b.xAxis as object), type: 'time' },
      yAxis: { ...(b.yAxis as object), type: 'value', splitNumber: 3, axisLabel: { ...((b.yAxis as { axisLabel: object }).axisLabel), formatter: (v: number) => bits(v) } },
      series: [
        { name: 'Download', type: 'line', showSymbol: false, smooth: 0.2, connectNulls: false, lineStyle: { width: 1.4, color: rx }, areaStyle: { color: `${rx}33` }, data: (h?.points ?? []).map((p) => [p.t, p.rx]) },
        { name: 'Upload', type: 'line', showSymbol: false, smooth: 0.2, connectNulls: false, lineStyle: { width: 1.2, color: tx }, data: (h?.points ?? []).map((p) => [p.t, p.tx]) },
      ],
    };
  }, [h]);
  return (
    <div className="mt-3 border-t border-subtle pt-2">
      <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[12px] sm:grid-cols-4">
        {([['↓ agora', bits(nowRx)], ['↑ agora', bits(nowTx)], ['pico 24h ↓', h ? bits(h.rx_peak) : 'N/A'], ['pico 24h ↑', h ? bits(h.tx_peak) : 'N/A'],
          ['volume 24h ↓', h ? `≈ ${bytes(h.rx_bytes_est)}` : 'N/A'], ['volume 24h ↑', h ? `≈ ${bytes(h.tx_bytes_est)}` : 'N/A'], ['erros', live?.err ?? 'N/A'], ['drops', live?.drop ?? 'N/A']] as [string, ReactNode][]).map(([k, v]) => (
          <div key={k}><div className="text-[10px] uppercase tracking-wider text-fg-tertiary">{k}</div><div className="text-fg-strong">{v}</div></div>
        ))}
      </div>
      {h ? <EChart option={option} height={130} ariaLabel={`Tráfego 24h ${name}`} /> : <p className="m-0 mt-2 text-[11.5px] text-fg-tertiary">Histórico de 24h ainda não disponível.</p>}
      <p className="m-0 text-[10.5px] text-fg-tertiary">Volume estimado a partir das taxas amostradas (média × tempo); erros/drops acumulados desde o boot.</p>
    </div>
  );
}

function WanCard({ w, live }: { w: NetWan; live?: { rx: number | null; tx: number | null; err: number | null; drop: number | null } }) {
  const sem: Sem = w.status === 'UP' ? 'allow' : 'drop';
  const gn = w.gateway_neighbor ? NEIGH[w.gateway_neighbor.state] ?? { sem: 'unknown' as Sem, text: w.gateway_neighbor.state } : null;
  return (
    <motion.section variants={rise} className={card} style={{ boxShadow: w.status === 'DOWN' ? 'inset 0 0 0 1px var(--drop-line)' : undefined }}>
      <div className="flex items-center gap-2">
        <StatusDot sem={sem} live={w.status === 'DOWN'} />
        <span className="font-mono text-[14px] font-semibold text-fg-strong">{w.interface}</span>
        <SemBadge sem={sem}>{w.status}</SemBadge>
        {w.legacy_link_watch && <Tip content="Referenciada pelo script legado link-watch (dormente)."><span><SemBadge sem="alert">link-watch</SemBadge></span></Tip>}
      </div>
      {w.down_reason && <p className="m-0 mt-1 text-[12px] text-drop">{w.down_reason}</p>}
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 font-mono text-[12px]">
        {([['Carrier', w.carrier ? 'sim' : 'não'], ['Admin', w.admin_up ? 'UP' : 'DOWN'], ['Endereço', w.addresses.join(' ') || '—'], ['Origem do IP', w.address_source ?? '—'],
          ['Gateway', w.gateway ?? '—'], ['Rota default', w.default_route ? `sim (métrica ${w.metric ?? '—'})` : 'não'], ['MTU', w.mtu ?? 'N/A'],
          ['Gateway responde?', gn ? <span className="flex items-center gap-1.5"><StatusDot sem={gn.sem} live={gn.sem === 'allow'} /><span title={`estado ARP do kernel: ${w.gateway_neighbor?.state} · MAC ${w.gateway_neighbor?.mac ?? '—'} (evidência passiva, sem ping)`}>{gn.text}</span></span> : 'N/A']] as [string, ReactNode][]).map(([k, val]) => (
          <div key={k} className="min-w-0"><dt className="text-[10px] uppercase tracking-wider text-fg-tertiary">{k}</dt><dd className="m-0 truncate text-fg-strong">{val}</dd></div>
        ))}
      </dl>
      {w.status === 'UP' && <WanTraffic name={w.interface} live={live} />}
    </motion.section>
  );
}

export function LinksObservedPage() {
  const ifs = useInterfaces();
  const live = useMemo(() => Object.fromEntries((ifs.data?.items ?? []).map((i) => [i.name, { rx: i.rx_bps, tx: i.tx_bps, err: i.rx_errors == null ? null : (i.rx_errors ?? 0) + (i.tx_errors ?? 0), drop: i.rx_dropped == null ? null : (i.rx_dropped ?? 0) + (i.tx_dropped ?? 0) }])), [ifs.data]);
  return (
    <Shell icon={Globe2} title="Links de Internet" subtitle="Os dois links: saúde medida por dentro de cada um, failover e rotas do painel; tráfego agora e nas últimas 24 h." legacy={<LegacyLinks />}>
      {(v) => (
        <div className="space-y-3">
          <DualLinks />
          <motion.div initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.06 } } }} className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(320px,1fr))]">
            {v.wans.map((w) => <WanCard key={w.interface} w={w} live={live[w.interface]} />)}
          </motion.div>
          {v.unassigned.length > 0 && (
            <section>
              <h2 className="mb-2 font-mono text-[11px] uppercase tracking-[0.12em] text-fg-tertiary">Interfaces físicas sem papel comprovado</h2>
              <motion.div initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.06 } } }} className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(320px,1fr))]">
                {v.unassigned.map((w) => <WanCard key={w.interface} w={w} />)}
              </motion.div>
            </section>
          )}
          {v.link_watch.present && (
            <section className={card}>
              <div className="flex items-center gap-2"><ScrollText className="size-4 text-alert" /><span className="text-[13px] font-semibold text-fg-strong">Detectado link-watch legado</span><SemBadge sem="alert">{v.link_watch.status ?? 'UNKNOWN'}</SemBadge></div>
              <ul className="mt-2 space-y-0.5 text-[12px] text-fg-secondary">{(v.link_watch.summary ?? []).map((l) => <li key={l}>{l}</li>)}</ul>
              <p className="m-0 mt-2 font-mono text-[11px] text-fg-tertiary">unit: {v.link_watch.unit_state ?? 'não instalada'} · cron: {v.link_watch.cron_refs?.length ? v.link_watch.cron_refs.join(', ') : 'nenhum'} · tabelas citadas: {v.link_watch.tables?.join(', ') || '—'}</p>
              <p className="m-0 mt-1 text-[11px] text-fg-tertiary">Função inferida da leitura do script (não executado). Ele está mascarado/parado e usa as tabelas 101/102; o failover do painel usa 201/202 — sem conflito.</p>
            </section>
          )}
        </div>
      )}
    </Shell>
  );
}

export function InternalObservedPage() {
  return (
    <Shell icon={Network} title="Redes Internas" subtitle="Prefixos internos observados, quem serve DHCP/DNS e interceptação de DNS." legacy={<LegacyLan />}>
      {(v) => (
        <div className="space-y-3">
          {v.dns_interception.length > 0 && (
            <div className="flex items-start gap-2 rounded-md px-3 py-2 text-[12.5px]" style={{ background: 'var(--inspect-bg)' }}>
              <Info className="mt-0.5 size-4 shrink-0 text-inspect" />
              <div><b className="text-inspect">Interceptação de DNS detectada:</b> {v.dns_interception.map((d) => `${(d.proto ?? '').toUpperCase()}/53 em ${d.interfaces.join(' ')} → ${d.to} (${d.rule})`).join('; ')}</div>
            </div>
          )}
          <div className="overflow-auto rounded-[10px] bg-surface-1 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
            <div className="grid h-8 min-w-[1000px] grid-cols-[110px_120px_170px_140px_150px_110px_minmax(220px,1fr)] items-center gap-2 border-b border-subtle bg-surface-2 px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-tertiary">
              <span>Zona</span><span>Interface</span><span>CIDR</span><span>Gateway local</span><span>DNS</span><span>Intercepta :53</span><span>DHCP</span>
            </div>
            {v.internal.map((n, i) => (
              <motion.div key={n.cidr} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }}
                className="grid h-[34px] min-w-[1000px] grid-cols-[110px_120px_170px_140px_150px_110px_minmax(220px,1fr)] items-center gap-2 border-b border-subtle px-3 font-mono text-[12px]">
                <span className="flex items-center gap-1.5"><StatusDot sem={zs(n.zone)} /><Tip content={INFERRED_TIP}><span className="text-fg-strong">{n.zone}</span></Tip></span>
                <span>{n.interface}</span><span className="text-fg-strong">{n.cidr}</span><span className="text-fg-secondary">{n.gateway_local}</span>
                <span className={n.dns_provider ? 'text-fg' : 'text-fg-tertiary'}>{n.dns_provider ? `${n.dns_provider}${n.dns_listening ? ` @${n.gateway_local}` : ''}` : 'não observado'}</span>
                <span>{n.dns_intercepted ? <SemBadge sem="inspect">sim</SemBadge> : <span className="text-fg-tertiary">não</span>}</span>
                <span className="truncate text-[11.5px] text-fg-secondary" title={n.dhcp_scope ?? ''}>{n.dhcp_scope ?? 'não observado'}</span>
              </motion.div>
            ))}
          </div>
          <div className="flex items-start gap-2 rounded-md px-3 py-2 text-[12px]" style={{ background: 'var(--alert-bg)' }}>
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-alert" />
            <span className="text-fg">{v.dhcp.note}. Servidor DHCP escutando em <span className="font-mono">{v.dhcp.listening.join(', ') || 'nenhum endereço'}</span>.</span>
          </div>
        </div>
      )}
    </Shell>
  );
}
