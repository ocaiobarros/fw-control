/* Histórico: versões OBSERVADAS do firewall e das rotas (uma por mudança real), comparação A×B e autoria pelo kernel.
   A aba "Candidatos" mantém o histórico de configurações candidatas (modelo do produto, nada aplicado). */
import { Download, GitCommitVertical, History, Route, Shield } from 'lucide-react';
import { motion } from 'motion/react';
import { lazy, Suspense, useEffect, useState } from 'react';
import { useVersionDiff, useVersions, type VersionItem } from '../../api/observed';
import { ErrorState } from '../../design-system';
import { API_BASE } from '../../lib/api';
import { EmptyNote, PageShell, Panel, TabBar } from '../../ui/page';
import { cn, SemBadge, Shimmer } from '../../ui/primitives';
import { DiffView } from '../security/incidents/DiffView';

const Candidates = lazy(() => import('./HistoryPage'));
type Tab = 'ruleset' | 'routing' | 'candidates';
const dt = (iso: string) => (iso.startsWith('0000') ? 'antes do histórico' : new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'medium' }));
const LAUNCH: Record<string, string> = { service: 'serviço', 'login-session': 'sessão de login', UNKNOWN: 'origem desconhecida' };

function Who({ v, first }: { v: VersionItem; first: boolean }) {
  if (!v.writers.length) return <span className="text-fg-tertiary">{v.ts.startsWith('0000') ? '—' : first ? 'início do histórico (estado já existente)' : 'nenhuma alteração registrada pelo kernel nesse intervalo'}</span>;
  return (
    <span className="flex min-w-0 flex-col">
      {v.writers.slice(0, 2).map((w, i) => (
        <span key={i} className="truncate" title={`${w.exe ?? '?'} ← ${w.parent_exe ?? '?'} · tabelas ${w.tables.join(', ')}`}>
          <span className="text-fg-strong">{w.login_user ?? 'systemd'}</span> <span className="text-fg-tertiary">via {(w.parent_exe ?? w.exe ?? '?').split('/').pop()} · {LAUNCH[w.launched_by ?? 'UNKNOWN'] ?? w.launched_by}</span>
        </span>
      ))}
    </span>
  );
}

