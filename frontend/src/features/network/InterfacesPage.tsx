/* Interfaces: tabela densa por tipo (Geral/Ethernet/VLAN/VPN/Virtual), estado real de link/carrier, taxas ao vivo, drawer. */
import { Cable, Search } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { useInterfaces } from '../../api/observed';
import type { ObservedInterface } from '../../api/types';
import { useLive } from '../../components/LiveContext';
import { ErrorState } from '../../design-system';
import { ago, bits, num } from '../../lib/format';
import { AnimatedNumber, cn, SemBadge, Shimmer, StatusDot, Tip } from '../../ui/primitives';
import { IfaceDrawer, ifaceState, Sparkline } from '../overview/dashboard/Dashboard';

const kindOf = (i: ObservedInterface) => {
  if (i.vlan_id != null || i.kind === 'vlan') return 'vlan';
  if (i.kind === 'tun' || i.name.startsWith('tun') || i.name.startsWith('tailscale') || i.name.startsWith('wg')) return 'vpn';
  if (!i.kind || i.kind === 'physical') return 'ethernet';
  return 'virtual';
};
const TABS = [{ id: 'all', label: 'Geral' }, { id: 'ethernet', label: 'Ethernet' }, { id: 'vlan', label: 'VLAN' }, { id: 'vpn', label: 'VPN' }, { id: 'virtual', label: 'Virtual' }] as const;
const COLS = '20px minmax(130px,1fr) 70px 118px minmax(170px,1.3fr) 60px 70px 104px 104px 120px 72px 72px';

