import * as Dialog from '@radix-ui/react-dialog';
import { ChevronRight, Route as RouteIcon, Search, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { useObservedRoutes } from '../../api/observed';
import type { ObservedRoute, Route } from '../../api/types';
import { ago } from '../../lib/format';
import { cn, SemBadge, Shimmer, StatusDot } from '../../ui/primitives';
import { CollectionPanel } from '../../candidate/CollectionPanel';
import { Button, Card, ErrorState, Input } from '../../design-system';
import { isCidr, isIp } from '../../lib/net';

const TABLE_LABEL = (t: string, routes: ObservedRoute[]) => {
  if (t === 'main') return 'main';
  if (t === 'local') return 'local (kernel: endereços locais/broadcast)';
  if (t === '52' && routes.some((r) => r.dev === 'tailscale0')) return 'Tailscale — table 52';
  return `table ${t}`;
};
const tableRank = (t: string) => (t === 'main' ? 0 : t === 'local' ? 9 : 5);
export interface RouteFilter { q: string; table: string; proto: string; dev: string; type: string }
/** Filtra (sem reordenar) e agrupa por tabela: main primeiro, local por último, demais por número. */
export function groupRoutes(items: ObservedRoute[], fam: 4 | 6, f: RouteFilter): { table: string; label: string; routes: ObservedRoute[] }[] {
  const ofFam = items.filter((r) => r.family === fam);
  const kept = ofFam.filter((r) =>
    (f.table === 'all' || String(r.table) === f.table) && (f.proto === 'all' || String(r.proto ?? '—') === f.proto) &&
    (f.dev === 'all' || String(r.dev ?? '—') === f.dev) && (f.type === 'all' || r.type === f.type) &&
    (!f.q || `${r.dst} ${r.gateway ?? ''} ${r.dev ?? ''} ${r.prefsrc ?? ''}`.toLowerCase().includes(f.q.toLowerCase())));
  const tables = Array.from(new Set(kept.map((r) => String(r.table)))).sort((a, b) => tableRank(a) - tableRank(b) || a.localeCompare(b, undefined, { numeric: true }));
  return tables.map((g) => { const rs = kept.filter((r) => String(r.table) === g); return { table: g, label: TABLE_LABEL(g, rs), routes: rs }; });
}
export const DEFAULT_COLLAPSED = ['52', 'local'];
const RT_TABS = [{ id: 'v4', label: 'IPv4' }, { id: 'v6', label: 'IPv6' }, { id: 'rules', label: 'Policy Routing' }, { id: 'tables', label: 'Tabelas' }, { id: 'cand', label: 'Candidato' }] as const;

/** Routing observado: agrupado por tabela (main primeiro; 52/local recolhidas), filtros e detalhe em drawer. */
export default function RoutingPage() {
  const q = useObservedRoutes();
  const [tab, setTab] = useState<(typeof RT_TABS)[number]['id']>('v4');
  const [f, setF] = useState({ q: '', table: 'all', proto: 'all', dev: 'all', type: 'all' });
  const [closed, setClosed] = useState<Set<string>>(new Set(DEFAULT_COLLAPSED));
  const [sel, setSel] = useState<ObservedRoute | null>(null);
  const fam = tab === 'v6' ? 6 : 4;
  const all = useMemo(() => (q.data?.items ?? []).filter((r) => r.family === fam), [q.data, fam]);
  const opts = (k: 'proto' | 'dev' | 'type' | 'table') => Array.from(new Set(all.map((r) => String(r[k] ?? '—')))).sort();
  const grouped = groupRoutes(q.data?.items ?? [], fam as 4 | 6, f);
  const rows = grouped.flatMap((g) => g.routes);
  const groups = grouped.map((g) => g.table);
  const cols = '18px minmax(170px,1.2fr) 150px 120px 90px 70px 90px 80px 140px 110px';
  const sel2 = (k: keyof typeof f, label: string, values: string[]) => (
    <select aria-label={label} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} className="h-8 rounded-md bg-surface-2 px-2 font-mono text-[11.5px] text-fg shadow-[inset_0_0_0_1px_var(--border-subtle)]">
      <option value="all">{label}: todos</option>{values.map((v) => <option key={v} value={v}>{v}</option>)}
    </select>
  );
  return (
    <div className="mx-auto flex max-w-[1800px] flex-col gap-3 px-4 pb-24 pt-4">
      <header className="flex flex-wrap items-center gap-3">
        <span className="grid size-9 place-items-center rounded-lg bg-surface-2 text-fg-strong shadow-[inset_0_0_0_1px_var(--border-subtle)]"><RouteIcon className="size-[18px]" /></span>
        <div><h1 className="m-0 text-[18px] font-semibold tracking-tight text-fg-strong">Routing</h1>
          <p className="m-0 text-[12.5px] text-fg-secondary">Tabelas de rotas reais do kernel (ip route show table all) e regras de policy routing. Somente leitura.</p></div>
        <span className="flex-1" />
        {q.data?.collected_at && <span className="font-mono text-[11px] text-fg-tertiary">snapshot {ago(q.data.collected_at)}</span>}
      </header>
      <nav className="flex gap-0.5 border-b border-subtle" role="tablist" aria-label="Routing">
        {RT_TABS.map((t) => (
          <button key={t.id} role="tab" type="button" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={cn('relative h-10 px-3 text-[12.5px] font-medium', tab === t.id ? 'text-fg-strong' : 'text-fg-secondary hover:text-fg', t.id === 'cand' && 'text-candidate')}>
            {t.label}{tab === t.id && <motion.span layoutId="rt-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded bg-accent" />}
          </button>
        ))}
      </nav>
      {q.isLoading && <div className="space-y-1.5">{Array.from({ length: 8 }).map((_, i) => <Shimmer key={i} className="h-7" />)}</div>}
      {q.error && <ErrorState error={q.error} what="ler rotas" onRetry={() => void q.refetch()} />}
      {q.data && (tab === 'v4' || tab === 'v6') && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative flex h-8 min-w-[240px] flex-1 items-center sm:max-w-[360px]">
              <Search className="pointer-events-none absolute left-2.5 size-3.5 text-fg-tertiary" />
              <input value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} placeholder="Prefixo, gateway, interface…" aria-label="Buscar rotas" className="h-8 w-full rounded-md bg-surface-2 pl-8 pr-2 font-mono text-[12px] shadow-[inset_0_0_0_1px_var(--border-subtle)] outline-none focus:shadow-[inset_0_0_0_1px_var(--focus-ring)]" />
            </label>
            {sel2('table', 'Tabela', opts('table'))}{sel2('proto', 'Protocolo', opts('proto'))}{sel2('dev', 'Interface', opts('dev'))}{sel2('type', 'Tipo', opts('type'))}
            <span className="font-mono text-[11px] text-fg-tertiary">{rows.length} de {all.length}</span>
          </div>
          <div className="overflow-auto rounded-[10px] bg-surface-1 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
            <div className="min-w-[1060px]">
              <div className="sticky top-0 z-[1] grid h-8 items-center gap-2 border-b border-subtle bg-surface-2 px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-tertiary" style={{ gridTemplateColumns: cols }}>
                {['', 'Prefixo', 'Via', 'Interface', 'Protocolo', 'Métrica', 'Escopo', 'Tipo', 'Origem (src)', 'Flags'].map((h) => <span key={h}>{h}</span>)}
              </div>
              {groups.map((g) => {
                const rs = rows.filter((r) => String(r.table) === g);
                const isClosed = closed.has(g);
                return (
                  <div key={g}>
                    <button type="button" aria-expanded={!isClosed} onClick={() => setClosed((s) => { const n = new Set(s); if (n.has(g)) n.delete(g); else n.add(g); return n; })}
                      className="flex h-[34px] w-full items-center gap-2 border-b border-subtle bg-[color-mix(in_oklab,var(--surface-2)_70%,transparent)] px-3 text-left hover:bg-surface-2">
                      <motion.span animate={{ rotate: isClosed ? 0 : 90 }} transition={{ duration: 0.15 }}><ChevronRight className="size-3.5 text-fg-tertiary" /></motion.span>
                      <span className="font-mono text-[12px] font-semibold text-fg-strong">{TABLE_LABEL(g, rs)}</span>
                      <span className="rounded bg-surface-3 px-1.5 font-mono text-[10.5px] text-fg-secondary">{rs.length} rotas</span>
                      {g === '52' && <span className="text-[11px] text-fg-tertiary">consultada por ip rule (prioridade 5270); gerenciada pelo tailscaled</span>}
                    </button>
                    <AnimatePresence initial={false}>
                      {!isClosed && (
                        <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.16 }} className="overflow-hidden">
                          {rs.map((r, i) => {
                            const down = (r.flags ?? []).includes('linkdown');
                            return (
                              <div key={`${r.dst}-${r.dev}-${i}`} role="row" tabIndex={0} onClick={() => setSel(r)} onKeyDown={(e) => e.key === 'Enter' && setSel(r)}
                                className="grid h-[30px] cursor-pointer items-center gap-2 border-b border-subtle px-3 text-[12px] hover:bg-[var(--hover)]" style={{ gridTemplateColumns: cols, boxShadow: down ? 'inset 2px 0 0 var(--drop-line)' : undefined }}>
                                <StatusDot sem={down ? 'drop' : r.dst === 'default' ? 'info' : 'allow'} />
                                <span className={cn('truncate font-mono', r.dst === 'default' ? 'font-semibold text-fg-strong' : 'text-fg')}>{r.dst}</span>
                                <span className="truncate font-mono text-fg-secondary">{r.gateway ?? <span className="text-fg-tertiary">direto</span>}</span>
                                <span className="truncate font-mono">{r.dev ?? '—'}</span>
                                <span className="font-mono text-[11px] text-fg-secondary">{r.proto ?? '—'}</span>
                                <span className="font-mono text-[11px]">{r.metric ?? '—'}</span>
                                <span className="font-mono text-[11px] text-fg-secondary">{r.scope ?? '—'}</span>
                                <span className="font-mono text-[11px] text-fg-secondary">{r.type}</span>
                                <span className="truncate font-mono text-[11px] text-fg-secondary">{r.prefsrc ?? '—'}</span>
                                <span className="font-mono text-[10.5px]">{down ? <SemBadge sem="drop">linkdown</SemBadge> : (r.flags ?? []).join(' ') || '—'}</span>
                              </div>
                            );
                          })}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })}
              {rows.length === 0 && <p className="m-0 p-4 text-[12px] text-fg-tertiary">{all.length ? 'Nenhuma rota corresponde aos filtros.' : `Nenhuma rota IPv${fam} observada no host.`}</p>}
            </div>
          </div>
          <p className="m-0 text-[11.5px] text-fg-tertiary">Rotas com <span className="font-mono">linkdown</span> estão instaladas mas a interface está sem carrier — o kernel não as usa enquanto o link estiver down. Métrica menor vence entre rotas de mesmo prefixo.</p>
        </>
      )}
      {q.data && tab === 'rules' && (
        <div className="overflow-auto rounded-[10px] bg-surface-1 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
          <div className="grid h-8 min-w-[720px] grid-cols-[90px_60px_minmax(200px,1fr)_110px_160px] items-center gap-2 border-b border-subtle bg-surface-2 px-3 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-fg-tertiary"><span>Prioridade</span><span>Fam.</span><span>Seletor</span><span>Ação</span><span>Tabela</span></div>
          {[...q.data.rules].sort((a, b) => a.family - b.family || a.priority - b.priority).map((r, i) => (
            <div key={i} className="grid h-[30px] min-w-[720px] grid-cols-[90px_60px_minmax(200px,1fr)_110px_160px] items-center gap-2 border-b border-subtle px-3 font-mono text-[12px]">
              <span className="text-fg-strong">{r.priority}</span><span className="text-fg-secondary">v{r.family}</span>
              <span className="truncate">{Object.entries(r.selector).map(([k, v]) => `${k} ${v}`).join(' ') || 'from all'}</span>
              <span className="text-fg-secondary">{r.action}</span><span>{r.table ?? '—'}</span>
            </div>
          ))}
          <p className="m-0 px-3 py-2 text-[11.5px] text-fg-tertiary">Avaliadas por prioridade crescente; a primeira tabela que tiver rota para o destino decide.</p>
        </div>
      )}
      {q.data && tab === 'tables' && (
        <div className="grid gap-2 [grid-template-columns:repeat(auto-fill,minmax(240px,1fr))]">
          {Array.from(new Set(q.data.items.map((r) => `${r.family}|${r.table}`))).map((k) => {
            const [fm, t] = k.split('|');
            const rs = q.data!.items.filter((r) => String(r.family) === fm && String(r.table) === t);
            const refs = q.data!.rules.filter((r) => String(r.table) === t && String(r.family) === fm);
            return (
              <button key={k} type="button" onClick={() => { setTab(fm === '6' ? 'v6' : 'v4'); setF({ ...f, table: t }); setClosed(new Set()); }}
                className="rounded-[10px] bg-surface-1 p-3 text-left shadow-[inset_0_0_0_1px_var(--border-subtle)] hover:shadow-[inset_0_0_0_1px_var(--border-strong)]">
                <div className="font-mono text-[13px] font-semibold text-fg-strong">{TABLE_LABEL(t, rs)}</div>
                <div className="mt-1 font-mono text-[11px] text-fg-secondary">IPv{fm} · {rs.length} rotas · default: {rs.some((r) => r.dst === 'default') ? 'sim' : 'não'}</div>
                <div className="font-mono text-[11px] text-fg-tertiary">consultada por {refs.length} ip rule(s){refs.length ? ` (prio ${refs.map((r) => r.priority).join(', ')})` : ''}</div>
              </button>
            );
          })}
        </div>
      )}
      {tab === 'cand' && <CandidateRoutes />}
      <RouteDrawer r={sel} onClose={() => setSel(null)} />
    </div>
  );
}

