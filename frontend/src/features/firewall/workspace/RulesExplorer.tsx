/*
 * Firewall → Rules (também usado por Mangle/Raw/NAT via `kind`).
 * Ordem de avaliação é primeira classe: filtros e busca FILTRAM, nunca reordenam. "Ordenar por hits" é uma cópia
 * explicitamente sinalizada. Tabela densa virtualizada (milhares de regras). Inspeção em drawer, sem sair da tabela.
 */
import * as Dialog from '@radix-ui/react-dialog';
import * as RDropdown from '@radix-ui/react-dropdown-menu';
import { useVirtualizer } from '@tanstack/react-virtual';
import { ArrowDownUp, ChevronDown, ChevronRight, GripVertical, Info, Plus, Search, ShieldAlert, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import type { FirewallView, FwChain, FwKind, FwRule } from '../../../api/types';
import { bytes, num } from '../../../lib/format';
import { cn, SemBadge, Tip } from '../../../ui/primitives';
import { ActionBadge, fmtList, managerShort, OBSERVE_ONLY_TIP, ruleMatches } from './shared';

type Chip = 'ALLOW' | 'BLOCK' | 'TCP' | 'UDP' | 'ICMP' | 'ACTIVE' | 'UNUSED' | 'OPAQUE';
const CHIPS: Chip[] = ['ALLOW', 'BLOCK', 'TCP', 'UDP', 'ICMP', 'ACTIVE', 'UNUSED', 'OPAQUE'];
const chipTest: Record<Chip, (r: FwRule) => boolean> = {
  ALLOW: (r) => r.action === 'ALLOW',
  BLOCK: (r) => r.action === 'DROP' || r.action === 'REJECT',
  TCP: (r) => (r.proto ?? '').includes('tcp'),
  UDP: (r) => (r.proto ?? '').includes('udp'),
  ICMP: (r) => (r.proto ?? '').includes('icmp'),
  ACTIVE: (r) => r.counter_present && (r.packets ?? 0) > 0,
  UNUSED: (r) => r.counter_present && r.packets === 0,
  OPAQUE: (r) => r.status === 'OPAQUE_UNMANAGED',
};

const COLS_FILTER = '20px 34px 34px 120px 58px minmax(110px,1.1fr) 52px minmax(110px,1.1fr) 76px 92px 84px 104px 74px 74px minmax(120px,1fr)';
const COLS_NAT = '20px 34px 34px 120px 58px minmax(120px,1fr) minmax(120px,1fr) 64px minmax(150px,1.1fr) 92px 84px 74px 74px minmax(120px,1fr)';

type Row = { type: 'chain'; chain: FwChain; count: number } | { type: 'rule'; rule: FwRule };

export function RulesExplorer({ view, kind, title, initialQuery = '' }: { view: FirewallView; kind: FwKind; title: string; initialQuery?: string }) {
  const nav = useNavigate();
  const [q, setQ] = useState(initialQuery);
  const [chips, setChips] = useState<Set<Chip>>(new Set());
  const [chainSel, setChainSel] = useState<string>('all');
  const [iface, setIface] = useState<string>('all');
  const [sortHits, setSortHits] = useState(false);
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [sel, setSel] = useState<FwRule | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const chains = useMemo(() => view.chains.filter((c) => c.kind === kind || view.rules.some((r) => r.kind === kind && r.chain_rank === c.rank)), [view, kind]);
  const rulesOfKind = useMemo(() => view.rules.filter((r) => r.kind === kind), [view, kind]);
  const ifaces = useMemo(() => Array.from(new Set(rulesOfKind.flatMap((r) => [...r.iif, ...r.oif]).flatMap((x) => x.replace(/^!/, '').split(',')))).sort(), [rulesOfKind]);

  const filtered = useMemo(() => {
    return rulesOfKind.filter((r) => {
      if (chainSel !== 'all') {
        if (chainSel.startsWith('hook:') ? r.hook !== chainSel.slice(5) : String(r.chain_rank) !== chainSel) return false;
      }
      if (iface !== 'all' && ![...r.iif, ...r.oif].some((x) => x.replace(/^!/, '').split(',').includes(iface))) return false;
      for (const c of chips) if (!chipTest[c](r)) return false;
      return ruleMatches(r, q);
    });
  }, [rulesOfKind, chainSel, iface, chips, q]);

  const rows: Row[] = useMemo(() => {
    if (sortHits) {
      return [...filtered].sort((a, b) => (b.packets ?? -1) - (a.packets ?? -1)).map((rule) => ({ type: 'rule', rule }));
    }
    const out: Row[] = [];
    for (const ch of chains) {
      const rs = filtered.filter((r) => r.chain_rank === ch.rank);
      if (!rs.length && (q || chips.size || iface !== 'all' || chainSel !== 'all')) continue;
      out.push({ type: 'chain', chain: ch, count: rs.length });
      if (!collapsed.has(ch.rank)) rs.forEach((rule) => out.push({ type: 'rule', rule }));
    }
    return out;
  }, [filtered, chains, collapsed, sortHits, q, chips, iface, chainSel]);

  const scroller = useRef<HTMLDivElement>(null);
  const v = useVirtualizer({ count: rows.length, getScrollElement: () => scroller.current, estimateSize: (i) => (rows[i].type === 'chain' ? 34 : 30), overscan: 16 });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.key === '/') { e.preventDefault(); searchRef.current?.focus(); }
      if (e.key.toLowerCase() === 'n' && !e.ctrlKey && !e.metaKey) nav('/firewall/candidato?novo=1');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [nav]);

  const toggleChip = (c: Chip) => setChips((s) => { const n = new Set(s); if (n.has(c)) n.delete(c); else n.add(c); return n; });
  const isNat = kind === 'nat';
  const cols = isNat ? COLS_NAT : COLS_FILTER;
  const baseHooks = Array.from(new Set(chains.filter((c) => c.hook).map((c) => c.hook as string)));

  return (
    <div className="flex min-h-0 flex-col gap-2">
      {kind === 'filter' && <PolicyStrip view={view} />}

      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex h-8 min-w-[260px] flex-1 items-center sm:max-w-[420px]">
          <Search className="pointer-events-none absolute left-2.5 size-3.5 text-fg-tertiary" />
          <input
            ref={searchRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="IP, CIDR, porta, descrição, interface, #… ( / )"
            aria-label="Buscar regras"
            className="h-8 w-full rounded-md border-0 bg-surface-2 pl-8 pr-7 font-mono text-[12px] text-fg-strong placeholder:font-sans placeholder:text-fg-tertiary shadow-[inset_0_0_0_1px_var(--border-subtle)] outline-none focus:shadow-[inset_0_0_0_1px_var(--focus-ring)]"
          />
          {q && <button type="button" onClick={() => setQ('')} aria-label="Limpar busca" className="absolute right-2 text-fg-tertiary hover:text-fg"><X className="size-3.5" /></button>}
        </label>
        <select aria-label="Chain" value={chainSel} onChange={(e) => setChainSel(e.target.value)} className="h-8 max-w-[260px] rounded-md border-0 bg-surface-2 px-2 font-mono text-[11.5px] text-fg shadow-[inset_0_0_0_1px_var(--border-subtle)]">
          <option value="all">Todas as chains</option>
          {baseHooks.map((h) => <option key={h} value={`hook:${h}`}>{h.toUpperCase()} (todas as base chains)</option>)}
          {chains.map((c) => <option key={c.rank} value={String(c.rank)}>{c.family} {c.table} / {c.chain}</option>)}
        </select>
        <div className="flex flex-wrap items-center gap-1">
          {CHIPS.map((c) => (
            <button key={c} type="button" aria-pressed={chips.has(c)} onClick={() => toggleChip(c)}
              className={cn('h-7 rounded-md px-2 font-mono text-[10.5px] font-semibold tracking-wide transition-colors',
                chips.has(c) ? 'bg-accent text-[var(--fg-on-accent)]' : 'bg-surface-2 text-fg-secondary shadow-[inset_0_0_0_1px_var(--border-subtle)] hover:text-fg')}>
              {c}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <Tip content={sortHits ? 'Voltar para a ordem de avaliação do kernel' : 'Ver uma CÓPIA ordenada por pacotes (a ordem de avaliação não muda)'}>
          <button type="button" onClick={() => setSortHits((s) => !s)} aria-pressed={sortHits}
            className={cn('flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[12px]', sortHits ? 'bg-alert-bg text-alert' : 'bg-surface-2 text-fg-secondary shadow-[inset_0_0_0_1px_var(--border-subtle)] hover:text-fg')}
            style={sortHits ? { background: 'var(--alert-bg)' } : undefined}>
            <ArrowDownUp className="size-3.5" /> {sortHits ? 'Ordenado por hits' : 'Ordem de avaliação'}
          </button>
        </Tip>
        <NewRuleMenu selected={sel} />
      </div>

      {/* filtro por interface estilo pfSense (FILTRO, não duplica regras) */}
      {ifaces.length > 0 && (
        <div className="flex items-center gap-0.5 overflow-x-auto border-b border-subtle" role="tablist" aria-label="Filtrar por interface">
          {['all', ...ifaces].map((i) => (
            <button key={i} role="tab" aria-selected={iface === i} type="button" onClick={() => setIface(i)}
              className="relative h-8 shrink-0 px-2.5 font-mono text-[11.5px] text-fg-secondary aria-selected:text-fg-strong hover:text-fg">
              {i === 'all' ? 'All' : i}
              {iface === i && <motion.span layoutId={`if-${kind}`} className="absolute inset-x-1 -bottom-px h-0.5 rounded bg-accent" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
            </button>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.1em] text-fg-tertiary">
        <ArrowDownUp className="size-3" />
        {sortHits ? <span className="text-alert">Visualização ordenada — ordem de avaliação inalterada · arrastar desabilitado</span> : <span>{title}: avaliadas de cima para baixo · base chains por hook e prioridade</span>}
        <span className="flex-1" />
        <span className="normal-case tracking-normal">{num(filtered.length)} de {num(rulesOfKind.length)} regras</span>
      </div>

      {/* tabela */}
      <div className="min-h-0 overflow-hidden rounded-[10px] bg-surface-1 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
        <div ref={scroller} className="relative h-[calc(100vh-330px)] min-h-[360px] overflow-auto">
          <div style={{ minWidth: isNat ? 1120 : 1170 }}>
            <Header cols={cols} nat={isNat} />
            {rows.length === 0 ? (
              <EmptyRules any={rulesOfKind.length > 0} kind={kind} />
            ) : (
              <div style={{ height: v.getTotalSize(), position: 'relative' }}>
                {v.getVirtualItems().map((vi) => {
                  const row = rows[vi.index];
                  return (
                    <div key={vi.key} data-index={vi.index} style={{ position: 'absolute', top: 0, left: 0, right: 0, transform: `translateY(${vi.start}px)`, height: vi.size }}>
                      {row.type === 'chain' ? (
                        <ChainRow chain={row.chain} count={row.count} collapsed={collapsed.has(row.chain.rank)}
                          onToggle={() => setCollapsed((s) => { const n = new Set(s); if (n.has(row.chain.rank)) n.delete(row.chain.rank); else n.add(row.chain.rank); return n; })} />
                      ) : (
                        <RuleRow r={row.rule} cols={cols} nat={isNat} selected={sel?.id === row.rule.id} onOpen={() => setSel(row.rule)} />
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
      <RuleDrawer rule={sel} view={view} onClose={() => setSel(null)} onJump={(r) => setSel(r)} />
    </div>
  );
}

/* ------------------------------------------------------------------ políticas default efetivas */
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
              <span className="truncate text-[11.5px] text-fg-secondary">
                {p.implicit ? 'implícito (sem chain de filtro)' : `${p.chains.length} base chain(s) · ${p.chains.filter((c) => c.policy === 'drop').map((c) => c.table).join(', ') || 'todas accept'}`}
              </span>
            </div>
          </Tip>
        );
      })}
    </div>
  );
}

function Header({ cols, nat }: { cols: string; nat: boolean }) {
  const h = nat
    ? ['', '#', 'On', 'Tipo', 'Proto', 'Origem original', 'Destino original', 'Porta', 'Tradução', 'In', 'Out', 'Pacotes', 'Bytes', 'Descrição']
    : ['', '#', 'On', 'Ação', 'Proto', 'Origem', 'Sport', 'Destino', 'Dport', 'In', 'Out', 'Estado', 'Pacotes', 'Bytes', 'Descrição'];
  return (
    <div className="sticky top-0 z-10 grid h-8 items-center gap-2 border-b border-subtle bg-surface-2 px-2 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-tertiary" style={{ gridTemplateColumns: cols }} role="row">
      {h.map((x, i) => <span key={i} role="columnheader" className={cn('truncate', (x === 'Pacotes' || x === 'Bytes') && 'text-right')}>{x}</span>)}
    </div>
  );
}

function ChainRow({ chain, count, collapsed, onToggle }: { chain: FwChain; count: number; collapsed: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} aria-expanded={!collapsed}
      className="flex h-[34px] w-full items-center gap-2 border-b border-subtle bg-[color-mix(in_oklab,var(--surface-2)_70%,transparent)] px-2 text-left hover:bg-surface-2">
      <motion.span animate={{ rotate: collapsed ? 0 : 90 }} transition={{ duration: 0.15 }}><ChevronRight className="size-3.5 text-fg-tertiary" /></motion.span>
      <span className="font-mono text-[12px] font-semibold text-fg-strong">{chain.family} {chain.table} <span className="text-fg-tertiary">/</span> {chain.chain}</span>
      {chain.hook ? (
        <span className="font-mono text-[10.5px] text-fg-secondary">hook {chain.hook} · prio {chain.prio ?? '?'} · {chain.type}</span>
      ) : (
        <span className="font-mono text-[10.5px] text-fg-tertiary">chain regular · alvo de {chain.referenced_by.length} jump(s)</span>
      )}
      {chain.policy && <SemBadge sem={chain.policy === 'drop' ? 'drop' : 'allow'}>policy {chain.policy}</SemBadge>}
      <span className="flex-1" />
      <Tip content={`Origem inferida pelo padrão da tabela: ${chain.manager}`}><span className="font-mono text-[10.5px] text-fg-tertiary">{managerShort(chain.manager)}</span></Tip>
      <span className="rounded bg-surface-3 px-1.5 font-mono text-[10.5px] text-fg-secondary">{count}</span>
    </button>
  );
}

function Cell({ children, mono = true, className, title }: { children: ReactNode; mono?: boolean; className?: string; title?: string }) {
  return <span title={title} className={cn('truncate', mono && 'font-mono', className)}>{children}</span>;
}

function RuleRow({ r, cols, nat, selected, onOpen }: { r: FwRule; cols: string; nat: boolean; selected: boolean; onOpen: () => void }) {
  const opaque = r.status === 'OPAQUE_UNMANAGED';
  const deny = r.action === 'DROP' || r.action === 'REJECT';
  const na = <span className="text-fg-tertiary">N/A</span>;
  const pk = r.counter_present ? num(r.packets) : na;
  const by = r.counter_present ? bytes(r.bytes) : na;
  return (
    <div role="row" tabIndex={0} onClick={onOpen} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen())}
      aria-selected={selected}
      className={cn('grid h-[30px] cursor-pointer items-center gap-2 border-b border-[color-mix(in_oklab,var(--border-subtle)_60%,transparent)] px-2 text-[12px] text-fg outline-none transition-colors duration-[var(--dur-micro)] hover:bg-[var(--hover)] focus-visible:bg-[var(--active)] aria-selected:bg-[var(--active)]',
        opaque && 'opacity-90')}
      style={{ gridTemplateColumns: cols, boxShadow: deny ? 'inset 2px 0 0 var(--drop-line)' : opaque ? 'inset 2px 0 0 var(--alert-line)' : undefined }}>
      <Tip content={OBSERVE_ONLY_TIP}><span className="cursor-not-allowed text-fg-tertiary opacity-50" aria-label="Arrastar (desabilitado)"><GripVertical className="size-3.5" /></span></Tip>
      <Cell className="text-right text-fg-secondary">{r.order}</Cell>
      <Tip content={OBSERVE_ONLY_TIP}>
        <span role="switch" aria-checked="true" aria-disabled="true" aria-label="Regra habilitada (somente leitura)" className="inline-flex h-3.5 w-6 cursor-not-allowed items-center rounded-full bg-[var(--allow-line)] p-0.5 opacity-70">
          <span className="ml-auto size-2.5 rounded-full bg-allow" />
        </span>
      </Tip>
      <span className="flex min-w-0 items-center gap-1">
        <ActionBadge rule={r} compact />
        {opaque && <Tip content={`OPAQUE: ${r.unsupported.join('; ')}`}><span className="font-mono text-[9.5px] font-bold text-alert">OPQ</span></Tip>}
      </span>
      <Cell className="uppercase text-fg-secondary">{r.proto ?? 'any'}</Cell>
      {nat ? (
        <>
          <Cell title={fmtList(r.src)}>{fmtList(r.src)}{r.sport.length ? `:${r.sport.join(',')}` : ''}</Cell>
          <Cell title={fmtList(r.dst)}>{fmtList(r.dst)}</Cell>
          <Cell>{r.dport.join(',') || '*'}</Cell>
          <Cell className="text-inspect" title={r.nat ? `${r.nat.type} → ${r.nat.to_addr ?? '(iface)'}${r.nat.to_port ? `:${r.nat.to_port}` : ''}` : ''}>
            {r.nat ? <>→ {r.nat.to_addr ?? (r.nat.type === 'MASQUERADE' ? 'IP da saída' : r.nat.type === 'REDIRECT' ? 'firewall' : '?')}{r.nat.to_port ? `:${r.nat.to_port}` : ''}</> : '—'}
          </Cell>
        </>
      ) : (
        <>
          <Cell title={fmtList(r.src)}>{fmtList(r.src)}</Cell>
          <Cell className="text-fg-secondary">{r.sport.join(',') || '*'}</Cell>
          <Cell title={fmtList(r.dst)}>{fmtList(r.dst)}</Cell>
          <Cell>{r.dport.join(',') || '*'}</Cell>
        </>
      )}
      <Cell className="text-fg-secondary" title={r.iif.join(' ')}>{r.iif.join(' ') || '*'}</Cell>
      <Cell className="text-fg-secondary" title={r.oif.join(' ')}>{r.oif.join(' ') || '*'}</Cell>
      {!nat && <Cell className="text-[10.5px] uppercase text-fg-secondary" title={r.ct_state.join(' ')}>{r.ct_state.join(' ') || '—'}</Cell>}
      <Cell className="text-right tnum">{pk}</Cell>
      <Cell className="text-right tnum text-fg-secondary">{by}</Cell>
      <Cell mono={false} className="text-fg-secondary" title={r.comment ?? ''}>{r.comment ?? <span className="text-fg-tertiary">—</span>}</Cell>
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
        <div className="mt-0.5 text-[12px] text-fg-tertiary">{any ? 'Limpe a busca ou os chips para ver todas.' : 'Nada a configurar aqui enquanto o firewall não usar este recurso.'}</div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ + Nova regra */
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
            <span className="text-[11px] text-fg-tertiary">Cria no CANDIDATO. Nada é aplicado ao kernel.</span>
          </RDropdown.Item>
          {['Duplicar selecionada', 'Inserir antes', 'Inserir depois'].map((l) => (
            <RDropdown.Item key={l} disabled className="flex flex-col rounded px-2 py-1.5 text-fg-tertiary outline-none">
              <span>{l}</span><span className="text-[11px]">{why}</span>
            </RDropdown.Item>
          ))}
        </RDropdown.Content>
      </RDropdown.Portal>
    </RDropdown.Root>
  );
}

/* ------------------------------------------------------------------ drawer de inspeção */
function RuleDrawer({ rule, view, onClose, onJump }: { rule: FwRule | null; view: FirewallView; onClose: () => void; onJump: (r: FwRule) => void }) {
  const [adv, setAdv] = useState(false);
  const targetChain = rule?.target ? view.chains.find((c) => c.family === rule.family && c.table === rule.table && c.chain === rule.target) : null;
  const targetFirst = targetChain ? view.rules.find((r) => r.chain_rank === targetChain.rank) : null;
  const callers = rule && !rule.base_chain ? view.rules.filter((r) => r.target === rule.chain && r.table === rule.table && r.family === rule.family) : [];
  return (
    <Dialog.Root open={!!rule} onOpenChange={(o) => !o && onClose()}>
      <AnimatePresence>
        {rule && (
          <Dialog.Portal forceMount>
            <Dialog.Overlay asChild forceMount><motion.div className="fixed inset-0 z-[60] bg-black/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.15 }} /></Dialog.Overlay>
            <Dialog.Content asChild forceMount aria-describedby={undefined}>
              <motion.aside className="fixed inset-y-0 right-0 z-[61] flex w-[min(620px,100vw)] flex-col border-l border-strong bg-surface-1 shadow-[var(--shadow-float)] outline-none"
                initial={{ x: 48, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: 48, opacity: 0 }} transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}>
                <header className="flex min-h-12 flex-wrap items-center gap-2 border-b border-subtle px-4 py-2">
                  <span className="font-mono text-[12px] text-fg-tertiary">#{rule.order}</span>
                  <ActionBadge rule={rule} />
                  <Dialog.Title className="m-0 truncate font-mono text-[13px] font-semibold text-fg-strong">{rule.family} {rule.table} / {rule.chain}</Dialog.Title>
                  {rule.status === 'OPAQUE_UNMANAGED' && <SemBadge sem="alert">opaque</SemBadge>}
                  <span className="flex-1" />
                  <Dialog.Close className="grid size-7 place-items-center rounded-md text-fg-tertiary hover:bg-[var(--hover)] hover:text-fg" aria-label="Fechar"><X className="size-4" /></Dialog.Close>
                </header>
                <div className="flex-1 space-y-4 overflow-y-auto p-4 text-[12.5px]">
                  <Section title="Visão humana">
                    <p className="m-0 leading-relaxed text-fg">
                      {rule.hook ? <>No hook <b className="font-mono">{rule.hook}</b>, </> : <>Quando chamada por jump, </>}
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
                    {rule.ct_state.length > 0 && <p className="m-0 mt-1 text-[11.5px] text-fg-tertiary">Estado = conntrack (NEW, ESTABLISHED, RELATED, INVALID). Vale para UDP também como fluxo, mas UDP não tem estados TCP.</p>}
                  </Section>
                  <Section title="Contadores">
                    {rule.counter_present ? (
                      <div className="grid grid-cols-2 gap-3 font-mono">
                        <Kv k="Pacotes" v={num(rule.packets)} /><Kv k="Bytes" v={bytes(rule.bytes)} />
                      </div>
                    ) : <p className="m-0 text-fg-secondary">N/A: esta regra não tem <code>counter</code> no nftables, então não há contagem (não é zero).</p>}
                  </Section>
                  <Section title="Origem (gerenciador)">
                    <p className="m-0 text-fg">{rule.manager}</p>
                    <p className="m-0 text-[11.5px] text-fg-tertiary">Evidência: tabela <code>{rule.family} {rule.table}</code> corresponde ao padrão desse gerenciador. Atribuição por tabela, não por regra.</p>
                  </Section>
                  {(targetChain || callers.length > 0) && (
                    <Section title="Referências">
                      {targetChain && <button type="button" disabled={!targetFirst} onClick={() => targetFirst && onJump(targetFirst)} className="flex items-center gap-1 text-info hover:underline disabled:text-fg-tertiary">
                        <ChevronRight className="size-3.5" /> chain alvo {targetChain.table}/{targetChain.chain} ({targetChain.rules} regras)</button>}
                      {callers.map((c) => <button key={c.id} type="button" onClick={() => onJump(c)} className="flex items-center gap-1 text-info hover:underline"><ChevronRight className="size-3.5" /> chamada por {c.chain} #{c.order}</button>)}
                    </Section>
                  )}
                  {rule.status === 'OPAQUE_UNMANAGED' && (
                    <Section title="Por que OPAQUE">
                      <div className="flex gap-2 rounded-md p-2" style={{ background: 'var(--alert-bg)' }}>
                        <ShieldAlert className="mt-0.5 size-4 shrink-0 text-alert" />
                        <ul className="m-0 list-none space-y-0.5 p-0 font-mono text-[11.5px] text-fg">{rule.unsupported.map((u) => <li key={u}>{u}</li>)}</ul>
                      </div>
                      <p className="m-0 mt-1 text-[11.5px] text-fg-tertiary">Pode ser visualizada; não é editável semanticamente. A semântica não é inventada.</p>
                    </Section>
                  )}
                  {rule.other.length > 0 && <Section title="Outras condições"><ul className="m-0 list-none p-0 font-mono text-[11.5px]">{rule.other.map((o) => <li key={o}>{o}</li>)}</ul></Section>}
                  <div>
                    <button type="button" onClick={() => setAdv((a) => !a)} aria-expanded={adv} className="flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.1em] text-fg-tertiary hover:text-fg">
                      <motion.span animate={{ rotate: adv ? 90 : 0 }}><ChevronRight className="size-3.5" /></motion.span> Avançado
                    </button>
                    <AnimatePresence initial={false}>
                      {adv && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.18 }} className="overflow-hidden">
                          <div className="mt-2 grid grid-cols-3 gap-3 font-mono text-[11.5px]">
                            <Kv k="ID estável" v={rule.id} /><Kv k="Handle (kernel)" v={rule.handle ?? 'N/A'} /><Kv k="Confiança do parser" v={`${Math.round(rule.confidence * 100)}%`} />
                          </div>
                          <pre className="mt-2 max-h-56 overflow-auto rounded-md bg-sunken p-2 font-mono text-[11.5px] leading-relaxed text-fg shadow-[inset_0_0_0_1px_var(--border-subtle)]">{rule.raw}</pre>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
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
  return (
    <section>
      <h3 className="mb-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-fg-tertiary">{title}</h3>
      {children}
    </section>
  );
}
function Kv({ k, v }: { k: string; v: ReactNode }) {
  return <div className="min-w-0"><div className="text-[10px] uppercase tracking-wider text-fg-tertiary">{k}</div><div className="truncate text-fg-strong">{v}</div></div>;
}
