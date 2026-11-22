/*
 * Logs: [Host] journald READ ONLY (ring limitado do coletor; filtros/paginação no servidor) · [Telemetria interna] do produto.
 * Live tail limitado com pausa; sem "auto-scroll trap": se o usuário rolou para ler, nada o puxa — aparece "Ir para o ao vivo".
 */
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowUp, ChevronRight, Pause, Play, ScrollText, Search } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { useHostLogs, useHostLogUnits, type HostLogFilter } from '../../api/observed';
import type { HostLogEntry } from '../../api/types';
import { ErrorState } from '../../design-system';
import { num } from '../../lib/format';
import { cn, SemBadge, Shimmer, Tip, type Sem } from '../../ui/primitives';

const Internal = lazy(() => import('./InternalTelemetry'));
const SEV_SEM = (p: number): Sem => (p <= 3 ? 'drop' : p === 4 ? 'alert' : p === 5 ? 'info' : 'unknown');
const PERIODS = [{ v: 15, l: '15 min' }, { v: 60, l: '1 h' }, { v: 360, l: '6 h' }, { v: 1440, l: '24 h' }, { v: 0, l: 'tudo no ring' }];
const fmtTs = (us: number) => {
  const d = new Date(us / 1000);
  return `${d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })} ${d.toLocaleTimeString('pt-BR', { hour12: false })}.${String(Math.floor((us / 1000) % 1000)).padStart(3, '0')}`;
};

export default function LogsPage() {
  const [tab, setTab] = useState<'host' | 'internal'>('host');
  return (
    <div className="mx-auto flex max-w-[1800px] flex-col gap-3 px-4 pb-24 pt-4">
      <header className="flex flex-wrap items-center gap-3">
        <span className="grid size-9 place-items-center rounded-lg bg-surface-2 text-fg-strong shadow-[inset_0_0_0_1px_var(--border-subtle)]"><ScrollText className="size-[18px]" /></span>
        <div><h1 className="m-0 text-[18px] font-semibold tracking-tight text-fg-strong">Logs</h1>
          <p className="m-0 text-[12.5px] text-fg-secondary">journald do host (somente leitura, janela limitada) e telemetria interna do produto.</p></div>
      </header>
      <nav className="flex gap-0.5 border-b border-subtle" role="tablist">
        {([['host', 'Host'], ['internal', 'Telemetria interna']] as const).map(([id, l]) => (
          <button key={id} role="tab" type="button" aria-selected={tab === id} onClick={() => setTab(id)} className={cn('relative h-10 px-3 text-[12.5px] font-medium', tab === id ? 'text-fg-strong' : 'text-fg-secondary hover:text-fg')}>
            {l}{tab === id && <motion.span layoutId="logs-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded bg-accent" />}
          </button>
        ))}
      </nav>
      {tab === 'host' ? <HostLogs /> : <Suspense fallback={<Shimmer className="h-40" />}><Internal /></Suspense>}
    </div>
  );
}

