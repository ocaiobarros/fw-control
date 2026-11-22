/* Conformidade (cards por domínio, estados com evidência), Sistema (status do appliance + gates canônicos) e Objetos (observado + candidato). */
import { BookCheck, Boxes, Cpu, Database, Fingerprint, Lock, Server, ShieldCheck } from 'lucide-react';
import { motion } from 'motion/react';
import { Fragment, lazy, Suspense, useMemo, useState, type ReactNode } from 'react';
import { useCompliance, useFirewallView } from '../../api/observed';
import { useHealth, useResources, useSystemInfo } from '../../api/system';
import type { ComplianceObs } from '../../api/types';
import { ErrorState } from '../../design-system';
import { bytes, num } from '../../lib/format';
import { cn, semOf, SemBadge, Shimmer, StatusDot, Tip, type Sem } from '../../ui/primitives';
import { EmptyNote, PageShell, Panel, TabBar } from '../../ui/page';
import { AddressLists } from '../firewall/workspace/ObjectsTabs';

const LegacyCompliance = lazy(() => import('../compliance/CompliancePage'));
const LegacySystem = lazy(() => import('./SystemPage'));
const LegacyObjects = lazy(() => import('../firewall/ObjectsPage'));
const ST_SEM: Record<string, Sem> = { PASS_OBSERVED: 'allow', PASS_BEHAVIORAL: 'allow', POTENTIAL_DEVIATION: 'alert', UNKNOWN: 'unknown', NOT_APPLICABLE: 'unknown', NOT_OBSERVED: 'unknown' };
const ST_LABEL: Record<string, string> = { PASS_OBSERVED: 'pass (observado)', PASS_BEHAVIORAL: 'pass (testado em LAB)', POTENTIAL_DEVIATION: 'desvio potencial', UNKNOWN: 'desconhecido', NOT_APPLICABLE: 'não se aplica', NOT_OBSERVED: 'não observado' };

