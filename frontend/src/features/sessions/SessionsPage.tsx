/*
 * Conexões (conntrack) — explorer denso e virtualizado.
 * Amostra limitada do servidor (cadência lenta, máx. 500/página). Pausa congela a visão; "N novas" ao retomar.
 * Classificação LAN/VPN/WAN é INFERIDA por endereço (RFC 1918, pool VPN, CGNAT Tailscale) e rotulada como tal.
 */
import * as Dialog from '@radix-ui/react-dialog';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Activity, ArrowDown, Pause, Play, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSessions, type SessionFilter } from '../../api/observed';
import type { Session } from '../../api/types';
import { AccountingNotice } from '../../components/AccountingNotice';
import { ErrorState } from '../../design-system';
import { ago, ctBytes, num } from '../../lib/format';
import { cn, SemBadge, Shimmer, StatusDot, Tip, type Sem } from '../../ui/primitives';

type Quick = 'tcp' | 'udp' | 'icmp' | 'NAT' | 'VPN' | 'LAN' | 'WAN';
const PAGE = 500;
/** segundos → '4d 12h' / '3h 05m' / '42s' (o timeout TCP ESTABLISHED padrão é 5 dias) */
export const dur = (t: number) => (t >= 86400 ? `${Math.floor(t / 86400)}d ${Math.floor((t % 86400) / 3600)}h` : t >= 3600 ? `${Math.floor(t / 3600)}h ${String(Math.floor((t % 3600) / 60)).padStart(2, '0')}m` : t >= 60 ? `${Math.floor(t / 60)}m ${String(t % 60).padStart(2, '0')}s` : `${t}s`);

/** Zona inferida pelo endereço (não pelo kernel). */
export function addrZone(ip: string | null | undefined): 'VPN' | 'TAILSCALE' | 'LAN' | 'LOCAL' | 'WAN' | 'UNKNOWN' {
  if (!ip) return 'UNKNOWN';
  if (ip.includes(':')) return ip.startsWith('fe80') || ip === '::1' ? 'LOCAL' : ip.startsWith('fd7a:115c') ? 'TAILSCALE' : 'WAN';
  const [a, b, c] = ip.split('.').map(Number);
  if (a === 127) return 'LOCAL';
  if (a === 192 && b === 168 && c === 50) return 'VPN';
  if (a === 100 && b >= 64 && b <= 127) return 'TAILSCALE';
  if (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) return 'LAN';
  return 'WAN';
}
const ZONE_SEM: Record<string, Sem> = { VPN: 'inspect', TAILSCALE: 'inspect', LAN: 'allow', LOCAL: 'unknown', WAN: 'info', UNKNOWN: 'unknown' };