function HostLogs() {
  const [q, setQ] = useState('');
  const [deb, setDeb] = useState('');
  const [unit, setUnit] = useState('');
  const [sev, setSev] = useState<number | ''>('');
  const [period, setPeriod] = useState(60);
  const [paused, setPaused] = useState(false);
  const [frozen, setFrozen] = useState<HostLogEntry[] | null>(null);
  const [older, setOlder] = useState<HostLogEntry[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => { const t = setTimeout(() => setDeb(q), 300); return () => clearTimeout(t); }, [q]);
  const f: HostLogFilter = { q: deb || undefined, unit: unit || undefined, max_priority: sev === '' ? undefined : sev, since_minutes: period || undefined, limit: 300 };
  useEffect(() => setOlder([]), [deb, unit, sev, period]);
  const logs = useHostLogs(f, !paused);
  const units = useHostLogUnits();
  const live = useMemo(() => logs.data?.items ?? [], [logs.data]);
  const head = paused && frozen ? frozen : live;
  const rows = useMemo(() => [...head, ...older.filter((o) => !head.some((h) => h.cursor === o.cursor))], [head, older]);
  const fresh = paused && frozen ? live.filter((x) => !frozen.some((y) => y.cursor === x.cursor)).length : 0;
  const scroller = useRef<HTMLDivElement>(null);
  const v = useVirtualizer({ count: rows.length, getScrollElement: () => scroller.current, estimateSize: (i) => (rows[i] && open === rows[i].cursor ? 120 : 28), overscan: 24 });
  const [loadingMore, setLoadingMore] = useState(false);
  const loadMore = async () => {
    const last = rows[rows.length - 1];
    if (!last) return;
    setLoadingMore(true);
    try {
      const { api } = await import('../../lib/api');
      const r = await api<{ items: HostLogEntry[] }>('/logs/host', { query: { ...f, before_us: last.ts_us } });
      setOlder((o) => [...o, ...r.items]);
    } finally {
      setLoadingMore(false);
    }
  };
  const togglePause = () => { if (paused) { setPaused(false); setFrozen(null); } else { setFrozen(live); setPaused(true); } };
  const cols = '150px 210px 78px minmax(300px,1fr)';
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" onClick={togglePause} aria-pressed={paused} className={cn('flex h-8 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-medium', paused ? 'bg-alert text-[var(--fg-on-accent)]' : 'bg-surface-2 text-fg shadow-[inset_0_0_0_1px_var(--border-subtle)]')}>
          {paused ? <Play className="size-3.5" /> : <Pause className="size-3.5" />}{paused ? 'Retomar' : 'Pausar stream'}
        </button>
        <label className="relative flex h-8 min-w-[240px] flex-1 items-center sm:max-w-[360px]">
          <Search className="pointer-events-none absolute left-2.5 size-3.5 text-fg-tertiary" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Texto na mensagem…" aria-label="Buscar nos logs" className="h-8 w-full rounded-md bg-surface-2 pl-8 pr-2 font-mono text-[12px] shadow-[inset_0_0_0_1px_var(--border-subtle)] outline-none focus:shadow-[inset_0_0_0_1px_var(--focus-ring)]" />
        </label>
        <select aria-label="Unit" value={unit} onChange={(e) => setUnit(e.target.value)} className="h-8 max-w-[280px] rounded-md bg-surface-2 px-2 font-mono text-[11.5px] shadow-[inset_0_0_0_1px_var(--border-subtle)]">
          <option value="">Todas as units ({units.data?.items.length ?? '…'})</option>
          {units.data?.items.map((u) => <option key={u.unit} value={u.unit}>{u.unit} · {u.count}{u.errors ? ` · ${u.errors} err` : ''}</option>)}
        </select>
        <select aria-label="Severidade" value={sev} onChange={(e) => setSev(e.target.value === '' ? '' : Number(e.target.value))} className="h-8 rounded-md bg-surface-2 px-2 font-mono text-[11.5px] shadow-[inset_0_0_0_1px_var(--border-subtle)]">
          <option value="">Todas as severidades</option><option value={3}>≤ err</option><option value={4}>≤ warning</option><option value={5}>≤ notice</option><option value={6}>≤ info</option>
        </select>
        <select aria-label="Período" value={period} onChange={(e) => setPeriod(Number(e.target.value))} className="h-8 rounded-md bg-surface-2 px-2 font-mono text-[11.5px] shadow-[inset_0_0_0_1px_var(--border-subtle)]">
          {PERIODS.map((p) => <option key={p.v} value={p.v}>{p.l}</option>)}
        </select>
        <Tip content={`Consulta limitada: ≤ ${logs.data?.limits.max_limit ?? 500} por página, varredura ≤ ${num(logs.data?.limits.max_scan ?? 0)} linhas, timeout ${logs.data?.limits.timeout_s ?? '?'} s. Ring total ≤ ${Math.round((logs.data?.limits.ring_bytes ?? 0) / 1048576)} MiB.`}>
          <span className="font-mono text-[11px] text-fg-tertiary">{num(rows.length)} eventos{logs.data?.truncated ? ' · varredura limitada' : ''}</span>
        </Tip>
      </div>
      <AnimatePresence>
        {(paused || scrolled) && (
          <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="flex items-center gap-2 rounded-md px-3 py-1.5 text-[12px] text-alert" style={{ background: 'var(--alert-bg)' }}>
            {paused ? <><Pause className="size-3.5" /> Stream pausado. {fresh > 0 ? <b>{fresh} novos eventos</b> : 'Nenhum evento novo'}.</> : <>Você está lendo eventos antigos; novos eventos continuam chegando no topo.</>}
            <button type="button" onClick={() => { if (paused) togglePause(); scroller.current?.scrollTo({ top: 0, behavior: 'smooth' }); }} className="ml-auto flex items-center gap-1 font-medium hover:underline"><ArrowUp className="size-3.5" />Ir para o ao vivo</button>
          </motion.div>
        )}
      </AnimatePresence>
      {logs.isLoading && <div className="space-y-1">{Array.from({ length: 12 }).map((_, i) => <Shimmer key={i} className="h-6" />)}</div>}
      {logs.error && <ErrorState error={logs.error} what="ler os logs do host" onRetry={() => void logs.refetch()} />}
      {logs.data && (
        <div className="overflow-hidden rounded-[10px] bg-surface-1 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
          <div ref={scroller} onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 40)} className="h-[calc(100vh-300px)] min-h-[360px] overflow-auto">
            <div className="min-w-[900px]">
              <div className="sticky top-0 z-[1] grid h-8 items-center gap-2 border-b border-subtle bg-surface-2 px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-tertiary" style={{ gridTemplateColumns: cols }}>
                <span>Timestamp</span><span>Unit</span><span>Severidade</span><span>Mensagem</span>
              </div>
              <div style={{ height: v.getTotalSize(), position: 'relative' }}>
                {v.getVirtualItems().map((vi) => {
                  const e = rows[vi.index];
                  const isOpen = open === e.cursor;
                  return (
                    <div key={e.cursor} ref={v.measureElement} data-index={vi.index} className="absolute inset-x-0 border-b border-subtle" style={{ transform: `translateY(${vi.start}px)` }}>
                      <button type="button" onClick={() => setOpen(isOpen ? null : e.cursor)} aria-expanded={isOpen}
                        className="grid min-h-[28px] w-full items-center gap-2 px-3 text-left font-mono text-[11.5px] hover:bg-[var(--hover)]" style={{ gridTemplateColumns: cols, boxShadow: e.priority <= 3 ? 'inset 2px 0 0 var(--drop-line)' : undefined }}>
                        <span className="text-fg-tertiary">{fmtTs(e.ts_us)}</span>
                        <span className="flex min-w-0 items-center gap-1 truncate text-fg-secondary"><ChevronRight className={cn('size-3 shrink-0 transition-transform', isOpen && 'rotate-90')} />{e.unit}</span>
                        <span><SemBadge sem={SEV_SEM(e.priority)}>{e.severity}</SemBadge></span>
                        <span className={cn('truncate font-sans text-[12px]', e.priority <= 3 ? 'text-fg-strong' : 'text-fg')}>{e.message}</span>
                      </button>
                      {isOpen && (
                        <div className="space-y-1 bg-sunken px-3 py-2 font-mono text-[11.5px]">
                          <pre className="m-0 whitespace-pre-wrap break-all text-fg">{e.message}</pre>
                          <div className="text-fg-tertiary">ident {e.ident || '—'} · pid {e.pid ?? '—'} · boot {e.boot} · prioridade {e.priority}</div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {rows.length === 0 ? (
                <p className="m-0 p-4 font-sans text-[12px] text-fg-tertiary">Nenhum evento no ring para estes filtros. O coletor guarda janelas recentes do journald (não o histórico inteiro).</p>
              ) : (
                <div className="p-3 text-center"><button type="button" disabled={loadingMore} onClick={() => void loadMore()} className="h-8 rounded-md px-3 text-[12px] text-fg-secondary shadow-[inset_0_0_0_1px_var(--border-subtle)] hover:text-fg disabled:opacity-50">{loadingMore ? 'Carregando…' : 'Carregar mais antigos'}</button></div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