function RouteDrawer({ r, onClose }: { r: ObservedRoute | null; onClose: () => void }) {
  return (
    <Dialog.Root open={!!r} onOpenChange={(o) => !o && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[60] bg-black/40" />
        <Dialog.Content aria-describedby={undefined} className="fixed inset-y-0 right-0 z-[61] w-[min(460px,100vw)] border-l border-strong bg-surface-1 p-4 shadow-[var(--shadow-float)] outline-none">
          {r && (
            <div className="space-y-3">
              <div className="flex items-center gap-2"><Dialog.Title className="m-0 font-mono text-[14px] font-semibold text-fg-strong">{r.dst}</Dialog.Title><span className="flex-1" /><Dialog.Close aria-label="Fechar" className="grid size-7 place-items-center rounded-md text-fg-tertiary hover:bg-[var(--hover)]"><X className="size-4" /></Dialog.Close></div>
              <dl className="grid grid-cols-2 gap-3 font-mono text-[12px]">
                {([['Prefixo', r.dst], ['Gateway', r.gateway ?? 'direto (link)'], ['Interface', r.dev ?? '—'], ['Origem (src)', r.prefsrc ?? '—'], ['Métrica', r.metric ?? '—'], ['Protocolo', r.proto ?? '—'],
                  ['Tabela', String(r.table)], ['Escopo', r.scope ?? '—'], ['Tipo', r.type], ['Família', `IPv${r.family}`], ['Flags', (r.flags ?? []).join(' ') || '—']] as [string, string | number][]).map(([k, v]) => (
                  <div key={k}><dt className="text-[10px] uppercase tracking-wider text-fg-tertiary">{k}</dt><dd className="m-0 text-fg-strong">{v}</dd></div>
                ))}
              </dl>
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function CandidateRoutes() {
  return (
    <Card title="Rotas estáticas (candidato)">
      <CollectionPanel<Route & { name?: string }>
              collection="routes"
              noun="rota"
              columns={[
                { key: 'd', header: 'Destino', render: (r) => <code>{r.dst}</code> },
                { key: 'g', header: 'Gateway', render: (r) => r.gateway ?? 'link' },
                { key: 'v', header: 'Interface', render: (r) => r.dev ?? '—' },
                { key: 't', header: 'Tabela', render: (r) => r.table },
                { key: 'm', header: 'Métrica', render: (r) => r.metric },
              ]}
              form={(init, done) => <RouteForm initial={init} done={done} />}
            />
          </Card>
  );
}

function RouteForm({ initial, done }: { initial: Route | null; done: (p: Record<string, unknown> | null) => void }) {
  const [dst, setDst] = useState(initial?.dst ?? '');
  const [gateway, setGw] = useState(initial?.gateway ?? '');
  const [dev, setDev] = useState(initial?.dev ?? '');
  const [table, setTable] = useState(initial?.table ?? 'main');
  const [metric, setMetric] = useState(initial?.metric ?? 0);
  const dstErr = dst && dst !== 'default' && !isCidr(dst) && !isIp(dst) ? 'Use "default" ou prefixo (ex.: 10.0.0.0/8)' : undefined;
  const gwErr = gateway && !isIp(gateway) ? 'Gateway inválido' : undefined;
  return (
    <div className="col">
      <Input label="Destino" value={dst} onChange={(e) => setDst(e.target.value.trim())} error={dstErr} placeholder="default ou 10.0.0.0/8" />
      <Input label="Gateway (opcional)" value={gateway} onChange={(e) => setGw(e.target.value.trim())} error={gwErr} />
      <Input label="Interface (opcional)" value={dev} onChange={(e) => setDev(e.target.value.trim())} />
      <Input label="Tabela" value={table} onChange={(e) => setTable(e.target.value.trim())} hint="O backend resolve IDs Linux; evite colidir com tabelas existentes (ex.: 52 = Tailscale)." />
      <Input label="Métrica" type="number" value={metric} onChange={(e) => setMetric(Number(e.target.value))} />
      <div className="row">
        <Button onClick={() => done(null)}>Cancelar</Button>
        <Button variant="primary" disabled={!dst || !!dstErr || !!gwErr} disabledReason="Corrija os campos" onClick={() => done({ dst, gateway: gateway || null, dev: dev || null, table, metric })}>
          Salvar no candidato
        </Button>
      </div>
    </div>
  );
}
