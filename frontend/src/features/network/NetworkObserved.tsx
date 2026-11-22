/*
 * Zonas / Links de Internet / Redes Internas — abrem no OBSERVADO (inferido do host, com evidência).
 * O candidato (modelo do produto) fica na segunda aba. Nada aqui altera o host.
 */
import { AlertTriangle, Boxes, Globe2, Info, Network, ScrollText, type LucideIcon } from 'lucide-react';
import { motion } from 'motion/react';
import { lazy, Suspense, useState, type ReactNode } from 'react';
import { useNetworkView } from '../../api/observed';
import type { NetWan, NetworkView } from '../../api/types';
import { ErrorState } from '../../design-system';
import { ago } from '../../lib/format';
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

function WanCard({ w }: { w: NetWan }) {
  const sem: Sem = w.status === 'UP' ? 'allow' : 'drop';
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
          ['Gateway', w.gateway ?? '—'], ['Rota default', w.default_route ? `sim (métrica ${w.metric ?? '—'})` : 'não'], ['MTU', w.mtu ?? 'N/A']] as [string, ReactNode][]).map(([k, val]) => (
          <div key={k} className="min-w-0"><dt className="text-[10px] uppercase tracking-wider text-fg-tertiary">{k}</dt><dd className="m-0 truncate text-fg-strong">{val}</dd></div>
        ))}
      </dl>
    </motion.section>
  );
}

export function LinksObservedPage() {
  return (
    <Shell icon={Globe2} title="Links de Internet" subtitle="WANs observadas: carrier, endereço, gateway, rota default e estado real." legacy={<LegacyLinks />}>
      {(v) => (
        <div className="space-y-3">
          <motion.div initial="hidden" animate="show" variants={{ show: { transition: { staggerChildren: 0.06 } } }} className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(320px,1fr))]">
            {v.wans.map((w) => <WanCard key={w.interface} w={w} />)}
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
              <p className="m-0 mt-1 text-[11px] text-fg-tertiary">Função inferida da leitura do script (não executado). Failover/SD-WAN do produto: FUTURE.</p>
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
