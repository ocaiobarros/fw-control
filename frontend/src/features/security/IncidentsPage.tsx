/*
 * Incidentes: drift deduplicado (o quê, quem, esperado?, antes/depois, ocorrências) + erros do coletor com status e explicação.
 * Mudanças esperadas (gerenciador dinâmico ativo) aparecem separadas e não viram incidente.
 */
import * as Dialog from '@radix-ui/react-dialog';
import { AlertOctagon, AlertTriangle, CheckCircle2, Flag, History, Info, X, type LucideIcon } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState, type ReactNode } from 'react';
import { useCollectorErrors, useDriftView } from '../../api/observed';
import type { CollectorErrorGroup, DriftGroup } from '../../api/types';
import { ErrorState } from '../../design-system';
import { ago, when } from '../../lib/format';
import { cn, SemBadge, Shimmer, StatusDot, Tip, type Sem } from '../../ui/primitives';
import { DiffView } from './incidents/DiffView';

const CLS_SEM: Record<string, Sem> = { UNEXPECTED_CHANGE: 'drop', UNKNOWN_ORIGIN: 'alert', EXPECTED_CHANGE: 'allow' };
const CLS_LABEL: Record<string, string> = { UNEXPECTED_CHANGE: 'mudança inesperada', UNKNOWN_ORIGIN: 'origem desconhecida', EXPECTED_CHANGE: 'mudança esperada' };
type Item = { type: 'drift'; g: DriftGroup } | { type: 'collector'; e: CollectorErrorGroup };

export default function IncidentsPage() {
  const d = useDriftView();
  const ce = useCollectorErrors();
  const [show, setShow] = useState<'incidents' | 'expected' | 'all'>('incidents');
  const [status, setStatus] = useState<'OPEN' | 'ALL'>('ALL');
  const [sel, setSel] = useState<Item | null>(null);
  const items: Item[] = useMemo(() => {
    const drifts = (d.data?.groups ?? []).filter((g) => (show === 'all' ? true : show === 'expected' ? g.classification === 'EXPECTED_CHANGE' : g.classification !== 'EXPECTED_CHANGE'))
      .filter((g) => status === 'ALL' || g.status === 'OPEN').map((g) => ({ type: 'drift' as const, g }));
    const errs = show === 'expected' ? [] : (ce.data?.items ?? []).filter((e) => status === 'ALL' || e.status !== 'RESOLVED').map((e) => ({ type: 'collector' as const, e }));
    return [...drifts, ...errs].sort((a, b) => (b.type === 'drift' ? b.g.last_seen : b.e.last).localeCompare(a.type === 'drift' ? a.g.last_seen : a.e.last));
  }, [d.data, ce.data, show, status]);
  const expected = (d.data?.groups ?? []).filter((g) => g.classification === 'EXPECTED_CHANGE');
  const legacy = d.data?.legacy_hash_only_events;
  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-3 px-4 pb-24 pt-4">
      <header className="flex flex-wrap items-center gap-3">
        <span className="grid size-9 place-items-center rounded-lg bg-surface-2 text-fg-strong shadow-[inset_0_0_0_1px_var(--border-subtle)]"><Flag className="size-[18px]" /></span>
        <div><h1 className="m-0 text-[18px] font-semibold tracking-tight text-fg-strong">Incidentes</h1>
          <p className="m-0 text-[12.5px] text-fg-secondary">Drift de configuração com autoria e diff, e falhas do coletor — agrupados, sem duplicação.</p></div>
        <span className="flex-1" />
        {d.data && <SemBadge sem={d.data.state === 'IN_SYNC' ? 'allow' : 'alert'}>{d.data.state === 'IN_SYNC' ? 'ruleset = baseline' : 'ruleset ≠ baseline'}</SemBadge>}
      </header>
      <div className="flex flex-wrap items-center gap-2">
        {([['incidents', 'Incidentes'], ['expected', `Mudanças esperadas (${expected.length})`], ['all', 'Tudo']] as const).map(([id, l]) => (
          <button key={id} type="button" aria-pressed={show === id} onClick={() => setShow(id)} className={cn('h-7 rounded-md px-2.5 text-[12px]', show === id ? 'bg-accent text-[var(--fg-on-accent)]' : 'bg-surface-2 text-fg-secondary shadow-[inset_0_0_0_1px_var(--border-subtle)]')}>{l}</button>
        ))}
        <span className="mx-1 h-5 w-px bg-[var(--border-subtle)]" />
        {(['ALL', 'OPEN'] as const).map((s) => (
          <button key={s} type="button" aria-pressed={status === s} onClick={() => setStatus(s)} className={cn('h-7 rounded-md px-2.5 font-mono text-[11px]', status === s ? 'bg-surface-3 text-fg-strong' : 'text-fg-secondary hover:text-fg')}>{s === 'ALL' ? 'todos' : 'só abertos'}</button>
        ))}
      </div>
      {legacy && legacy.count > 0 && (
        <div className="flex items-start gap-2 rounded-md bg-surface-1 px-3 py-2 text-[12px] shadow-[inset_0_0_0_1px_var(--border-subtle)]">
          <History className="mt-0.5 size-4 shrink-0 text-fg-tertiary" />
          <span className="text-fg-secondary"><b className="text-fg">{legacy.count} eventos config.drift antigos</b> ({legacy.first ? when(legacy.first) : '?'} → {legacy.last ? when(legacy.last) : '?'}) foram gerados pelo detector anterior: só hash, repetidos a cada ciclo. Mantidos na Forense como histórico; aqui aparecem consolidados no grupo vs baseline.</span>
        </div>
      )}
      {(d.isLoading || ce.isLoading) && <div className="space-y-2">{[0, 1, 2].map((i) => <Shimmer key={i} className="h-16" />)}</div>}
      {d.error && <ErrorState error={d.error} what="ler o drift" onRetry={() => void d.refetch()} />}
      <motion.ul initial="h" animate="s" variants={{ s: { transition: { staggerChildren: 0.04 } } }} className="space-y-2">
        <AnimatePresence initial={false}>
          {items.map((it) => (
            <motion.li key={it.type === 'drift' ? it.g.id : `${it.e.op}|${it.e.error}`} layout variants={{ h: { opacity: 0, y: 8 }, s: { opacity: 1, y: 0 } }} exit={{ opacity: 0 }}>
              {it.type === 'drift' ? <DriftCard g={it.g} onOpen={() => setSel(it)} /> : <CollectorCard e={it.e} onOpen={() => setSel(it)} />}
            </motion.li>
          ))}
        </AnimatePresence>
      </motion.ul>
      {d.data && ce.data && items.length === 0 && (
        <div className="flex items-start gap-3 rounded-[10px] bg-surface-1 p-6 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
          <CheckCircle2 className="mt-0.5 size-5 text-allow" />
          <div><div className="text-[13px] font-medium text-fg-strong">Nenhum incidente neste filtro</div><div className="text-[12px] text-fg-secondary">Nenhuma mudança inesperada/sem origem e nenhum erro ativo do coletor.</div></div>
        </div>
      )}
      <IncidentDrawer it={sel} onClose={() => setSel(null)} />
    </div>
  );
}