export default function SessionsPage() {
  const [sp] = useSearchParams();
  const [q, setQ] = useState(sp.get('q') ?? '');
  const [debounced, setDebounced] = useState(q);
  const [proto, setProto] = useState<string | undefined>();
  const [quick, setQuick] = useState<Set<Quick>>(() => new Set(sp.get('nat') === '1' ? ['NAT'] : []));   // ?nat=1 (link da tela NAT)
  const [paused, setPaused] = useState(false);
  const [frozen, setFrozen] = useState<Session[] | null>(null);
  const [sel, setSel] = useState<Session | null>(null);
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 250); return () => clearTimeout(t); }, [q]);
  const filter: SessionFilter = { limit: PAGE, offset: 0, q: debounced || undefined, protocol: proto, nat: quick.has('NAT') ? true : undefined };
  const s = useSessions(filter);
  const live = useMemo(() => s.data?.items ?? [], [s.data]);
  const base = paused ? frozen ?? live : live;
  const key = (x: Session) => `${x.protocol}|${x.src}|${x.sport}|${x.dst}|${x.dport}`;
  const fresh = paused && frozen ? live.filter((x) => !frozen.some((y) => key(y) === key(x))).length : 0;
  const rows = useMemo(() => base.filter((x) => {
    for (const k of quick) {
      if (k === 'VPN' && ![addrZone(x.src), addrZone(x.dst)].some((z) => z === 'VPN' || z === 'TAILSCALE')) return false;
      if ((k === 'LAN' || k === 'WAN') && addrZone(x.src) !== k && addrZone(x.dst) !== k) return false;
    }
    return true;
  }), [base, quick]);
  const scroller = useRef<HTMLDivElement>(null);
  const v = useVirtualizer({ count: rows.length, getScrollElement: () => scroller.current, estimateSize: () => 30, overscan: 20 });
  const cols = '56px minmax(200px,1.2fr) 16px minmax(200px,1.2fr) 112px minmax(200px,1.1fr) 72px 64px 64px 72px';
  const toggle = (k: Quick) => {
    if (k === 'tcp' || k === 'udp' || k === 'icmp') { setProto(proto === k ? undefined : k); return; }
    setQuick((p) => { const n = new Set(p); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  };
  const on = (k: Quick) => (k === 'tcp' || k === 'udp' || k === 'icmp' ? proto === k : quick.has(k));
  const pause = () => { if (paused) { setPaused(false); setFrozen(null); } else { setFrozen(live); setPaused(true); } };
  return (
    <div className="mx-auto flex max-w-[1800px] flex-col gap-3 px-4 pb-24 pt-4">
      <header className="flex flex-wrap items-center gap-3">
        <span className="grid size-9 place-items-center rounded-lg bg-surface-2 text-fg-strong shadow-[inset_0_0_0_1px_var(--border-subtle)]"><Activity className="size-[18px]" /></span>
        <div><h1 className="m-0 text-[18px] font-semibold tracking-tight text-fg-strong">Conexões</h1>
          <p className="m-0 text-[12.5px] text-fg-secondary">Amostra limitada do conntrack (cadência lenta). UDP é fluxo, não conexão TCP.</p></div>
        <span className="flex-1" />
        <span className="font-mono text-[11px] text-fg-tertiary">{s.data ? `${num(s.data.total)} no snapshot · coletado ${ago(s.data.collected_at)}` : ''}</span>
        <button type="button" onClick={pause} aria-pressed={paused}
          className={cn('flex h-8 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-medium', paused ? 'bg-alert text-[var(--fg-on-accent)]' : 'bg-surface-2 text-fg shadow-[inset_0_0_0_1px_var(--border-subtle)]')}>
          {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}{paused ? 'Retomar' : 'Pausar'}
        </button>
      </header>
      <AccountingNotice accounting={s.data?.accounting} />
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex h-8 min-w-[260px] flex-1 items-center sm:max-w-[380px]">
          <Search className="pointer-events-none absolute left-2.5 size-3.5 text-fg-tertiary" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="IP ou porta…" aria-label="Buscar conexões" className="h-8 w-full rounded-md bg-surface-2 pl-8 pr-2 font-mono text-[12px] shadow-[inset_0_0_0_1px_var(--border-subtle)] outline-none focus:shadow-[inset_0_0_0_1px_var(--focus-ring)]" />
        </label>
        {(['tcp', 'udp', 'icmp', 'NAT', 'VPN', 'LAN', 'WAN'] as Quick[]).map((k) => (
          <Tip key={k} content={['VPN', 'LAN', 'WAN'].includes(k) ? 'Zona INFERIDA pelo endereço (RFC 1918, pool 192.168.50.0/24, 100.64/10 Tailscale)' : k === 'NAT' ? 'Somente fluxos traduzidos (tupla de resposta ≠ original)' : `Protocolo ${k.toUpperCase()}`}>
            <button type="button" aria-pressed={on(k)} onClick={() => toggle(k)}
              className={cn('h-7 rounded-md px-2 font-mono text-[10.5px] font-semibold uppercase', on(k) ? 'bg-accent text-[var(--fg-on-accent)]' : 'bg-surface-2 text-fg-secondary shadow-[inset_0_0_0_1px_var(--border-subtle)] hover:text-fg')}>{k}</button>
          </Tip>
        ))}
        <span className="font-mono text-[11px] text-fg-tertiary">{num(rows.length)} exibidas</span>
      </div>
      <AnimatePresence>
        {paused && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="flex items-center gap-2 rounded-md px-3 py-1.5 text-[12px] text-alert" style={{ background: 'var(--alert-bg)' }}>
            <Pause className="size-3.5" /> Visão congelada. {fresh > 0 ? <b>{fresh} novas conexões</b> : 'Nenhuma conexão nova'} desde a pausa.
            <button type="button" onClick={pause} className="ml-auto flex items-center gap-1 font-medium hover:underline"><ArrowDown className="size-3.5" />Ir para o ao vivo</button>
          </motion.div>
        )}
      </AnimatePresence>
      {s.isLoading && <div className="space-y-1.5">{Array.from({ length: 10 }).map((_, i) => <Shimmer key={i} className="h-7" />)}</div>}
      {s.error && <ErrorState error={s.error} what="ler conexões" onRetry={() => void s.refetch()} />}
      {s.data && (
        <div className="overflow-hidden rounded-[10px] bg-surface-1 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
          <div ref={scroller} className="h-[calc(100vh-310px)] min-h-[360px] overflow-auto">
            <div className="min-w-[1160px]">
              <div className="sticky top-0 z-[1] grid h-8 items-center gap-2 border-b border-subtle bg-surface-2 px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-tertiary" style={{ gridTemplateColumns: cols }}>
                {['Proto', 'Origem', '', 'Destino', 'Estado', 'NAT', 'Zona', 'Pacotes', 'Bytes', 'Timeout'].map((h, i) => <span key={i}>{h}</span>)}
              </div>
              <div style={{ height: v.getTotalSize(), position: 'relative' }}>
                {v.getVirtualItems().map((vi) => {
                  const x = rows[vi.index];
                  const zs = addrZone(x.src);
                  const zd = addrZone(x.dst);
                  return (
                    <div key={vi.key} role="row" tabIndex={0} onClick={() => setSel(x)} onKeyDown={(e) => e.key === 'Enter' && setSel(x)}
                      className="absolute inset-x-0 grid h-[30px] cursor-pointer items-center gap-2 border-b border-subtle px-3 font-mono text-[12px] hover:bg-[var(--hover)]"
                      style={{ transform: `translateY(${vi.start}px)`, gridTemplateColumns: cols }}>
                      <span className="uppercase text-fg-secondary">{x.protocol}</span>
                      <span className="truncate text-fg">{x.src}{x.sport ? <span className="text-fg-tertiary">:{x.sport}</span> : ''}</span>
                      <span className="text-fg-tertiary">→</span>
                      <span className="truncate text-fg-strong">{x.dst}{x.dport ? <span className="text-fg-tertiary">:{x.dport}</span> : ''}</span>
                      <span>{x.state ? <SemBadge sem={x.state === 'ESTABLISHED' ? 'allow' : /WAIT|CLOSE/.test(x.state) ? 'unknown' : 'alert'}>{x.state}</SemBadge> : <span className="text-[10.5px] text-fg-tertiary">fluxo {x.flow_state}</span>}</span>
                      <span className="truncate text-[11px] text-inspect" title={x.nat ? `${x.nat.type} → ${x.nat.to}` : undefined}>{x.nat ? `${x.nat.type} → ${x.nat.to}` : <span className="text-fg-tertiary">—</span>}</span>
                      <span className="text-[10.5px]" style={{ color: `var(--${ZONE_SEM[zs === 'LOCAL' ? zd : zs]})` }}>{zs === 'LAN' && zd === 'WAN' ? 'LAN→WAN' : zs}</span>
                      <span className="text-right text-fg-secondary">{x.packets == null ? <span className="text-fg-tertiary">N/A</span> : num(x.packets)}</span>
                      <span className="text-right text-fg-secondary">{ctBytes(x.bytes)}</span>
                      <Tip content={`${num(x.timeout)} s até expirar se não houver tráfego`}><span className="text-right text-fg-tertiary">{dur(x.timeout)}</span></Tip>
                    </div>
                  );
                })}
              </div>
              {rows.length === 0 && <p className="m-0 p-4 font-sans text-[12px] text-fg-tertiary">{base.length ? 'Nenhuma conexão corresponde aos filtros.' : 'A amostra de conntrack não trouxe conexões para este filtro.'}</p>}
            </div>
          </div>
        </div>
      )}
      <FlowDrawer s={sel} onClose={() => setSel(null)} />
    </div>
  );
}