export default function InterfacesPage() {
  const q = useInterfaces();
  const { history } = useLive();
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('all');
  const [s, setS] = useState('');
  const [sel, setSel] = useState<ObservedInterface | null>(null);
  const items = useMemo(() => (q.data?.items ?? []).filter((i) => i.name !== 'lo'), [q.data]);
  const counts = useMemo(() => items.reduce<Record<string, number>>((a, i) => ({ ...a, [kindOf(i)]: (a[kindOf(i)] ?? 0) + 1 }), {}), [items]);
  const rows = items.filter((i) => (tab === 'all' || kindOf(i) === tab) && (!s || `${i.name} ${i.ipv4.join(' ')} ${i.ipv6.join(' ')} ${i.mac ?? ''}`.toLowerCase().includes(s.toLowerCase())))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return (
    <div className="mx-auto flex max-w-[1800px] flex-col gap-3 px-4 pb-24 pt-4">
      <header className="flex flex-wrap items-center gap-3">
        <span className="grid size-9 place-items-center rounded-lg bg-surface-2 text-fg-strong shadow-[inset_0_0_0_1px_var(--border-subtle)]"><Cable className="size-[18px]" /></span>
        <div><h1 className="m-0 text-[18px] font-semibold tracking-tight text-fg-strong">Interfaces</h1>
          <p className="m-0 text-[12.5px] text-fg-secondary">Enlaces reais do host: estado administrativo, carrier, endereços, MTU, taxas ao vivo, erros e drops.</p></div>
        <span className="flex-1" />
        {q.data?.collected_at && <span className="font-mono text-[11px] text-fg-tertiary">snapshot {ago(q.data.collected_at)}</span>}
      </header>
      <nav className="flex gap-0.5 border-b border-subtle" role="tablist" aria-label="Tipo de interface">
        {TABS.map((t) => (
          <button key={t.id} role="tab" type="button" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={cn('relative h-10 px-3 text-[12.5px] font-medium', tab === t.id ? 'text-fg-strong' : 'text-fg-secondary hover:text-fg')}>
            {t.label} <span className="font-mono text-[10.5px] text-fg-tertiary">{t.id === 'all' ? items.length : counts[t.id] ?? 0}</span>
            {tab === t.id && <motion.span layoutId="if-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded bg-accent" />}
          </button>
        ))}
      </nav>
      <label className="relative flex h-8 max-w-[360px] items-center">
        <Search className="pointer-events-none absolute left-2.5 size-3.5 text-fg-tertiary" />
        <input value={s} onChange={(e) => setS(e.target.value)} placeholder="Nome, IP, MAC…" aria-label="Buscar interfaces" className="h-8 w-full rounded-md bg-surface-2 pl-8 pr-2 font-mono text-[12px] shadow-[inset_0_0_0_1px_var(--border-subtle)] outline-none focus:shadow-[inset_0_0_0_1px_var(--focus-ring)]" />
      </label>
      {q.isLoading && <div className="space-y-1.5">{Array.from({ length: 6 }).map((_, i) => <Shimmer key={i} className="h-8" />)}</div>}
      {q.error && <ErrorState error={q.error} what="ler interfaces" onRetry={() => void q.refetch()} />}
      {q.data && (
        <div className="overflow-auto rounded-[10px] bg-surface-1 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
          <div className="min-w-[1120px]">
            <div className="sticky top-0 grid h-8 items-center gap-2 border-b border-subtle bg-surface-2 px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-tertiary" style={{ gridTemplateColumns: COLS }}>
              {['', 'Nome', 'Tipo', 'Link', 'Endereços', 'MTU', 'Velocidade', 'RX', 'TX', 'Tendência RX', 'Erros', 'Drops'].map((h) => <span key={h}>{h}</span>)}
            </div>
            {rows.map((i) => {
              const st = ifaceState(i);
              const errs = i.rx_errors == null && i.tx_errors == null ? null : (i.rx_errors ?? 0) + (i.tx_errors ?? 0);
              const drops = i.rx_dropped == null && i.tx_dropped == null ? null : (i.rx_dropped ?? 0) + (i.tx_dropped ?? 0);
              const addrs = [...i.ipv4, ...i.ipv6];
              return (
                <div key={i.name} role="row" tabIndex={0} onClick={() => setSel(i)} onKeyDown={(e) => e.key === 'Enter' && setSel(i)}
                  className="grid h-[34px] cursor-pointer items-center gap-2 border-b border-subtle px-3 text-[12px] hover:bg-[var(--hover)]" style={{ gridTemplateColumns: COLS, boxShadow: st.sem === 'drop' ? 'inset 2px 0 0 var(--drop-line)' : undefined }}>
                  <StatusDot sem={st.sem} live={st.sem === 'drop'} />
                  <span className="truncate font-mono font-semibold text-fg-strong">{i.name}{i.parent ? <span className="font-normal text-fg-tertiary"> @{i.parent}</span> : null}</span>
                  <span className="font-mono text-[11px] text-fg-secondary">{kindOf(i)}{i.vlan_id != null ? ` ${i.vlan_id}` : ''}</span>
                  <Tip content={st.why}><span><SemBadge sem={st.sem}>{st.label}</SemBadge></span></Tip>
                  <span className="truncate font-mono text-[11.5px]" title={addrs.join('  ')}>{addrs[0] ?? <span className="text-fg-tertiary">sem endereço</span>}{addrs.length > 1 && <span className="text-fg-tertiary"> +{addrs.length - 1}</span>}</span>
                  <span className="font-mono text-[11.5px]">{i.mtu ?? 'N/A'}</span>
                  <span className="font-mono text-[11px] text-fg-tertiary" title={i.speed_note ?? (i.duplex ? `duplex ${i.duplex}` : undefined)}>{i.speed_mbps != null ? <span className="text-fg-secondary">{i.speed_mbps >= 1000 ? `${i.speed_mbps / 1000} Gb/s` : `${i.speed_mbps} Mb/s`}{i.duplex === 'half' ? <span className="text-alert"> half</span> : ''}</span> : (i.speed_note === 'sem link' ? <span className="text-alert">sem link</span> : i.speed_note?.startsWith('virtual') ? 'virtual' : 'N/A')}</span>
                  <AnimatedNumber value={i.rx_bps} format={(n) => bits(n)} className="text-[11.5px] text-allow" />
                  <AnimatedNumber value={i.tx_bps} format={(n) => bits(n)} className="text-[11.5px] text-info" />
                  <span className="h-6"><Sparkline values={history.map((h) => h.rates?.[i.name]?.rx_bps ?? null)} sem="allow" /></span>
                  <span className={cn('font-mono text-[11.5px]', errs ? 'text-alert' : 'text-fg-secondary')}>{errs == null ? 'N/A' : num(errs)}</span>
                  <span className={cn('font-mono text-[11.5px]', drops ? 'text-alert' : 'text-fg-secondary')}>{drops == null ? 'N/A' : num(drops)}</span>
                </div>
              );
            })}
            {rows.length === 0 && <p className="m-0 p-4 text-[12px] text-fg-tertiary">{items.length ? 'Nenhuma interface corresponde ao filtro.' : 'Nenhuma interface observada.'}</p>}
          </div>
        </div>
      )}
      <p className="m-0 text-[11.5px] text-fg-tertiary">Velocidade: negociada pelo kernel (sysfs) nas interfaces físicas; VLANs herdam da interface-mãe; túneis são virtuais (sem velocidade física). Erros/drops são contadores acumulados desde o boot. Papel/zona da interface virá da inferência de zonas (P1).</p>
      <IfaceDrawer i={sel} onClose={() => setSel(null)} history={history} />
    </div>
  );
}