function Card({ sem, icon: Icon, title, badges, meta, onOpen, children }: { sem: Sem; icon: LucideIcon; title: string; badges: ReactNode; meta: ReactNode; onOpen: () => void; children?: ReactNode }) {
  return (
    <button type="button" onClick={onOpen} className="group w-full rounded-[10px] bg-surface-1 p-3 text-left transition-shadow hover:shadow-[inset_0_0_0_1px_var(--border-strong)]" style={{ boxShadow: `inset 3px 0 0 var(--${sem}), inset 0 0 0 1px var(--border-subtle)` }}>
      <div className="flex flex-wrap items-center gap-2">
        <Icon className="size-4 shrink-0" style={{ color: `var(--${sem})` }} />
        <span className="text-[13px] font-semibold text-fg-strong">{title}</span>
        {badges}
        <span className="flex-1" />
        <span className="font-mono text-[11px] text-fg-tertiary">{meta}</span>
      </div>
      {children}
    </button>
  );
}

function DriftCard({ g, onOpen }: { g: DriftGroup; onOpen: () => void }) {
  const sem = g.status === 'RESOLVED' ? 'unknown' : CLS_SEM[g.classification];
  const n = g.diff ? g.diff.added_rules.length + g.diff.removed_rules.length + g.diff.reordered_objects.length + g.diff.added_objects.length + g.diff.removed_objects.length : null;
  return (
    <Card sem={sem} icon={g.classification === 'UNEXPECTED_CHANGE' ? AlertOctagon : g.classification === 'UNKNOWN_ORIGIN' ? AlertTriangle : Info}
      title={g.kind === 'baseline' ? `Configuration drift vs baseline (${g.scope === 'routing' ? 'rotas' : 'ruleset'})` : `Mudança de ${g.scope === 'routing' ? 'rotas' : 'ruleset'}`}
      badges={<><SemBadge sem={CLS_SEM[g.classification]}>{g.classification}</SemBadge><SemBadge sem={g.status === 'OPEN' ? 'alert' : 'allow'}>{g.status}</SemBadge>{g.occurrences > 1 && <SemBadge sem="unknown">×{g.occurrences}</SemBadge>}</>}
      meta={<>primeiro {ago(g.first_seen)} · último {ago(g.last_seen)}</>} onOpen={onOpen}>
      <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5 text-[12px] text-fg-secondary">
        <span>Gerenciador: <span className="font-mono text-fg">{g.managers.join(', ') || 'não identificado'}</span></span>
        <span>Objetos: <span className="font-mono text-fg">{g.tables.join(', ') || '—'}</span></span>
        <span>{n == null ? 'diff indisponível (baseline só com hash)' : `${n} alteração(ões)`}</span>
      </div>
      <div className="mt-0.5 text-[11.5px] text-fg-tertiary">{CLS_LABEL[g.classification]}: {g.reason}</div>
    </Card>
  );
}