export function ComplianceObservedPage() {
  const [tab, setTab] = useState<'obs' | 'matrix'>('obs');
  const q = useCompliance();
  const [filter, setFilter] = useState<string>('');
  const fams = useMemo(() => {
    const m = new Map<string, ComplianceObs[]>();
    (q.data?.items ?? []).filter((x) => !filter || x.state === filter).forEach((x) => m.set(x.family, [...(m.get(x.family) ?? []), x]));
    return [...m.entries()];
  }, [q.data, filter]);
  const counts = useMemo(() => (q.data?.items ?? []).reduce<Record<string, number>>((a, x) => ({ ...a, [x.state]: (a[x.state] ?? 0) + 1 }), {}), [q.data]);
  return (
    <PageShell icon={BookCheck} title="Conformidade" subtitle="Vereditos por norma com a evidência observada. PASS só com evidência; comportamento não testado nunca vira PASS.">
      <TabBar id="comp" value={tab} onChange={setTab} tabs={[{ id: 'obs', label: 'Vereditos observados' }, { id: 'matrix', label: 'Matriz de normas' }]} />
      {tab === 'obs' && (
        <>
          <div className="flex flex-wrap gap-1.5">
            {['', 'PASS_OBSERVED', 'PASS_BEHAVIORAL', 'POTENTIAL_DEVIATION', 'UNKNOWN', 'NOT_APPLICABLE', 'NOT_OBSERVED'].map((s) => (
              <button key={s || 'all'} type="button" aria-pressed={filter === s} onClick={() => setFilter(s)}
                className={cn('h-7 rounded-md px-2 font-mono text-[10.5px] font-semibold uppercase', filter === s ? 'bg-accent text-[var(--fg-on-accent)]' : 'bg-surface-2 text-fg-secondary shadow-[inset_0_0_0_1px_var(--border-subtle)]')}>
                {s ? `${ST_LABEL[s]} ${counts[s] ?? 0}` : `todos ${q.data?.items.length ?? ''}`}
              </button>
            ))}
          </div>
          {q.isLoading && <Shimmer className="h-40" />}
          {q.error && <ErrorState error={q.error} what="avaliar conformidade" />}
          <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {fams.map(([fam, items], k) => (
              <motion.section key={fam} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: k * 0.04 }} className="rounded-[10px] bg-surface-1 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
                <header className="flex items-center gap-2 border-b border-subtle px-3 py-2"><span className="text-[13px] font-semibold text-fg-strong">{fam}</span><span className="flex-1" />
                  {Object.entries(items.reduce<Record<string, number>>((a, x) => ({ ...a, [x.state]: (a[x.state] ?? 0) + 1 }), {})).map(([s, n]) => <SemBadge key={s} sem={ST_SEM[s]}>{n} {ST_LABEL[s]}</SemBadge>)}
                </header>
                <ul className="m-0 list-none p-0">
                  {items.map((x) => (
                    <li key={x.id} className="border-b border-subtle px-3 py-2 last:border-0">
                      <div className="flex items-start gap-2">
                        <StatusDot sem={ST_SEM[x.state]} className="mt-1.5" />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2"><span className="text-[12.5px] text-fg-strong">{x.requirement}</span>
                            <Tip content={<span>Evidência: {x.observed}{x.lab_test ? ` · teste de LAB: ${x.lab_test}` : ''}</span>}><span><SemBadge sem={ST_SEM[x.state]}>{ST_LABEL[x.state]}</SemBadge></span></Tip></div>
                          <div className="font-mono text-[11px] text-fg-tertiary">{x.id} · {x.standard} {x.section}</div>
                          <div className="mt-0.5 text-[11.5px] text-fg-secondary">{x.observed}</div>
                          {x.impact && <div className="mt-0.5 text-[11.5px] text-alert">{x.impact}</div>}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </motion.section>
            ))}
          </div>
          <p className="m-0 text-[11.5px] text-fg-tertiary">PASS (testado em LAB) exige o laboratório (HS-1); enquanto isso, itens que dependem de comportamento ficam como desconhecido. Nada é alterado no host.</p>
        </>
      )}
      {tab === 'matrix' && <Suspense fallback={<Shimmer className="h-40" />}><LegacyCompliance /></Suspense>}
    </PageShell>
  );
}

export function SystemObservedPage() {
  const [tab, setTab] = useState<'status' | 'prefs'>('status');
  const info = useSystemInfo();
  const h = useHealth();
  const r = useResources();
  const i = info.data;
  const sec = (title: string, icon: typeof Server, rows: [string, ReactNode][]) => (
    <Panel title={title} icon={icon}>
      <dl className="m-0 grid grid-cols-[150px_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[12.5px]">
        {rows.map(([k, v]) => <Fragment key={k}><dt className="text-fg-tertiary">{k}</dt><dd className="m-0 min-w-0 break-words font-mono text-fg-strong">{v}</dd></Fragment>)}
      </dl>
    </Panel>
  );
  return (
    <PageShell icon={Server} title="Sistema" subtitle="Status do appliance: produto, host, plano de dados, coletor, armazenamento e gates de adoção.">
      <TabBar id="sys" value={tab} onChange={setTab} tabs={[{ id: 'status', label: 'Status do appliance' }, { id: 'prefs', label: 'Preferências e LAB' }]} />
      {tab === 'status' && (
        <>
          {(info.isLoading || r.isLoading) && <Shimmer className="h-40" />}
          <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
            {i && sec('Produto', Fingerprint, [['Produto', i.product], ['Versão', i.version], ['Modo', <SemBadge key="m" sem="inspect">{i.mode}</SemBadge>], ['Gate', i.gate], ['Licenciamento', i.licensing]])}
            {i && sec('Host', Server, [['Hostname', i.hostname], ['Nó', i.node_id], ['Site', i.site_id], ['CPUs', r.data?.cpus ?? 'N/A'], ['Load 1/5/15', r.data ? r.data.load.map((x) => x.toFixed(2)).join(' / ') : 'N/A']])}
            {h.data && sec('Plano de dados e saúde', Cpu, (['data_plane', 'manageability', 'observability', 'control_plane'] as const).map((d) => [d.replace('_', ' '), <SemBadge key={d} sem={semOf(h.data!.dimensions?.[d] ?? h.data!.subsystems[d]?.state)}>{h.data!.dimensions?.[d] ?? h.data!.subsystems[d]?.state ?? 'UNKNOWN'}</SemBadge>]))}
            {r.data && sec('Armazenamento', Database, [['Disco livre', `${bytes(r.data.disk.free)} de ${bytes(r.data.disk.total)}`], ['Reserva', `${bytes(r.data.disk.reserve_bytes)} (${r.data.disk.within_reserve ? 'ok' : 'ATINGIDA'})`],
              ['Journal', `${bytes(r.data.journal.allocated_bytes)} / ${bytes(r.data.journal.hard_cap_bytes)} · ${r.data.journal.pressure}`], ['Histórico', `${r.data.history.backend} · ${r.data.history.retention_days} dias${r.data.history.shed ? ' · SHED' : ''}`],
              ['Memória livre', r.data.mem.available != null ? bytes(r.data.mem.available) : 'N/A']])}
            {r.data && sec('Coletor e conntrack', ShieldCheck, [['Conntrack', r.data.conntrack ? `${num(r.data.conntrack.count)} / ${num(r.data.conntrack.max)}` : 'N/A'], ...Object.entries(r.data.breakers).map(([k, v]) => [k.replace('_', ' '), v] as [string, string])])}
          </div>
          <Panel title="Gates de adoção (catálogo canônico)" icon={Lock}>
            {!i?.gate_catalog ? <EmptyNote title="Catálogo indisponível" why="Atualize o pacote." /> : (
              <div className="grid gap-x-6 gap-y-1 md:grid-cols-2 xl:grid-cols-3">
                {i.gate_catalog.map((g) => (
                  <div key={g.name} className="flex items-center gap-2 border-b border-subtle py-1.5 text-[12px]">
                    <StatusDot sem={g.state === 'AUTHORIZED' ? 'allow' : g.state === 'FUTURE' ? 'unknown' : 'alert'} />
                    <span className="font-mono text-fg-strong">{g.name}</span><span className="text-[11px] text-fg-tertiary">{g.group}</span><span className="flex-1" />
                    <Tip content={g.note ?? (g.state === 'FUTURE' ? 'Fora da fase atual (recurso congelado/futuro).' : 'Escrita em produção não autorizada; somente observação.')}><span><SemBadge sem={g.state === 'AUTHORIZED' ? 'allow' : g.state === 'FUTURE' ? 'unknown' : 'alert'}>{g.state === 'NOT_AUTHORIZED' ? 'not authorized' : g.state.toLowerCase()}</SemBadge></span></Tip>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </>
      )}
      {tab === 'prefs' && <Suspense fallback={<Shimmer className="h-40" />}><LegacySystem /></Suspense>}
    </PageShell>
  );
}

export function ObjectsObservedPage() {
  const [tab, setTab] = useState<'obs' | 'cand'>('obs');
  const v = useFirewallView();
  return (
    <PageShell icon={Boxes} title="Objetos" subtitle="Objetos reutilizáveis do firewall real (sets/address lists) e objetos do candidato.">
      <TabBar id="obj" value={tab} onChange={setTab} tabs={[{ id: 'obs', label: 'Observado' }, { id: 'cand', label: 'Candidato', candidate: true }]} />
      {tab === 'obs' && (v.isLoading ? <Shimmer className="h-40" /> : v.error ? <ErrorState error={v.error} what="ler o ruleset" /> : v.data ? <AddressLists view={v.data} /> : null)}
      {tab === 'cand' && <Suspense fallback={<Shimmer className="h-40" />}><LegacyObjects /></Suspense>}
    </PageShell>
  );
}