function FlowDrawer({ s, onClose }: { s: Session | null; onClose: () => void }) {
  const steps = s ? [
    { k: 'Origem', v: `${s.src}${s.sport ? `:${s.sport}` : ''}`, note: `zona inferida ${addrZone(s.src)}` },
    { k: 'Firewall', v: s.state ? `conntrack ${s.state}` : `fluxo ${s.flow_state}`, note: s.mark ? `mark ${s.mark}` : 'sem mark' },
    { k: 'NAT', v: s.nat ? `${s.nat.type} → ${s.nat.to}` : 'sem tradução', note: s.nat ? 'tupla de resposta difere da original' : '' },
    { k: 'Rota / saída', v: 'ver “Por que passou?”', note: 'a interface de saída não está na tupla do conntrack' },
    { k: 'Destino', v: `${s.dst}${s.dport ? `:${s.dport}` : ''}`, note: `zona inferida ${addrZone(s.dst)}` },
  ] : [];
  return (
    <Dialog.Root open={!!s} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/40" />
        <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 right-0 z-[61] w-[min(480px,100vw)] overflow-y-auto border-l border-strong bg-surface-1 p-4 shadow-[var(--shadow-float)] outline-none">
          {s && (
            <div className="space-y-4">
              <div className="flex items-center gap-2"><Dialog.Title className="m-0 font-mono text-[13px] font-semibold uppercase text-fg-strong">{s.protocol} · fluxo</Dialog.Title><span className="flex-1" /><Dialog.Close aria-label="Fechar" className="grid size-7 place-items-center rounded-md text-fg-tertiary hover:bg-[var(--hover)]"><X className="size-4" /></Dialog.Close></div>
              <ol className="m-0 list-none p-0">
                {steps.map((st, i) => (
                  <motion.li key={st.k} initial={{ opacity: 0, x: 10 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.06, duration: 0.2 }} className="relative pb-3 pl-6">
                    <StatusDot sem={i === 2 && s.nat ? 'inspect' : 'allow'} className="absolute left-0 top-1.5" />
                    {i < steps.length - 1 && <span className="absolute left-[3px] top-4 h-[calc(100%-8px)] w-px bg-[var(--border-strong)]" />}
                    <div className="font-mono text-[10px] uppercase tracking-[0.12em] text-fg-tertiary">{st.k}</div>
                    <div className="font-mono text-[12.5px] text-fg-strong">{st.v}</div>
                    {st.note && <div className="text-[11px] text-fg-tertiary">{st.note}</div>}
                  </motion.li>
                ))}
              </ol>
              <dl className="grid grid-cols-2 gap-3 font-mono text-[12px]">
                {([['Tupla de resposta', `${s.reply.src ?? '?'}:${s.reply.sport ?? '-'} → ${s.reply.dst ?? '?'}:${s.reply.dport ?? '-'}`], ['Família', s.family], ['Pacotes', s.packets == null ? 'N/A' : num(s.packets)], ['Bytes', ctBytes(s.bytes)], ['Timeout restante', `${dur(s.timeout)} (${num(s.timeout)} s)`], ['Mark', s.mark ?? '—']] as [string, string][]).map(([k, val]) => (
                  <div key={k}><dt className="text-[10px] uppercase tracking-wider text-fg-tertiary">{k}</dt><dd className="m-0 break-all text-fg-strong">{val}</dd></div>
                ))}
              </dl>
              <a href="/firewall/explicar" className="text-[12px] text-info">Explicar o caminho no firewall real →</a>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