function CollectorCard({ e, onOpen }: { e: CollectorErrorGroup; onOpen: () => void }) {
  const sem: Sem = e.status === 'ACTIVE' ? 'drop' : e.status === 'RESOLVED' ? 'unknown' : 'alert';
  return (
    <Card sem={sem} icon={AlertTriangle} title={`Erro do coletor · ${e.op}`} badges={<><SemBadge sem={sem}>{e.status}</SemBadge><SemBadge sem="unknown">×{e.count}</SemBadge></>}
      meta={<>{when(e.first)} → {when(e.last)}</>} onOpen={onOpen}>
      <div className="mt-1.5 truncate font-mono text-[11.5px] text-fg-secondary">{e.error}</div>
      <div className="mt-0.5 text-[11.5px] text-fg-tertiary">{e.explanation}</div>
    </Card>
  );
}

function IncidentDrawer({ it, onClose }: { it: Item | null; onClose: () => void }) {
  const [mode, setMode] = useState<'unified' | 'split'>('unified');
  return (
    <Dialog.Root open={!!it} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/45" />
        <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 right-0 z-[61] w-[min(760px,100vw)] overflow-y-auto border-l border-strong bg-surface-1 p-4 shadow-[var(--shadow-float)] outline-none">
          {it && (
            <div className="space-y-4 text-[12.5px]">
              <div className="flex items-center gap-2">
                <Dialog.Title className="m-0 text-[15px] font-semibold text-fg-strong">{it.type === 'drift' ? 'Detalhe do drift' : `Erro do coletor · ${it.e.op}`}</Dialog.Title>
                <span className="flex-1" />
                <Dialog.Close aria-label="Fechar" className="grid size-7 place-items-center rounded-md text-fg-tertiary hover:bg-[var(--hover)]"><X className="size-4" /></Dialog.Close>
              </div>
              {it.type === 'drift' ? (
                <>
                  <dl className="grid grid-cols-2 gap-3 font-mono text-[12px] sm:grid-cols-3">
                    {([['Classificação', it.g.classification], ['Status', it.g.status], ['Escopo', it.g.scope], ['Gerenciador', it.g.managers.join(', ') || 'não identificado'],
                      ['Ocorrências', String(it.g.occurrences)], ['Primeiro', when(it.g.first_seen)], ['Último', when(it.g.last_seen)], ['BEFORE', it.g.before_hash.slice(0, 16)], ['AFTER', it.g.after_hash.slice(0, 16)]] as [string, string][]).map(([k, v]) => (
                      <div key={k}><dt className="text-[10px] uppercase tracking-wider text-fg-tertiary">{k}</dt><dd className="m-0 break-all text-fg-strong">{v}</dd></div>
                    ))}
                  </dl>
                  <p className="m-0 text-fg-secondary"><StatusDot sem={CLS_SEM[it.g.classification]} className="mr-1.5" />{it.g.reason}</p>
                  <div className="flex items-center gap-2">
                    <h3 className="m-0 font-mono text-[10.5px] uppercase tracking-[0.12em] text-fg-tertiary">Diferença</h3>
                    <span className="flex-1" />
                    {(['unified', 'split'] as const).map((m) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)} className={cn('h-6 rounded px-2 font-mono text-[10.5px]', mode === m ? 'bg-surface-3 text-fg-strong' : 'text-fg-tertiary')}>{m === 'unified' ? 'unificado' : 'lado a lado'}</button>)}
                  </div>
                  <DiffView diff={it.g.diff} mode={mode} />
                  <Tip content="Aceitar nova baseline será uma ação auditada (ainda não disponível nesta fase)."><span className="inline-block text-[11.5px] text-fg-tertiary">Aceitar como nova baseline: indisponível nesta fase.</span></Tip>
                </>
              ) : (
                <>
                  <dl className="grid grid-cols-2 gap-3 font-mono text-[12px]">
                    {([['Status', it.e.status], ['Ocorrências', String(it.e.count)], ['Primeiro', when(it.e.first)], ['Último', when(it.e.last)]] as [string, string][]).map(([k, v]) => (
                      <div key={k}><dt className="text-[10px] uppercase tracking-wider text-fg-tertiary">{k}</dt><dd className="m-0 text-fg-strong">{v}</dd></div>
                    ))}
                  </dl>
                  <pre className="m-0 whitespace-pre-wrap break-all rounded-md bg-sunken p-2 font-mono text-[11.5px] text-fg">{it.e.error}</pre>
                  <p className="m-0 text-fg-secondary">{it.e.explanation}</p>
                </>
              )}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
