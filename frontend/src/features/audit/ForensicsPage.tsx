/* Forense: timeline unificada (auditoria + eventos do coletor + gaps), eventos repetidos agrupados, filtros por tipo/texto. */
import { SearchCode, Search } from 'lucide-react';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTimeline } from '../../api/system';
import { ErrorState } from '../../design-system';
import { ago, when } from '../../lib/format';
import { cn, SemBadge, Shimmer, StatusDot, type Sem } from '../../ui/primitives';
import { groupEvents } from '../overview/dashboard/derive';

const KIND_SEM = (k: string): Sem => (/drift$|error|denied|FAILURE/i.test(k) ? 'drop' : /expected|resolved/i.test(k) ? 'allow' : /GAP/i.test(k) ? 'alert' : 'info');

export default function ForensicsPage() {
  const tl = useTimeline(1000);
  const [kind, setKind] = useState('');
  const [q, setQ] = useState('');
  const kinds = useMemo(() => Array.from(new Set((tl.data?.items ?? []).map((i) => i.kind))).sort(), [tl.data]);
  const filtered = useMemo(() => (tl.data?.items ?? []).filter((i) => (!kind || i.kind === kind) && (!q || `${i.kind} ${i.summary} ${i.source} ${JSON.stringify(i.data)}`.toLowerCase().includes(q.toLowerCase()))), [tl.data, kind, q]);
  const groups = useMemo(() => groupEvents(filtered, 400), [filtered]);
  return (
    <div className="mx-auto flex max-w-[1500px] flex-col gap-3 px-4 pb-24 pt-4">
      <header className="flex flex-wrap items-center gap-3">
        <span className="grid size-9 place-items-center rounded-lg bg-surface-2 text-fg-strong shadow-[inset_0_0_0_1px_var(--border-subtle)]"><SearchCode className="size-[18px]" /></span>
        <div><h1 className="m-0 text-[18px] font-semibold tracking-tight text-fg-strong">Forense</h1>
          <p className="m-0 text-[12.5px] text-fg-secondary">Linha do tempo: ações auditadas, eventos do coletor (drift, erros) e lacunas de ingestão. Repetições consecutivas agrupadas.</p></div>
      </header>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative flex h-8 min-w-[240px] flex-1 items-center sm:max-w-[360px]">
          <Search className="pointer-events-none absolute left-2.5 size-3.5 text-fg-tertiary" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Texto, usuário, alvo…" aria-label="Buscar na timeline" className="h-8 w-full rounded-md bg-surface-2 pl-8 pr-2 font-mono text-[12px] shadow-[inset_0_0_0_1px_var(--border-subtle)] outline-none" />
        </label>
        <select aria-label="Tipo" value={kind} onChange={(e) => setKind(e.target.value)} className="h-8 rounded-md bg-surface-2 px-2 font-mono text-[11.5px] shadow-[inset_0_0_0_1px_var(--border-subtle)]">
          <option value="">Todos os tipos</option>{kinds.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
        <span className="font-mono text-[11px] text-fg-tertiary">{filtered.length} eventos · {groups.length} grupos</span>
        <span className="flex-1" />
        <Link to="/incidentes" className="text-[12px] text-info">Drift com diff e autoria → Incidentes</Link>
      </div>
      {tl.isLoading && <div className="space-y-1.5">{Array.from({ length: 8 }).map((_, i) => <Shimmer key={i} className="h-10" />)}</div>}
      {tl.error && <ErrorState error={tl.error} what="ler a timeline" onRetry={() => void tl.refetch()} />}
      <ol className="relative m-0 list-none p-0 pl-5">
        <span className="absolute bottom-2 left-[7px] top-2 w-px bg-[var(--border-strong)]" />
        {groups.map((g, i) => (
          <motion.li key={g.key} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 20) * 0.02, duration: 0.18 }} className="relative pb-2">
            <StatusDot sem={KIND_SEM(g.kind)} className="absolute -left-[17px] top-2.5" />
            <div className="rounded-md bg-surface-1 px-3 py-2 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
              <div className="flex flex-wrap items-center gap-2">
                <span className={cn('font-mono text-[12px] font-semibold')} style={{ color: `var(--${KIND_SEM(g.kind)})` }}>{g.kind}</span>
                {g.count > 1 && <SemBadge sem="unknown">×{g.count}</SemBadge>}
                <span className="font-mono text-[11px] text-fg-tertiary">{g.source}</span>
                <span className="flex-1" />
                <span className="font-mono text-[11px] text-fg-tertiary" title={when(g.last)}>{g.count > 1 ? `${when(g.first)} → ${when(g.last)}` : ago(g.last)}</span>
              </div>
              <div className="mt-0.5 break-all text-[12px] text-fg">{g.summary}</div>
            </div>
          </motion.li>
        ))}
      </ol>
      {tl.data && groups.length === 0 && <p className="m-0 text-[12px] text-fg-tertiary">Nenhum evento corresponde ao filtro.</p>}
    </div>
  );
}
