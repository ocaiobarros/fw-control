/*
 * Firewall → Rules (também Mangle/Raw/NAT via `kind`) em 3 visões sobre o MESMO dataset:
 *   LISTA (default)  — operacional estilo MikroTik/WinBox: tabela contínua; # = DISPLAY_INDEX (visual, não identidade).
 *   POR CHAIN        — canônica nftables: family/table/chain, hook, prioridade, policy; ORD = posição real local.
 *   FLUXO            — como o pacote percorre hook → base chains (prioridade) → regras → jump/goto → veredito.
 * Filtros e busca FILTRAM, nunca reordenam. Ordenação por coluna é uma cópia sinalizada. Estado na URL + visão salva.
 * Observado: nada é aplicado (OBSERVE_ONLY). Um único drawer de inspeção para as três visões.
 */
import * as Dialog from '@radix-ui/react-dialog';
import * as RDropdown from '@radix-ui/react-dropdown-menu';
import { useVirtualizer } from '@tanstack/react-virtual';
import {
  ArrowDown, ArrowDownUp, ArrowUp, ChevronDown, ChevronRight, CornerDownRight, GitBranch, GripVertical, Info, List, Plus, Rows3, Search, ShieldAlert, Workflow, X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { FirewallView, FwChain, FwKind, FwRule } from '../../../api/types';
import { bytes, num } from '../../../lib/format';
import { cn, SemBadge, Tip } from '../../../ui/primitives';
import {
  buildFlow, CHIP_GROUPS, CHIP_HINT, CHIP_LABEL, CHIP_TEST, chainKey, displayIndex, FLOW_HOOKS, sortRules, VIEW_MODES,
  type Chip, type FlowChain, type FlowStep, type SortKey, type ViewMode,
} from './rulesModel';
import { ActionBadge, fmtList, managerShort, OBSERVE_ONLY_TIP, ruleMatches } from './shared';

const VIEW_KEY = 'fwc/rules/view';
const IDX_TIP = 'Índice visual desta lista. Não representa identidade persistente nem ordem global absoluta de avaliação. Filtrar mantém o índice original.';
const ORD_TIP = 'Posição real desta regra dentro da sua chain (ordem local de avaliação).';
const ORDER_NOTE = 'Lista operacional consolidada. A ordem efetiva depende de table/chain/hook/priority.';
const ORDER_NOTE_TIP = 'No nftables cada hook tem base chains de várias tabelas, avaliadas por prioridade; dentro de cada chain, de cima para baixo; jump/goto desviam para outras chains. Por isso não existe uma "ordem global" única — use Por Chain ou Fluxo para ver a ordem real.';
const VIEW_META: Record<ViewMode, { label: string; icon: typeof List; hint: string }> = {
  list: { label: 'Lista', icon: List, hint: 'Visão operacional contínua (estilo MikroTik)' },
  chain: { label: 'Por Chain', icon: Rows3, hint: 'Visão canônica nftables: family/table/chain com ordem local real' },
  flow: { label: 'Fluxo', icon: Workflow, hint: 'Caminho do pacote: hook → base chains → regras → jump/goto → veredito' },
};
const ago = (s: number | null | undefined) => {
  if (!s) return null;
  const d = Math.max(0, Date.now() / 1000 - s);
  return d < 90 ? 'agora' : d < 3600 ? `há ${Math.round(d / 60)} min` : d < 86400 ? `há ${Math.round(d / 3600)} h` : `há ${Math.round(d / 86400)} d`;
};
const famLabel = (f: string) => (f === 'ip' ? 'IPv4' : f === 'ip6' ? 'IPv6' : f);

function readView(sp: URLSearchParams): ViewMode {
  const v = sp.get('view') as ViewMode | null;
  if (v && VIEW_MODES.includes(v)) return v;
  try {
    const s = localStorage.getItem(VIEW_KEY) as ViewMode | null;
    if (s && VIEW_MODES.includes(s)) return s;
  } catch { /* sem storage */ }
  return 'list';
}

export function RulesExplorer({ view, kind, title, initialQuery = '' }: { view: FirewallView; kind: FwKind; title: string; initialQuery?: string }) {
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const mode = readView(sp);
  const q = sp.get('q') ?? initialQuery;
  const chips = useMemo(() => new Set((sp.get('f') ?? '').split(',').filter(Boolean) as Chip[]), [sp]);
  const iface = sp.get('if') ?? 'all';
  const chainSel = sp.get('chain') ?? 'all';
  const sortKey = (sp.get('sort') as SortKey | null) ?? 'index';
  const sortDir: 1 | -1 = sp.get('dir') === 'asc' ? 1 : -1;
  const setParam = useCallback((patch: Record<string, string | null>) => {
    setSp((prev) => {
      const n = new URLSearchParams(prev);
      for (const [k, v] of Object.entries(patch)) { if (v == null || v === '' || v === 'all') n.delete(k); else n.set(k, v); }
      return n;
    }, { replace: true });
  }, [setSp]);
  const setMode = (m: ViewMode) => { try { localStorage.setItem(VIEW_KEY, m); } catch { /* ok */ } setParam({ view: m }); };
  const [selId, setSelId] = useState<string | null>(() => sp.get('rule'));   // deep link ?rule=<id> (ex.: vindo da tela NAT)
  const [focusChain, setFocusChain] = useState<string | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const rulesOfKind = useMemo(() => view.rules.filter((r) => r.kind === kind), [view, kind]);
  const chains = useMemo(() => view.chains.filter((c) => c.kind === kind || rulesOfKind.some((r) => r.chain_rank === c.rank)), [view, kind, rulesOfKind]);
  const idx = useMemo(() => displayIndex(rulesOfKind), [rulesOfKind]);
  const ifaces = useMemo(() => Array.from(new Set(rulesOfKind.flatMap((r) => [...r.iif, ...r.oif]).flatMap((x) => x.replace(/^!/, '').split(',')))).filter(Boolean).sort(), [rulesOfKind]);
  const filtered = useMemo(() => rulesOfKind.filter((r) => {
    if (chainSel !== 'all') {
      if (chainSel.startsWith('hook:') ? r.hook !== chainSel.slice(5) : String(r.chain_rank) !== chainSel) return false;
    }
    if (iface !== 'all' && ![...r.iif, ...r.oif].some((x) => x.replace(/^!/, '').split(',').includes(iface))) return false;
    for (const c of chips) if (!CHIP_TEST[c]?.(r)) return false;
    return ruleMatches(r, q) || String(idx.get(r.id)) === q.trim();
  }), [rulesOfKind, chainSel, iface, chips, q, idx]);
  const sel = useMemo(() => view.rules.find((r) => r.id === selId) ?? null, [view, selId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.key === '/') { e.preventDefault(); searchRef.current?.focus(); }
      if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey && !e.altKey) nav('/firewall/candidato?novo=1');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nav]);

  const toggleChip = (c: Chip) => { const n = new Set(chips); if (n.has(c)) n.delete(c); else n.add(c); setParam({ f: [...n].join(',') }); };
  const baseHooks = Array.from(new Set(chains.filter((c) => c.hook).map((c) => c.hook as string)));
  const goChain = (key: string) => { setFocusChain(key); setMode('chain'); };
  const counts = useMemo(() => ({
    rules: rulesOfKind.length, chains: chains.length, opaque: rulesOfKind.filter((r) => r.status === 'OPAQUE_UNMANAGED').length,
    v4: rulesOfKind.filter((r) => r.family === 'ip').length, v6: rulesOfKind.filter((r) => r.family === 'ip6').length, inet: rulesOfKind.filter((r) => r.family === 'inet').length,
  }), [rulesOfKind, chains]);

  return (
    <div className="flex min-h-0 flex-col gap-2">
      {kind === 'filter' && <PolicyStrip view={view} />}

      {/* barra: seletor de visão + resumo */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex rounded-lg bg-surface-2 p-0.5 shadow-[inset_0_0_0_1px_var(--border-subtle)]" role="tablist" aria-label="Visualização">
          {VIEW_MODES.map((m) => {
            const M = VIEW_META[m];
            return (
              <Tip key={m} content={M.hint}>
                <button type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)} data-view={m}
                  className="relative z-10 flex h-7 items-center gap-1.5 rounded-md px-3 text-[12px] font-medium text-fg-secondary aria-selected:text-fg-strong">
                  {mode === m && <motion.span layoutId={`vm-${kind}`} className="absolute inset-0 -z-10 rounded-md bg-surface-3 shadow-[inset_0_0_0_1px_var(--border-strong)]" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
                  <M.icon className="size-3.5" />{M.label}
                </button>
              </Tip>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-fg-tertiary" aria-label="Resumo">
          <span><b className="text-fg-strong">{counts.rules}</b> regras</span><span><b className="text-fg-strong">{counts.chains}</b> chains</span>
          {counts.opaque > 0 && <Tip content={CHIP_HINT.OPAQUE!}><span><b className="text-alert">{counts.opaque}</b> opaque</span></Tip>}
          <span>{counts.v4} IPv4</span><span>{counts.v6} IPv6</span>{counts.inet > 0 && <span>{counts.inet} inet</span>}
        </div>
        <span className="flex-1" />
        <NewRuleMenu selected={sel} />
      </div>

      {/* busca + filtros (sticky) */}
      <div className="sticky top-[var(--topbar-h)] z-[4] -mx-1 flex flex-col gap-1.5 bg-[color-mix(in_oklab,var(--canvas)_94%,transparent)] px-1 py-1 backdrop-blur">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative flex h-8 min-w-[260px] flex-1 items-center sm:max-w-[420px]">
            <Search className="pointer-events-none absolute left-2.5 size-3.5 text-fg-tertiary" />
            <input ref={searchRef} value={q} onChange={(e) => setParam({ q: e.target.value })} placeholder="IP, CIDR, porta, chain, tabela, interface, descrição, id… ( / )" aria-label="Buscar regras"
              className="h-8 w-full rounded-md border-0 bg-surface-2 pl-8 pr-7 font-mono text-[12px] text-fg-strong placeholder:font-sans placeholder:text-fg-tertiary shadow-[inset_0_0_0_1px_var(--border-subtle)] outline-none focus:shadow-[inset_0_0_0_1px_var(--focus-ring)]" />
            {q && <button type="button" onClick={() => setParam({ q: null })} aria-label="Limpar busca" className="absolute right-2 text-fg-tertiary hover:text-fg"><X className="size-3.5" /></button>}
          </label>
          {mode !== 'flow' && (
            <select aria-label="Chain" value={chainSel} onChange={(e) => setParam({ chain: e.target.value })} className="h-8 max-w-[260px] rounded-md border-0 bg-surface-2 px-2 font-mono text-[11.5px] text-fg shadow-[inset_0_0_0_1px_var(--border-subtle)]">
              <option value="all">Todas as chains</option>
              {baseHooks.map((h) => <option key={h} value={`hook:${h}`}>{h.toUpperCase()} (todas as base chains)</option>)}
              {chains.map((c) => <option key={c.rank} value={String(c.rank)}>{c.family} {c.table} / {c.chain}</option>)}
            </select>
          )}
          {mode === 'list' && (
            <Tip content="A ordem real de avaliação está nas visões Por Chain e Fluxo.">
              <button type="button" onClick={() => setMode('chain')} className="flex h-8 items-center gap-1.5 rounded-md bg-surface-2 px-2.5 text-[12px] text-fg-secondary shadow-[inset_0_0_0_1px_var(--border-subtle)] hover:text-fg">
                <ArrowDownUp className="size-3.5" /> Ordem de avaliação
              </button>
            </Tip>
          )}
        </div>
        {mode !== 'flow' && (
          <div className="flex flex-wrap items-center gap-1" aria-label="Filtros rápidos">
            {CHIP_GROUPS.map((g, gi) => (
              <span key={gi} className="flex flex-wrap items-center gap-1">
                {gi > 0 && <span className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]" />}
                {g.map((c) => {
                  const btn = (
                    <button key={c} type="button" aria-pressed={chips.has(c)} onClick={() => toggleChip(c)}
                      className={cn('h-6 rounded-md px-2 font-mono text-[10.5px] font-semibold tracking-wide transition-colors',
                        chips.has(c) ? 'bg-accent text-[var(--fg-on-accent)]' : 'bg-surface-2 text-fg-secondary shadow-[inset_0_0_0_1px_var(--border-subtle)] hover:text-fg')}>
                      {CHIP_LABEL[c]}
                    </button>
                  );
                  return CHIP_HINT[c] ? <Tip key={c} content={CHIP_HINT[c]!}>{btn}</Tip> : btn;
                })}
              </span>
            ))}
          </div>
        )}
        {mode !== 'flow' && ifaces.length > 0 && (
          <div className="flex items-center gap-0.5 overflow-x-auto border-b border-subtle" role="tablist" aria-label="Filtrar por interface">
            {['all', ...ifaces].map((i) => (
              <button key={i} role="tab" aria-selected={iface === i} type="button" onClick={() => setParam({ if: i })}
                className="relative h-7 shrink-0 px-2.5 font-mono text-[11.5px] text-fg-secondary aria-selected:text-fg-strong hover:text-fg">
                {i === 'all' ? 'All' : i}
                {iface === i && <motion.span layoutId={`if-${kind}`} className="absolute inset-x-1 -bottom-px h-0.5 rounded bg-accent" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
              </button>
            ))}
          </div>
        )}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={mode} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.14 }}>
          {mode === 'list' && (
            <ListView rules={filtered} total={rulesOfKind.length} idx={idx} kind={kind} title={title} selId={selId} onOpen={setSelId} onChain={goChain}
              sortKey={sortKey} sortDir={sortDir} onSort={(k) => setParam(k === sortKey ? { dir: sortDir === -1 ? 'asc' : 'desc' } : { sort: k === 'index' ? null : k, dir: k === 'index' ? 'asc' : 'desc' })}
              onResetSort={() => setParam({ sort: null, dir: null })} />
          )}
          {mode === 'chain' && (
            <ChainView chains={chains} filtered={filtered} anyFilter={!!q || chips.size > 0 || iface !== 'all' || chainSel !== 'all'} total={rulesOfKind.length} kind={kind}
              selId={selId} onOpen={setSelId} focusChain={focusChain} onFocused={() => setFocusChain(null)} onJump={goChain} title={title} />
          )}
          {mode === 'flow' && <FlowView view={view} kind={kind} onOpen={setSelId} />}
        </motion.div>
      </AnimatePresence>
      <RuleDrawer rule={sel} view={view} idx={idx} onClose={() => setSelId(null)} onJump={(r) => setSelId(r.id)} onChain={(k) => { setSelId(null); goChain(k); }} />
    </div>
  );
}

/* ================================================================== LISTA */
const LIST_COLS = '18px 36px 124px minmax(170px,1.3fr) 58px minmax(96px,0.9fr) minmax(96px,0.9fr) 68px 74px 74px 76px 70px 84px minmax(120px,1fr)';
function ListView({ rules, total, idx, kind, title, selId, onOpen, onChain, sortKey, sortDir, onSort, onResetSort }: {
  rules: FwRule[]; total: number; idx: Map<string, number>; kind: FwKind; title: string; selId: string | null; onOpen: (id: string) => void; onChain: (k: string) => void;
  sortKey: SortKey; sortDir: 1 | -1; onSort: (k: SortKey) => void; onResetSort: () => void;
}) {
  const rows = useMemo(() => (sortKey === 'index' ? [...rules].sort((a, b) => (idx.get(a.id) ?? 0) - (idx.get(b.id) ?? 0)) : sortRules(rules, sortKey, sortDir, idx)), [rules, sortKey, sortDir, idx]);
  const scroller = useRef<HTMLDivElement>(null);
  const v = useVirtualizer({ count: rows.length, getScrollElement: () => scroller.current, estimateSize: () => 30, overscan: 20 });
  const sorted = sortKey !== 'index';
  const H = ({ k, children, right, tip }: { k?: SortKey; children: ReactNode; right?: boolean; tip?: string }) => {
    const inner = (
      <span className={cn('flex items-center gap-0.5 truncate', right && 'justify-end')}>
        {children}{k && sorted && sortKey === k && (sortDir === -1 ? <ArrowDown className="size-3" /> : <ArrowUp className="size-3" />)}
      </span>
    );
    const el = k ? <button type="button" role="columnheader" onClick={() => onSort(k)} className={cn('min-w-0 text-left uppercase hover:text-fg', sortKey === k && 'text-fg-strong')}>{inner}</button> : <span role="columnheader">{inner}</span>;
    return tip ? <Tip content={tip}>{el}</Tip> : el;
  };
  return (
    <div className="space-y-1.5">
      <AnimatePresence initial={false}>
        {sorted ? (
          <motion.div key="s" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} role="status"
            className="flex items-center gap-2 overflow-hidden rounded-md px-3 py-1.5 text-[12px] text-alert" style={{ background: 'var(--alert-bg)' }}>
            <ArrowDownUp className="size-3.5" /> Visualização ordenada — esta ordem NÃO representa a sequência de avaliação.
            <span className="flex-1" /><button type="button" onClick={onResetSort} className="font-medium underline-offset-2 hover:underline">voltar ao índice</button>
          </motion.div>
        ) : (
          <motion.div key="n" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-center gap-2 font-mono text-[10.5px] text-fg-tertiary">
            <Tip content={ORDER_NOTE_TIP}><span className="flex items-center gap-1.5"><Info className="size-3" />{ORDER_NOTE}</span></Tip>
            <span className="flex-1" /><span>{num(rules.length)} de {num(total)} · {title}</span>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="min-h-0 overflow-hidden rounded-[10px] bg-surface-1 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
        <div ref={scroller} className="relative h-[calc(100vh-360px)] min-h-[360px] overflow-auto" data-testid="rules-list">
          <div style={{ minWidth: 1100 }}>
            <div className="sticky top-0 z-10 grid h-8 items-center gap-2 border-b border-subtle bg-surface-2 px-2 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-tertiary" style={{ gridTemplateColumns: LIST_COLS }} role="row">
              <span />
              <H k="index" right tip={IDX_TIP}>#</H><H k="action">Ação</H><H k="chain">Chain</H><H k="proto">Proto</H><H k="src">Origem</H><H>Destino</H><H>Dport</H>
              <H>In</H><H>Out</H><H k="hits" right>Hits</H><H right>Bytes</H><H k="last_hit" tip="Último ciclo do coletor (60 s) em que o contador aumentou. N/A = sem contador ou ainda sem aumento observado.">Últ. hit</H><H>Descrição</H>
            </div>
            {rows.length === 0 ? <EmptyRules any={total > 0} kind={kind} /> : (
              <div style={{ height: v.getTotalSize(), position: 'relative' }}>
                {v.getVirtualItems().map((vi) => {
                  const r = rows[vi.index];
                  return (
                    <div key={r.id} style={{ position: 'absolute', top: 0, left: 0, right: 0, transform: `translateY(${vi.start}px)`, height: vi.size }}>
                      <ListRow r={r} i={idx.get(r.id) ?? 0} selected={selId === r.id} onOpen={() => onOpen(r.id)} onChain={onChain} />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function Cell({ children, mono = true, className, title }: { children: ReactNode; mono?: boolean; className?: string; title?: string }) {
  return <span title={title} className={cn('truncate', mono && 'font-mono', className)}>{children}</span>;
}
const na = <span className="text-fg-tertiary">N/A</span>;

function ListRow({ r, i, selected, onOpen, onChain }: { r: FwRule; i: number; selected: boolean; onOpen: () => void; onChain: (k: string) => void }) {
  const opaque = r.status === 'OPAQUE_UNMANAGED';
  const deny = r.action === 'DROP' || r.action === 'REJECT';
  const hit = ago(r.last_hit);
  return (
    <div role="row" tabIndex={0} onClick={onOpen} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen())} aria-selected={selected} data-rule-id={r.id}
      className="grid h-[30px] cursor-pointer items-center gap-2 border-b border-[color-mix(in_oklab,var(--border-subtle)_60%,transparent)] px-2 text-[12px] text-fg outline-none hover:bg-[var(--hover)] focus-visible:bg-[var(--active)] aria-selected:bg-[var(--active)]"
      style={{ gridTemplateColumns: LIST_COLS, boxShadow: deny ? 'inset 2px 0 0 var(--drop-line)' : opaque ? 'inset 2px 0 0 var(--alert-line)' : undefined }}>
      <Tip content="Para mover regras, use a visão Por Chain (somente no candidato). Arrastar entre chains na Lista mudaria a semântica."><span className="cursor-not-allowed text-fg-tertiary opacity-40" aria-label="Arrastar (bloqueado na Lista)"><GripVertical className="size-3.5" /></span></Tip>
      <Cell className="text-right text-fg-tertiary">{i}</Cell>
      <span className="flex min-w-0 items-center gap-1"><ActionBadge rule={r} compact />{opaque && <Tip content={`OPAQUE: ${r.unsupported.join('; ')}`}><span className="font-mono text-[9.5px] font-bold text-alert">OPQ</span></Tip>}</span>
      <Tip content={`${r.family} ${r.table} / ${r.chain}${r.hook ? ` · hook ${r.hook}` : ' · chain regular'} · ORD ${r.order}`}>
        <button type="button" onClick={(e) => { e.stopPropagation(); onChain(`${r.family}/${r.table}/${r.chain}`); }} className="min-w-0 truncate text-left font-mono text-fg-strong hover:text-info">
          {r.chain}<span className="text-fg-tertiary"> {r.table !== r.chain ? `· ${r.table}` : ''}{r.family !== 'ip' ? ` · ${famLabel(r.family)}` : ''}</span>
        </button>
      </Tip>
      <Cell className="uppercase text-fg-secondary">{r.proto ?? 'any'}</Cell>
      <Cell title={fmtList(r.src)}>{fmtList(r.src)}</Cell>
      <Cell title={fmtList(r.dst)}>{r.nat ? <span className="text-inspect">→ {r.nat.to_addr ?? (r.nat.type === 'MASQUERADE' ? 'IP da saída' : 'firewall')}{r.nat.to_port ? `:${r.nat.to_port}` : ''}</span> : fmtList(r.dst)}</Cell>
      <Cell>{r.dport.join(',') || '*'}</Cell>
      <Cell className="text-fg-secondary" title={r.iif.join(' ')}>{r.iif.join(' ') || '*'}</Cell>
      <Cell className="text-fg-secondary" title={r.oif.join(' ')}>{r.oif.join(' ') || '*'}</Cell>
      <Cell className="text-right tnum">{r.counter_present ? num(r.packets) : na}</Cell>
      <Cell className="text-right tnum text-fg-secondary">{r.counter_present ? bytes(r.bytes) : na}</Cell>
      <Cell className={cn('pl-2 text-[11px]', r.usage === 'UNUSED' ? 'text-alert' : 'text-fg-secondary')} title={r.usage === 'UNUSED' ? 'Sem aumento do contador por ≥ 24 h observadas' : undefined}>
        {hit ?? (r.usage === 'UNUSED' ? 'sem uso 24h+' : na)}
      </Cell>
      <Cell mono={false} className="text-fg-secondary" title={r.comment ?? ''}>{r.comment ?? <span className="text-fg-tertiary">—</span>}</Cell>
    </div>
  );
}

/* ================================================================== POR CHAIN (canônica) */
const CHAIN_COLS = '20px 40px 34px 120px 58px minmax(110px,1.1fr) 52px minmax(110px,1.1fr) 76px 92px 84px 104px 74px 74px minmax(120px,1fr)';
type CRow = { type: 'chain'; chain: FwChain; count: number } | { type: 'rule'; rule: FwRule };

function ChainView({ chains, filtered, anyFilter, total, kind, selId, onOpen, focusChain, onFocused, onJump, title }: {
  chains: FwChain[]; filtered: FwRule[]; anyFilter: boolean; total: number; kind: FwKind; selId: string | null; onOpen: (id: string) => void;
  focusChain: string | null; onFocused: () => void; onJump: (k: string) => void; title: string;
}) {
  const COLL_KEY = `fwc/rules/collapsed/${kind}`;
  const [collapsed, setCollapsed] = useState<Set<string>>(() => { try { return new Set(JSON.parse(localStorage.getItem(COLL_KEY) ?? '[]')); } catch { return new Set(); } });
  useEffect(() => { try { localStorage.setItem(COLL_KEY, JSON.stringify([...collapsed])); } catch { /* ok */ } }, [collapsed, COLL_KEY]);
  const nat = kind === 'nat';
  const rows: CRow[] = useMemo(() => {
    const out: CRow[] = [];
    for (const ch of chains) {
      const rs = filtered.filter((r) => r.chain_rank === ch.rank).sort((a, b) => a.order - b.order);
      if (!rs.length && anyFilter) continue;
      out.push({ type: 'chain', chain: ch, count: rs.length });
      if (!collapsed.has(chainKey(ch))) rs.forEach((rule) => out.push({ type: 'rule', rule }));
    }
    return out;
  }, [chains, filtered, collapsed, anyFilter]);
  const scroller = useRef<HTMLDivElement>(null);
  const v = useVirtualizer({ count: rows.length, getScrollElement: () => scroller.current, estimateSize: (i) => (rows[i].type === 'chain' ? 36 : 30), overscan: 16 });
  const [flash, setFlash] = useState<string | null>(null);
  useEffect(() => {
    if (!focusChain) return;
    setCollapsed((s) => { if (!s.has(focusChain)) return s; const n = new Set(s); n.delete(focusChain); return n; });
    const i = rows.findIndex((r) => r.type === 'chain' && chainKey(r.chain) === focusChain);
    if (i >= 0) { v.scrollToIndex(i, { align: 'start' }); setFlash(focusChain); setTimeout(() => setFlash(null), 1400); onFocused(); }
  }, [focusChain, rows, v, onFocused]);
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.1em] text-fg-tertiary">
        <ArrowDownUp className="size-3" /><span>{title}: base chains por hook e prioridade · ORD = ordem real dentro da chain</span>
        <span className="flex-1" /><span className="normal-case tracking-normal">{num(filtered.length)} de {num(total)} regras</span>
      </div>
      <div className="min-h-0 overflow-hidden rounded-[10px] bg-surface-1 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
        <div ref={scroller} className="relative h-[calc(100vh-360px)] min-h-[360px] overflow-auto" data-testid="rules-chain">
          <div style={{ minWidth: 1180 }}>
            <div className="sticky top-0 z-10 grid h-8 items-center gap-2 border-b border-subtle bg-surface-2 px-2 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-tertiary" style={{ gridTemplateColumns: CHAIN_COLS }} role="row">
              {(nat ? ['', 'ORD', 'On', 'Tipo', 'Proto', 'Origem', 'Sport', 'Destino', 'Porta', 'In', 'Out', 'Tradução', 'Pacotes', 'Bytes', 'Descrição']
                : ['', 'ORD', 'On', 'Ação', 'Proto', 'Origem', 'Sport', 'Destino', 'Dport', 'In', 'Out', 'Estado', 'Pacotes', 'Bytes', 'Descrição']).map((x, i) => (
                x === 'ORD' ? <Tip key={i} content={ORD_TIP}><span role="columnheader" className="text-right">ORD</span></Tip>
                  : <span key={i} role="columnheader" className={cn('truncate', (x === 'Pacotes' || x === 'Bytes') && 'text-right')}>{x}</span>
              ))}
            </div>
            {rows.length === 0 ? <EmptyRules any={total > 0} kind={kind} /> : (
              <div style={{ height: v.getTotalSize(), position: 'relative' }}>
                {v.getVirtualItems().map((vi) => {
                  const row = rows[vi.index];
                  return (
                    <div key={vi.key} style={{ position: 'absolute', top: 0, left: 0, right: 0, transform: `translateY(${vi.start}px)`, height: vi.size }}>
                      {row.type === 'chain' ? (
                        <ChainHeader chain={row.chain} count={row.count} collapsed={collapsed.has(chainKey(row.chain))} flash={flash === chainKey(row.chain)}
                          onToggle={() => setCollapsed((s) => { const n = new Set(s); const k = chainKey(row.chain); if (n.has(k)) n.delete(k); else n.add(k); return n; })} />
                      ) : (
                        <ChainRuleRow r={row.rule} nat={nat} selected={selId === row.rule.id} onOpen={() => onOpen(row.rule.id)} onJump={onJump} />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ChainHeader({ chain, count, collapsed, flash, onToggle }: { chain: FwChain; count: number; collapsed: boolean; flash: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} aria-expanded={!collapsed} data-chain={chainKey(chain)}
      className={cn('flex h-[36px] w-full items-center gap-2 border-b border-subtle px-2 text-left transition-colors duration-500 hover:bg-surface-2', flash ? 'bg-[var(--active)]' : 'bg-[color-mix(in_oklab,var(--surface-2)_70%,transparent)]')}>
      <motion.span animate={{ rotate: collapsed ? 0 : 90 }} transition={{ duration: 0.15 }}><ChevronRight className="size-3.5 text-fg-tertiary" /></motion.span>
      <span className="font-mono text-[12px] font-semibold text-fg-strong">{chain.family} {chain.table} <span className="text-fg-tertiary">/</span> {chain.chain}</span>
      {chain.hook ? (
        <span className="font-mono text-[10.5px] text-fg-secondary">base · hook {chain.hook} · prio {chain.prio ?? '?'} · {chain.type}</span>
      ) : (
        <span className="font-mono text-[10.5px] text-fg-tertiary">chain regular (sem policy) · alvo de {chain.referenced_by.length} jump/goto</span>
      )}
      {chain.policy && <SemBadge sem={chain.policy === 'drop' ? 'drop' : 'allow'}>policy {chain.policy}</SemBadge>}
      <span className="flex-1" />
      <Tip content={`Origem inferida: ${chain.manager}`}><span className="font-mono text-[10.5px] text-fg-tertiary">source: {managerShort(chain.manager)}</span></Tip>
      <span className="rounded bg-surface-3 px-1.5 font-mono text-[10.5px] text-fg-secondary">{count} regra{count === 1 ? '' : 's'}</span>
    </button>
  );
}

function ChainRuleRow({ r, nat, selected, onOpen, onJump }: { r: FwRule; nat: boolean; selected: boolean; onOpen: () => void; onJump: (k: string) => void }) {
  const opaque = r.status === 'OPAQUE_UNMANAGED';
  const deny = r.action === 'DROP' || r.action === 'REJECT';
  const jump = (r.action === 'JUMP' || r.action === 'GOTO') && r.target;
  return (
    <div role="row" tabIndex={0} onClick={onOpen} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen())} aria-selected={selected} data-rule-id={r.id}
      className="grid h-[30px] cursor-pointer items-center gap-2 border-b border-[color-mix(in_oklab,var(--border-subtle)_60%,transparent)] px-2 text-[12px] text-fg outline-none hover:bg-[var(--hover)] focus-visible:bg-[var(--active)] aria-selected:bg-[var(--active)]"
      style={{ gridTemplateColumns: CHAIN_COLS, boxShadow: deny ? 'inset 2px 0 0 var(--drop-line)' : opaque ? 'inset 2px 0 0 var(--alert-line)' : undefined }}>
      <Tip content={`${OBSERVE_ONLY_TIP} Reordenar (dentro desta chain) só no candidato.`}><span className="cursor-not-allowed text-fg-tertiary opacity-50" aria-label="Arrastar (desabilitado)"><GripVertical className="size-3.5" /></span></Tip>
      <Cell className="text-right text-fg-secondary">{r.order}</Cell>
      <Tip content={OBSERVE_ONLY_TIP}>
        <span role="switch" aria-checked="true" aria-disabled="true" aria-label="Regra habilitada (somente leitura)" className="inline-flex h-3.5 w-6 cursor-not-allowed items-center rounded-full bg-[var(--allow-line)] p-0.5 opacity-70"><span className="ml-auto size-2.5 rounded-full bg-allow" /></span>
      </Tip>
      <span className="flex min-w-0 items-center gap-1">
        {jump ? (
          <button type="button" onClick={(e) => { e.stopPropagation(); onJump(`${r.family}/${r.table}/${r.target}`); }} className="flex min-w-0 items-center gap-1 hover:underline" title={`Ir para ${r.table}/${r.target}`}>
            <ActionBadge rule={r} compact />
          </button>
        ) : <ActionBadge rule={r} compact />}
        {opaque && <Tip content={`OPAQUE: ${r.unsupported.join('; ')}`}><span className="font-mono text-[9.5px] font-bold text-alert">OPQ</span></Tip>}
      </span>
      <Cell className="uppercase text-fg-secondary">{r.proto ?? 'any'}</Cell>
      <Cell title={fmtList(r.src)}>{fmtList(r.src)}</Cell>
      <Cell className="text-fg-secondary">{r.sport.join(',') || '*'}</Cell>
      <Cell title={fmtList(r.dst)}>{fmtList(r.dst)}</Cell>
      <Cell>{r.dport.join(',') || '*'}</Cell>
      <Cell className="text-fg-secondary" title={r.iif.join(' ')}>{r.iif.join(' ') || '*'}</Cell>
      <Cell className="text-fg-secondary" title={r.oif.join(' ')}>{r.oif.join(' ') || '*'}</Cell>
      {nat ? <Cell className="text-inspect">{r.nat ? `→ ${r.nat.to_addr ?? (r.nat.type === 'MASQUERADE' ? 'IP da saída' : 'firewall')}${r.nat.to_port ? `:${r.nat.to_port}` : ''}` : '—'}</Cell>
        : <Cell className="text-[10.5px] uppercase text-fg-secondary" title={r.ct_state.join(' ')}>{r.ct_state.join(' ') || '—'}</Cell>}
      <Cell className="text-right tnum">{r.counter_present ? num(r.packets) : na}</Cell>
      <Cell className="text-right tnum text-fg-secondary">{r.counter_present ? bytes(r.bytes) : na}</Cell>
      <Cell mono={false} className="text-fg-secondary" title={r.comment ?? ''}>{r.comment ?? <span className="text-fg-tertiary">—</span>}</Cell>
    </div>
  );
}

/* ================================================================== FLUXO */
const HOOKS_BY_KIND: Record<FwKind, string[]> = { filter: ['input', 'forward', 'output'], nat: ['prerouting', 'input', 'output', 'postrouting'], mangle: [...FLOW_HOOKS], raw: ['prerouting', 'output'] };
const VERDICT_SEM: Record<string, 'drop' | 'allow' | 'info' | 'unknown'> = { DROP: 'drop', ACCEPT: 'allow', RETURN: 'info', CONTINUE: 'unknown' };

function FlowView({ view, kind, onOpen }: { view: FirewallView; kind: FwKind; onOpen: (id: string) => void }) {
  const [sp, setSp] = useSearchParams();
  const hooks = HOOKS_BY_KIND[kind];
  const hook = hooks.includes(sp.get('hook') ?? '') ? (sp.get('hook') as string) : hooks[0];
  const fam = (sp.get('fam') === 'ip6' ? 'ip6' : 'ip') as 'ip' | 'ip6';
  const [showAll, setShowAll] = useState(false);
  const set = (k: string, v: string) => setSp((p) => { const n = new URLSearchParams(p); n.set(k, v); return n; }, { replace: true });
  const kindView = useMemo(() => ({ ...view, chains: view.chains.filter((c) => c.kind === kind || view.rules.some((r) => r.kind === kind && r.chain_rank === c.rank) || !c.hook) }), [view, kind]);
  const flow = useMemo(() => buildFlow(kindView, hook, fam, showAll), [kindView, hook, fam, showAll]);
  return (
    <div className="space-y-2" data-testid="rules-flow">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-md bg-surface-2 p-0.5 shadow-[inset_0_0_0_1px_var(--border-subtle)]" role="tablist" aria-label="Hook">
          {hooks.map((h) => <button key={h} type="button" role="tab" aria-selected={hook === h} onClick={() => set('hook', h)} className={cn('h-7 rounded px-2.5 font-mono text-[11.5px] uppercase', hook === h ? 'bg-surface-3 text-fg-strong' : 'text-fg-secondary')}>{h}</button>)}
        </div>
        <div className="flex rounded-md bg-surface-2 p-0.5 shadow-[inset_0_0_0_1px_var(--border-subtle)]" role="tablist" aria-label="Família">
          {(['ip', 'ip6'] as const).map((f) => <button key={f} type="button" role="tab" aria-selected={fam === f} onClick={() => set('fam', f)} className={cn('h-7 rounded px-2.5 font-mono text-[11.5px]', fam === f ? 'bg-surface-3 text-fg-strong' : 'text-fg-secondary')}>{famLabel(f)}</button>)}
        </div>
        <label className="flex items-center gap-1.5 text-[12px] text-fg-secondary"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> mostrar também regras não decisivas (log, mark, continue)</label>
        <span className="flex-1" />
        <span className="font-mono text-[10.5px] text-fg-tertiary">pacote {famLabel(fam)} · hook {hook}</span>
      </div>
      <p className="m-0 flex items-start gap-1.5 text-[12px] text-fg-secondary"><Info className="mt-0.5 size-3.5 shrink-0 text-fg-tertiary" />{flow.note} Interface e conteúdo do pacote decidem quais regras casam — para um pacote específico use “Por que passou?”.</p>
      {flow.chains.length === 0 ? (
        <div className="rounded-[10px] bg-surface-1 p-5 text-[12.5px] text-fg-secondary shadow-[inset_0_0_0_1px_var(--border-subtle)]">Nenhuma base chain {kind} no hook {hook} para {famLabel(fam)}.</div>
      ) : (
        <ol className="m-0 list-none space-y-2 p-0">
          <li className="flex items-center gap-2 font-mono text-[11.5px] text-fg-tertiary"><GitBranch className="size-3.5" /> pacote entra no hook <b className="text-fg-strong">{hook.toUpperCase()}</b></li>
          {flow.chains.map((c, i) => (
            <motion.li key={chainKey(c.chain)} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
              <FlowChainBox c={c} depth={0} onOpen={onOpen} />
              {i < flow.chains.length - 1 && (
                <div className="ml-5 flex flex-wrap items-center gap-1.5 py-1 font-mono text-[11px] text-fg-tertiary">
                  <ArrowDown className="size-3.5" /> se ACCEPT aqui, segue para a próxima base chain (prio {flow.chains[i + 1].chain.prio ?? '?'})
                  {(flow.chains[i + 1].chain.prio ?? 0) === (c.chain.prio ?? 0) && (
                    <Tip content="Base chains com a MESMA prioridade no mesmo hook: o kernel as executa na ordem em que foram registradas, que não é exposta pelo nftables. A ordem mostrada aqui (por tabela) é uma escolha de exibição.">
                      <span className="rounded px-1.5 text-alert" style={{ background: 'var(--alert-bg)' }}>mesma prioridade: ordem entre elas não garantida</span>
                    </Tip>
                  )}
                </div>
              )}
            </motion.li>
          ))}
        </ol>
      )}
    </div>
  );
}

function FlowChainBox({ c, depth, onOpen }: { c: FlowChain; depth: number; onOpen: (id: string) => void }) {
  return (
    <div className={cn('rounded-[10px] bg-surface-1 shadow-[inset_0_0_0_1px_var(--border-subtle)]', depth > 0 && 'bg-surface-2')}>
      <header className="flex flex-wrap items-center gap-2 border-b border-subtle px-3 py-1.5">
        <span className="font-mono text-[12px] font-semibold text-fg-strong">{c.chain.family} {c.chain.table} / {c.chain.chain}</span>
        {c.base ? <span className="font-mono text-[10.5px] text-fg-secondary">base · prio {c.chain.prio ?? '?'}</span> : <span className="font-mono text-[10.5px] text-fg-tertiary">chain regular</span>}
        {c.chain.policy && <SemBadge sem={c.chain.policy === 'drop' ? 'drop' : 'allow'}>policy {c.chain.policy}</SemBadge>}
        <span className="flex-1" />
        {c.hidden > 0 && <span className="font-mono text-[10.5px] text-fg-tertiary">{c.hidden} não decisiva(s) oculta(s)</span>}
        <span className="font-mono text-[10.5px] text-fg-tertiary">{managerShort(c.chain.manager)}</span>
      </header>
      <ol className="m-0 list-none space-y-0.5 p-1.5">
        {c.steps.map((s, i) => <FlowStepRow key={i} s={s} depth={depth} onOpen={onOpen} />)}
      </ol>
    </div>
  );
}

function FlowStepRow({ s, depth, onOpen }: { s: FlowStep; depth: number; onOpen: (id: string) => void }) {
  const [open, setOpen] = useState(depth < 1);
  if (s.type === 'end') {
    return <li className="flex items-center gap-2 px-2 py-1 text-[11.5px]"><CornerDownRight className="size-3.5 text-fg-tertiary" /><SemBadge sem={VERDICT_SEM[s.verdict]}>{s.verdict}</SemBadge><span className="text-fg-secondary">{s.text}</span></li>;
  }
  const r = s.rule;
  const line = (
    <button type="button" onClick={() => onOpen(r.id)} className="flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1 text-left font-mono text-[12px] hover:bg-[var(--hover)]">
      <Tip content={ORD_TIP}><span className="w-8 shrink-0 text-right text-fg-tertiary">{r.order}</span></Tip>
      <ActionBadge rule={r} compact />
      <span className="min-w-0 truncate text-fg">{[r.proto, r.src.length ? `de ${r.src.join(' ')}` : '', r.iif.length ? `in ${r.iif.join(' ')}` : '', r.dst.length ? `para ${r.dst.join(' ')}` : '', r.dport.length ? `:${r.dport.join(',')}` : '', r.oif.length ? `out ${r.oif.join(' ')}` : '', r.ct_state.length ? `ct ${r.ct_state.join(',')}` : ''].filter(Boolean).join(' ') || 'qualquer pacote'}</span>
      <span className="flex-1" />
      {r.comment && <span className="hidden max-w-[200px] truncate font-sans text-[11px] text-fg-tertiary md:inline">{r.comment}</span>}
      <span className="shrink-0 text-[11px] text-fg-tertiary">{r.counter_present ? `${num(r.packets)} pkt` : 'N/A'}</span>
    </button>
  );
  if (s.type === 'rule') return <li>{line}</li>;
  return (
    <li>
      <div className="flex items-center">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={open ? 'Recolher chain alvo' : 'Expandir chain alvo'} className="grid size-6 shrink-0 place-items-center rounded text-fg-tertiary hover:bg-[var(--hover)]">
          <motion.span animate={{ rotate: open ? 90 : 0 }}><ChevronRight className="size-3.5" /></motion.span>
        </button>
        <div className="min-w-0 flex-1">{line}</div>
      </div>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.16 }} className="overflow-hidden">
            <div className="ml-6 mt-1 border-l-2 pl-3" style={{ borderColor: s.goto ? 'var(--alert-line)' : 'var(--info)' }}>
              <p className="m-0 mb-1 font-mono text-[10.5px] text-fg-tertiary">{s.goto ? 'GOTO: entra na chain e NÃO volta' : 'JUMP: entra na chain; ao fim ou em RETURN volta para a próxima regra acima'}</p>
              {s.target ? <FlowChainBox c={s.target} depth={depth + 1} onOpen={onOpen} />
                : <p className="m-0 text-[12px] text-alert">{s.cycle ? 'Ciclo/profundidade máxima: expansão interrompida.' : `Chain alvo não encontrada: ${s.missing}`}</p>}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </li>
  );
}

/* ================================================================== comuns */
function PolicyStrip({ view }: { view: FirewallView }) {
  return (
    <div className="grid gap-px overflow-hidden rounded-[10px] bg-[var(--border-subtle)] shadow-[inset_0_0_0_1px_var(--border-subtle)] sm:grid-cols-3">
      {view.policies.map((p) => {
        const drop = p.effective === 'DROP';
        return (
          <Tip key={p.hook} content={p.implicit ? 'Nenhuma base chain de filtro neste hook: o kernel aceita (implícito).'
            : p.chains.map((c) => `${c.family} ${c.table}/${c.chain} prio ${c.prio ?? '?'}: ${(c.policy ?? 'accept').toUpperCase()} (${managerShort(c.manager)})`).join(' · ')}>
            <div className="flex items-center gap-3 bg-surface-1 px-3 py-2">
              <span className="font-mono text-[11px] font-semibold uppercase tracking-[0.1em] text-fg-tertiary">{p.hook}</span>
              <SemBadge sem={drop ? 'drop' : 'allow'}>{drop ? 'default drop' : 'default accept'}</SemBadge>
              <span className="truncate text-[11.5px] text-fg-secondary">{p.implicit ? 'implícito (sem chain de filtro)' : `${p.chains.length} base chain(s) · ${p.chains.filter((c) => c.policy === 'drop').map((c) => c.table).join(', ') || 'todas accept'}`}</span>
            </div>
          </Tip>
        );
      })}
    </div>
  );
}

function EmptyRules({ any, kind }: { any: boolean; kind: FwKind }) {
  return (
    <div className="flex items-start gap-3 p-6">
      <Info className="mt-0.5 size-5 text-fg-tertiary" />
      <div>
        <div className="text-[13px] font-medium text-fg-strong">{any ? 'Nenhuma regra corresponde aos filtros' : `Nenhuma regra ${kind} no ruleset observado`}</div>
        <div className="text-[12px] text-fg-secondary">{any ? 'A busca e os filtros apenas escondem linhas; a ordem de avaliação permanece a mesma.' : 'O host não possui regras deste tipo no snapshot atual do nftables.'}</div>
        <div className="mt-0.5 text-[12px] text-fg-tertiary">{any ? 'Limpe a busca ou os filtros para ver todas.' : 'Nada a configurar aqui enquanto o firewall não usar este recurso.'}</div>
      </div>
    </div>
  );
}

function NewRuleMenu({ selected }: { selected: FwRule | null }) {
  const nav = useNavigate();
  const why = selected ? 'Importar regra observada para o candidato ainda não é suportado (o modelo candidato usa zonas/objetos).' : 'Selecione uma regra na tabela.';
  return (
    <RDropdown.Root>
      <RDropdown.Trigger className="flex h-8 items-center gap-1.5 rounded-md bg-accent px-3 text-[12.5px] font-medium text-[var(--fg-on-accent)] hover:bg-[var(--accent-hover)]">
        <Plus className="size-3.5" strokeWidth={2.5} /> Nova regra <ChevronDown className="size-3" />
      </RDropdown.Trigger>
      <RDropdown.Portal>
        <RDropdown.Content align="end" sideOffset={6} className="z-[80] w-72 rounded-lg border border-strong bg-surface-2 p-1 text-[12.5px] shadow-[var(--shadow-float)]">
          <RDropdown.Item onSelect={() => nav('/firewall/candidato?novo=1')} className="flex cursor-pointer flex-col rounded px-2 py-1.5 outline-none data-[highlighted]:bg-[var(--hover)]">
            <span className="text-fg-strong">Nova regra <kbd className="ml-1 rounded bg-surface-3 px-1 font-mono text-[10px]">N</kbd></span>
            <span className="text-[11px] text-fg-tertiary">Cria no CANDIDATO. Aplicar continua bloqueado (OBSERVE ONLY).</span>
          </RDropdown.Item>
          {['Duplicar selecionada', 'Inserir antes', 'Inserir depois', 'Mover para chain…'].map((l) => (
            <RDropdown.Item key={l} disabled className="flex flex-col rounded px-2 py-1.5 text-fg-tertiary outline-none"><span>{l}</span><span className="text-[11px]">{why}</span></RDropdown.Item>
          ))}
        </RDropdown.Content>
      </RDropdown.Portal>
    </RDropdown.Root>
  );
}

/* ================================================================== drawer único (3 visões) */
type DTab = 'resumo' | 'od' | 'counters' | 'aval' | 'raw' | 'adv';
const DTABS: { id: DTab; label: string }[] = [{ id: 'resumo', label: 'Resumo' }, { id: 'od', label: 'Origem/Destino' }, { id: 'counters', label: 'Contadores' }, { id: 'aval', label: 'Avaliação' }, { id: 'raw', label: 'Raw' }, { id: 'adv', label: 'Avançado' }];

function RuleDrawer({ rule, view, idx, onClose, onJump, onChain }: { rule: FwRule | null; view: FirewallView; idx: Map<string, number>; onClose: () => void; onJump: (r: FwRule) => void; onChain: (k: string) => void }) {
  const [tab, setTab] = useState<DTab>('resumo');
  const targetChain = rule?.target ? view.chains.find((c) => c.family === rule.family && c.table === rule.table && c.chain === rule.target) : null;
  const chain = rule ? view.chains.find((c) => c.rank === rule.chain_rank) : null;
  const callers = rule && !rule.base_chain ? view.rules.filter((r) => r.target === rule.chain && r.table === rule.table && r.family === rule.family) : [];
  return (
    <Dialog.Root open={!!rule} onOpenChange={(o) => !o && onClose()}>
      <AnimatePresence>
        {rule && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount><motion.div className="fixed inset-0 z-[60] bg-black/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} /></Dialog.Overlay>
            <Dialog.Content asChild forceMount aria-describedby={undefined}>
              <motion.aside className="fixed inset-y-0 right-0 z-[61] flex w-[min(640px,100vw)] flex-col border-l border-strong bg-surface-1 shadow-[var(--shadow-float)] outline-none"
                initial={{ x: 48, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 48, opacity: 0 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}>
                <header className="flex min-h-12 flex-wrap items-center gap-2 border-b border-subtle px-4 py-2">
                  <ActionBadge rule={rule} />
                  <Dialog.Title className="m-0 truncate font-mono text-[13px] font-semibold text-fg-strong">{rule.family} {rule.table} / {rule.chain} <span className="text-fg-tertiary">· ORD {rule.order}</span></Dialog.Title>
                  {rule.status === 'OPAQUE_UNMANAGED' && <SemBadge sem="alert">opaque</SemBadge>}
                  <SemBadge sem="info">OBSERVADO</SemBadge>
                  <span className="flex-1" />
                  <Dialog.Close className="grid size-7 place-items-center rounded-md text-fg-tertiary hover:bg-[var(--hover)] hover:text-fg" aria-label="Fechar (Esc)"><X className="size-4" /></Dialog.Close>
                </header>
                <nav className="flex gap-0.5 overflow-x-auto border-b border-subtle px-3" role="tablist">
                  {DTABS.map((t) => (
                    <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className="relative h-9 shrink-0 px-2.5 text-[12px] text-fg-secondary aria-selected:text-fg-strong">
                      {t.label}{tab === t.id && <motion.span layoutId="rd-tab" className="absolute inset-x-1.5 -bottom-px h-0.5 rounded bg-accent" />}
                    </button>
                  ))}
                </nav>
                <div className="flex-1 space-y-4 overflow-y-auto p-4 text-[12.5px]">
                  {tab === 'resumo' && (
                    <>
                      <Section title="Em palavras">
                        <p className="m-0 leading-relaxed text-fg">
                          {rule.hook ? <>No hook <b className="font-mono">{rule.hook}</b>, </> : <>Quando chamada por jump/goto, </>}
                          pacotes <b className="font-mono">{rule.proto ?? 'de qualquer protocolo'}</b>
                          {rule.src.length ? <> de <b className="font-mono">{rule.src.join(', ')}</b></> : null}
                          {rule.iif.length ? <> entrando por <b className="font-mono">{rule.iif.join(', ')}</b></> : null}
                          {rule.dst.length ? <> para <b className="font-mono">{rule.dst.join(', ')}</b></> : null}
                          {rule.dport.length ? <> porta <b className="font-mono">{rule.dport.join(', ')}</b></> : null}
                          {rule.oif.length ? <> saindo por <b className="font-mono">{rule.oif.join(', ')}</b></> : null}
                          {rule.ct_state.length ? <> no estado <b className="font-mono">{rule.ct_state.join(', ')}</b></> : null}
                          {' → '}<b>{rule.action}</b>{rule.target ? <> para <b className="font-mono">{rule.target}</b></> : null}
                          {rule.nat ? <> ({rule.nat.type} → <b className="font-mono">{rule.nat.to_addr ?? 'automático'}{rule.nat.to_port ? `:${rule.nat.to_port}` : ''}</b>)</> : null}.
                        </p>
                      </Section>
                      <div className="grid grid-cols-2 gap-3 font-mono text-[12px] sm:grid-cols-3">
                        <Kv k="Rule ID" v={rule.id} /><Kv k="Ação" v={rule.action} /><Kv k="Protocolo" v={rule.proto ?? 'any'} />
                        <Kv k="Portas" v={rule.dport.join(',') || '*'} /><Kv k="Interfaces" v={[rule.iif.length ? `in ${rule.iif.join(' ')}` : '', rule.oif.length ? `out ${rule.oif.join(' ')}` : ''].filter(Boolean).join(' · ') || '*'} />
                        <Kv k="# na lista" v={<Tip content={IDX_TIP}><span>{idx.get(rule.id) ?? '—'} (visual)</span></Tip>} />
                      </div>
                      <Section title="Descrição">{rule.comment ? <p className="m-0 text-fg">{rule.comment}</p> : <p className="m-0 text-fg-tertiary">Sem comentário no nftables.</p>}</Section>
                    </>
                  )}
                  {tab === 'od' && (
                    <div className="grid grid-cols-2 gap-3 font-mono text-[12px]">
                      <Kv k="Origem" v={fmtList(rule.src)} /><Kv k="Porta origem" v={rule.sport.join(',') || '*'} />
                      <Kv k="Destino" v={fmtList(rule.dst)} /><Kv k="Porta destino" v={rule.dport.join(',') || '*'} />
                      <Kv k="Entrada (iif)" v={rule.iif.join(' ') || '*'} /><Kv k="Saída (oif)" v={rule.oif.join(' ') || '*'} />
                      <Kv k="Estado (conntrack)" v={rule.ct_state.join(' ') || '—'} /><Kv k="Tradução (NAT)" v={rule.nat ? `${rule.nat.type} → ${rule.nat.to_addr ?? 'auto'}${rule.nat.to_port ? `:${rule.nat.to_port}` : ''}` : ['DNAT', 'SNAT', 'REDIRECT'].includes(rule.action) ? `${rule.action} → destino não exposto (alvo xt do iptables-nft; ver tela NAT)` : '—'} />
                      {rule.other.length > 0 && <div className="col-span-2"><Kv k="Outras condições" v={rule.other.join(' · ')} /></div>}
                    </div>
                  )}
                  {tab === 'counters' && (
                    rule.counter_present ? (
                      <div className="grid grid-cols-2 gap-3 font-mono">
                        <Kv k="Pacotes" v={num(rule.packets)} /><Kv k="Bytes" v={bytes(rule.bytes)} />
                        <Kv k="Último hit (aprox.)" v={rule.last_hit ? `${new Date(rule.last_hit * 1000).toLocaleString('pt-BR')} (${ago(rule.last_hit)})` : 'N/A — nenhum aumento observado ainda'} />
                        <Kv k="Uso" v={rule.usage === 'UNUSED' ? 'SEM USO por ≥ 24 h' : rule.usage === 'ACTIVE' ? 'ATIVA' : rule.usage === 'NOT_ENOUGH_DATA' ? `observando há ${Math.round((rule.observed_s ?? 0) / 60)} min (base insuficiente)` : 'N/A'} />
                        <p className="col-span-2 m-0 font-sans text-[11.5px] text-fg-tertiary">Contadores do kernel desde o último carregamento do ruleset. Último hit = ciclo do coletor (60 s) em que o contador aumentou.</p>
                      </div>
                    ) : <p className="m-0 text-fg-secondary">N/A: esta regra não tem <code>counter</code> no nftables, então não há contagem (não é zero).</p>
                  )}
                  {tab === 'aval' && (
                    <>
                      <div className="grid grid-cols-2 gap-3 font-mono text-[12px] sm:grid-cols-3">
                        <Kv k="Family" v={rule.family} /><Kv k="Table" v={rule.table} /><Kv k="Chain" v={rule.chain} />
                        <Kv k="Hook" v={rule.hook ?? '— (chain regular)'} /><Kv k="Prioridade" v={chain?.prio ?? '—'} /><Kv k="Policy da chain" v={chain?.policy ?? (rule.base_chain ? 'accept' : '— (regular: sem policy)')} />
                        <Kv k="ORD (posição local)" v={rule.order} /><Kv k="Tipo de chain" v={rule.base_chain ? 'base' : 'regular'} /><Kv k="Regras na chain" v={chain?.rules ?? '—'} />
                      </div>
                      <Section title="Caminho">
                        {targetChain && <button type="button" onClick={() => onChain(chainKey(targetChain))} className="flex items-center gap-1 text-info hover:underline"><ChevronRight className="size-3.5" /> {rule.action} → {targetChain.table}/{targetChain.chain} ({targetChain.rules} regras){rule.action === 'GOTO' ? ' — não volta' : ' — volta ao fim/RETURN'}</button>}
                        {callers.map((c) => <button key={c.id} type="button" onClick={() => onJump(c)} className="flex items-center gap-1 text-info hover:underline"><ChevronRight className="size-3.5" /> chamada por {c.chain} ORD {c.order} ({c.action})</button>)}
                        {!targetChain && !callers.length && <p className="m-0 text-fg-tertiary">{rule.base_chain ? 'Avaliada diretamente na base chain do hook.' : 'Chain regular sem chamadores observados.'}</p>}
                        <button type="button" onClick={() => onChain(`${rule.family}/${rule.table}/${rule.chain}`)} className="mt-1 flex items-center gap-1 text-[12px] text-fg-secondary hover:text-fg"><Rows3 className="size-3.5" /> ver esta chain na visão Por Chain</button>
                      </Section>
                    </>
                  )}
                  {tab === 'raw' && <pre className="m-0 max-h-[60vh] overflow-auto rounded-md bg-sunken p-2 font-mono text-[11.5px] leading-relaxed text-fg shadow-[inset_0_0_0_1px_var(--border-subtle)]">{rule.raw}</pre>}
                  {tab === 'adv' && (
                    <>
                      <div className="grid grid-cols-2 gap-3 font-mono text-[11.5px] sm:grid-cols-3">
                        <Kv k="Rule ID (estável)" v={rule.id} /><Kv k="nft handle" v={rule.handle ?? 'N/A'} /><Kv k="Confiança do parser" v={`${Math.round(rule.confidence * 100)}%`} />
                        <Kv k="Estado do parser" v={rule.status} /><Kv k="Origem (gerenciador)" v={rule.manager} /><Kv k="Dono da tabela" v={rule.owner} />
                      </div>
                      <p className="m-0 text-[11.5px] text-fg-tertiary">Evidência da origem: {rule.origin_evidence ?? `tabela ${rule.family} ${rule.table}`}.</p>
                      <p className="m-0 text-[11.5px] text-fg-tertiary">JUMP entra na chain alvo e volta (fim da chain ou RETURN); GOTO entra e não volta. Identidade = Rule ID (do handle do kernel) — nunca o # da lista nem o ORD.</p>
                      {rule.status === 'OPAQUE_UNMANAGED' && (
                        <div className="flex gap-2 rounded-md p-2" style={{ background: 'var(--alert-bg)' }}>
                          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-alert" />
                          <ul className="m-0 list-none space-y-0.5 p-0 font-mono text-[11.5px] text-fg">{rule.unsupported.map((u) => <li key={u}>{u}</li>)}</ul>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </motion.aside>
            </Dialog.Content>
          </Dialog.Portal>
        )}
      </AnimatePresence>
    </Dialog.Root>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <section><h3 className="mb-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-tertiary">{title}</h3>{children}</section>;
}
function Kv({ k, v }: { k: string; v: ReactNode }) {
  return <div className="min-w-0"><div className="text-[10px] uppercase tracking-wider text-fg-tertiary">{k}</div><div className="break-words text-fg-strong">{v}</div></div>;
}