function Versions({ scope }: { scope: 'ruleset' | 'routing' }) {
  const q = useVersions(scope);
  const items = q.data?.items ?? [];
  const [a, setA] = useState<string | null>(null);
  const [b, setB] = useState<string | null>(null);
  useEffect(() => {   // padrão: comparar a atual com a anterior
    if (items.length >= 2 && !a && !b) { setB(items[0].hash); setA(items[1].hash); }
  }, [items, a, b]);
  const d = useVersionDiff(scope, a, b);
  if (q.isLoading) return <Shimmer className="h-48" />;
  if (q.error) return <ErrorState error={q.error} what="ler o histórico de versões" />;
  if (!items.length) return <EmptyNote title="Nenhuma versão gravada ainda" why="O coletor grava a primeira versão no próximo ciclo (até 60 s) e uma nova a cada mudança real." />;
  const label = (h: string | null) => { const v = items.find((x) => x.hash === h); return v ? `${dt(v.ts)} · ${h!.slice(0, 8)}` : '—'; };
  return (
    <div className="grid gap-3 xl:grid-cols-[minmax(420px,0.9fr)_minmax(0,1.1fr)]">
      <Panel title={`Versões (${items.length})`} icon={GitCommitVertical} bodyClass="p-0">
        <ol className="m-0 max-h-[70vh] list-none overflow-auto p-0">
          {items.map((v, i) => (
            <motion.li key={v.hash} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 15) * 0.03 }}
              className={cn('grid grid-cols-[18px_minmax(0,1fr)_auto] gap-2 border-b border-subtle px-3 py-2 font-mono text-[12px]', (v.hash === a || v.hash === b) && 'bg-[var(--active)]')}>
              <span className="relative mt-1 flex justify-center"><span className={cn('size-2.5 rounded-full', v.current ? 'bg-allow' : v.baseline ? 'bg-info' : 'bg-surface-3')} />{i < items.length - 1 && <span className="absolute top-3 h-[calc(100%+8px)] w-px bg-[var(--border-subtle)]" />}</span>
              <span className="min-w-0 space-y-0.5">
                <span className="flex flex-wrap items-center gap-1.5"><span className="text-fg-strong">{dt(v.ts)}</span>{v.current && <SemBadge sem="allow">atual</SemBadge>}{v.baseline && <SemBadge sem="info">baseline</SemBadge>}
                  <span className="text-fg-tertiary">{v.hash.slice(0, 10)} · {v.rules} {scope === 'routing' ? 'rotas' : 'regras'}</span></span>
                <Who v={v} first={i === items.length - 1} />
                {v.note && <span className="block text-[11px] text-fg-tertiary">{v.note}</span>}
              </span>
              <span className="flex flex-col items-end gap-1">
                <span className="flex gap-1">
                  <button type="button" aria-pressed={a === v.hash} onClick={() => setA(v.hash)} className={cn('h-6 rounded px-1.5 text-[11px]', a === v.hash ? 'bg-drop text-[var(--fg-on-accent)]' : 'bg-surface-2 text-fg-secondary')}>A</button>
                  <button type="button" aria-pressed={b === v.hash} onClick={() => setB(v.hash)} className={cn('h-6 rounded px-1.5 text-[11px]', b === v.hash ? 'bg-allow text-[var(--fg-on-accent)]' : 'bg-surface-2 text-fg-secondary')}>B</button>
                </span>
                <a href={`${API_BASE}/history/versions/${v.hash}/text?scope=${scope}`} title="Baixar o texto desta versão" className="text-info"><Download className="size-3.5" /></a>
              </span>
            </motion.li>
          ))}
        </ol>
        <p className="m-0 border-t border-subtle px-3 py-2 text-[11px] text-fg-tertiary">{q.data?.note}</p>
      </Panel>
      <Panel title="Comparação" icon={History} right={<span className="font-mono text-[11px] text-fg-tertiary"><span className="text-drop">A</span> {label(a)} → <span className="text-allow">B</span> {label(b)}</span>}>
        {items.length < 2 ? <EmptyNote title="Só existe uma versão" why="Ainda não houve mudança desde que o histórico começou. Quando o firewall mudar, a nova versão aparece aqui e a comparação abre automaticamente." />
          : !a || !b || a === b ? <p className="m-0 text-[12px] text-fg-tertiary">Escolha duas versões diferentes (A e B) na lista.</p>
          : d.isLoading ? <Shimmer className="h-40" /> : d.error ? <ErrorState error={d.error} what="comparar" /> : d.data && (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5 font-mono text-[11px]">
                <SemBadge sem="allow">+{d.data.summary.added_rules ?? 0} regras</SemBadge><SemBadge sem="drop">−{d.data.summary.removed_rules ?? 0} regras</SemBadge>
                <SemBadge sem="allow">+{d.data.summary.added_objects ?? 0} objetos</SemBadge><SemBadge sem="drop">−{d.data.summary.removed_objects ?? 0} objetos</SemBadge>
                <SemBadge sem="alert">{d.data.summary.reordered_objects ?? 0} reordenados</SemBadge>
              </div>
              <DiffView diff={d.data.diff} mode="unified" />
            </div>
          )}
      </Panel>
    </div>
  );
}

export default function ObservedHistoryPage() {
  const [tab, setTab] = useState<Tab>('ruleset');
  return (
    <PageShell icon={History} title="Histórico" subtitle="Cada mudança real do firewall e das rotas vira uma versão: veja quando mudou, quem mudou (auditoria do kernel) e compare quaisquer duas.">
      <TabBar id="hist" value={tab} onChange={setTab} tabs={[{ id: 'ruleset', label: <span className="inline-flex items-center gap-1.5"><Shield className="size-3.5" />Firewall</span> }, { id: 'routing', label: <span className="inline-flex items-center gap-1.5"><Route className="size-3.5" />Rotas</span> }, { id: 'candidates', label: 'Candidatos', candidate: true }]} />
      {tab === 'ruleset' && <Versions key="r" scope="ruleset" />}
      {tab === 'routing' && <Versions key="t" scope="routing" />}
      {tab === 'candidates' && <Suspense fallback={<Shimmer className="h-40" />}><Candidates /></Suspense>}
    </PageShell>
  );
}
