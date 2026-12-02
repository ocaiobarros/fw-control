import { Info, Shield } from 'lucide-react';
import { motion } from 'motion/react';
import { lazy, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useSimulate } from '../../api/config';
import { useFirewallView, useInterfaces, useProdExplain } from '../../api/observed';
import { ago } from '../../lib/format';
import { cn, SemBadge, Shimmer, Tip } from '../../ui/primitives';
import { AddressLists, ServicesTab } from './workspace/ObjectsTabs';
import { RulesExplorer } from './workspace/RulesExplorer';
import { ManagedRules } from './managed/ManagedRules';

const Sessions = lazy(() => import('../sessions/SessionsPage'));
import { useCandidate } from '../../candidate/CandidateContext';
import { NeedCandidate } from '../../candidate/ConfigSelector';
import { Card, Checkbox, ErrorState } from '../../design-system';
import { PacketForm } from './PacketForm';
import { ProdPath, SimPath } from './PacketPath';
import { PolicyList } from './PolicyList';

const TABS = [
  { id: 'rules', label: 'Rules' },
  { id: 'painel', label: 'Regras do painel' },
  { id: 'nat', label: 'NAT' },
  { id: 'mangle', label: 'Mangle' },
  { id: 'raw', label: 'Raw' },
  { id: 'services', label: 'Serviços' },
  { id: 'address-lists', label: 'Address Lists' },
  { id: 'connections', label: 'Conexões' },
  { id: 'explicar', label: 'Por que passou?' },
  { id: 'candidato', label: 'Candidato', candidate: true },
  { id: 'simular', label: 'Simular', candidate: true },
] as const;
type TabId = (typeof TABS)[number]['id'];
const LEGACY: Record<string, TabId> = { simular: 'simular', explicar: 'explicar' };

/** Firewall: área operacional com tabs fixas e URLs limpas (/firewall/rules, /firewall/nat, …). Abre no OBSERVADO. */
export default function FirewallPage() {
  const [sp] = useSearchParams();
  const params = useParams();
  const nav = useNavigate();
  const legacy = LEGACY[sp.get('aba') ?? ''] ?? (sp.get('novo') ? 'candidato' : undefined);
  const tab: TabId = (TABS.find((t) => t.id === params.tab)?.id ?? legacy ?? 'rules') as TabId;
  const view = useFirewallView();
  const go = (t: TabId, q?: string) => nav(`/firewall/${t}${q ? `?q=${encodeURIComponent(q)}` : ''}`);
  const s = view.data?.summary;
  return (
    <div className="mx-auto flex max-w-[1800px] flex-col gap-3 px-4 pb-24 pt-4">
      <header className="flex flex-wrap items-center gap-3">
        <span className="grid size-9 place-items-center rounded-lg bg-surface-2 text-fg-strong shadow-[inset_0_0_0_1px_var(--border-subtle)]"><Shield className="size-[18px]" /></span>
        <div className="min-w-0">
          <h1 className="m-0 text-[18px] font-semibold tracking-tight text-fg-strong">Firewall</h1>
          <p className="m-0 text-[12.5px] text-fg-secondary">Ruleset real do host (nftables), na ordem de avaliação. Regras do painel: escrita em produção com desfazer automático.</p>
        </div>
        <span className="flex-1" />
        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-fg-tertiary">
          <SemBadge sem="inspect">observado</SemBadge>
          <Tip content="Edições ficam no candidato; nada é aplicado ao firewall."><span><SemBadge sem="candidate">candidato</SemBadge></span></Tip>
          <Tip content="Diff candidato × versões: Histórico → Comparar."><a href="/historico" className="no-underline"><SemBadge sem="info">diff</SemBadge></a></Tip>
          {s && <span>{s.tables} tabelas · {s.rules} regras · {s.opaque} opacas</span>}
          {s?.conflict && <Tip content={`Gerenciadores: ${s.owners.join(', ')}`}><span><SemBadge sem="alert">{s.ownership}</SemBadge></span></Tip>}
          {view.data?.collected_at && <span>· snapshot {ago(view.data.collected_at)}</span>}
        </div>
      </header>

      <nav className="sticky top-[var(--topbar-h)] z-[5] -mx-4 flex items-center gap-0.5 overflow-x-auto border-b border-subtle bg-[color-mix(in_oklab,var(--canvas)_92%,transparent)] px-4 backdrop-blur" role="tablist" aria-label="Firewall">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => go(t.id)}
            className={cn('relative h-10 shrink-0 px-3 text-[12.5px] font-medium transition-colors', tab === t.id ? 'text-fg-strong' : 'text-fg-secondary hover:text-fg', 'candidate' in t && 'text-candidate')}>
            {t.label}
            {tab === t.id && <motion.span layoutId="fw-tab" className="absolute inset-x-2 -bottom-px h-0.5 rounded bg-accent" transition={{ type: 'spring', stiffness: 520, damping: 40 }} />}
          </button>
        ))}
      </nav>

      {['rules', 'nat', 'mangle', 'raw', 'services', 'address-lists'].includes(tab) && view.isLoading && (
        <div className="space-y-1.5">{Array.from({ length: 10 }).map((_, i) => <Shimmer key={i} className="h-7" />)}</div>
      )}
      {['rules', 'nat', 'mangle', 'raw', 'services', 'address-lists'].includes(tab) && view.error && <ErrorState error={view.error} what="ler o ruleset observado" onRetry={() => void view.refetch()} />}
      {view.data && tab === 'rules' && <RulesExplorer key="filter" view={view.data} kind="filter" title="Regras de filtro" initialQuery={sp.get('q') ?? ''} />}
      {view.data && tab === 'nat' && <RulesExplorer key="nat" view={view.data} kind="nat" title="NAT (SNAT/DNAT/masquerade/redirect)" initialQuery={sp.get('q') ?? ''} />}
      {view.data && tab === 'mangle' && <RulesExplorer key="mangle" view={view.data} kind="mangle" title="Mangle (marcas)" />}
      {view.data && tab === 'raw' && (view.data.summary.raw_tables === 0
        ? <NotAvailable title="Tabela raw: NOT AVAILABLE" why="O ruleset observado não possui tabela raw (ip/ip6 raw ou chain de prioridade raw)." next="Nada a exibir; nenhuma abstração é inventada." />
        : <RulesExplorer key="raw" view={view.data} kind="raw" title="Raw" />)}
      {view.data && tab === 'services' && <ServicesTab view={view.data} onFilter={(p) => go('rules', p)} />}
      {view.data && tab === 'address-lists' && <AddressLists view={view.data} />}
      {tab === 'painel' && <ManagedRules />}
      {tab === 'connections' && <Sessions />}
      {tab === 'explicar' && <WhyTab />}
      {tab === 'candidato' && <PolicyList openNew={!!sp.get('novo')} query={sp.get('q') ?? ''} />}
      {tab === 'simular' && <SimTab />}
    </div>
  );
}

function NotAvailable({ title, why, next }: { title: string; why: string; next: string }) {
  return (
    <div className="flex items-start gap-3 rounded-[10px] bg-surface-1 p-6 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
      <Info className="mt-0.5 size-5 text-fg-tertiary" />
      <div><div className="text-[13px] font-medium text-fg-strong">{title}</div><div className="text-[12px] text-fg-secondary">{why}</div><div className="mt-0.5 text-[12px] text-fg-tertiary">{next}</div></div>
    </div>
  );
}

function SimTab() {
  const { configId, doc } = useCandidate();
  const sim = useSimulate(configId);
  if (!configId || !doc) return <NeedCandidate />;
  const ifaces = Array.from(new Set(doc.zones.flatMap((z) => z.interfaces)));
  return (
    <Card title="Simular tráfego contra o CANDIDATO">
      <PacketForm ifaces={ifaces} zones={doc.zones.map((z) => z.name)} onSubmit={(p) => sim.mutate(p)} busy={sim.isPending} />
      <div style={{ marginTop: 16 }}>
        {sim.error && <ErrorState error={sim.error} what="simular" />}
        {sim.data && <SimPath r={sim.data} />}
      </div>
    </Card>
  );
}

function WhyTab() {
  const ex = useProdExplain();
  const ifs = useInterfaces();
  const [adv, setAdv] = useState(false);
  return (
    <Card title="Por que este tráfego passou ou foi bloqueado? (firewall real, somente leitura)">
      <p className="small muted">Avalia o snapshot observado (regras, rotas, policy routing) sem tocar no kernel. Cada base chain do hook é mostrada por prioridade e dono.</p>
      <PacketForm
        ifaces={(ifs.data?.items ?? []).map((i) => i.name)}
        initial={{ src: '172.16.0.50', dst: '8.8.8.8', proto: 'TCP', dport: 443 }}
        onSubmit={(p) => ex.mutate({ src: p.src, dst: p.dst, proto: p.proto, dport: p.dport, sport: 40000, in_iface: p.in_iface, icmp_type: p.icmp_type, ct_state: p.ct_state })}
        busy={ex.isPending}
      />
      <Checkbox label="Avançado (handles, prioridades, regra completa)" checked={adv} onChange={(e) => setAdv(e.target.checked)} />
      <div style={{ marginTop: 16 }}>
        {ex.error && <ErrorState error={ex.error} what="explicar o caminho" />}
        {ex.data && <ProdPath r={ex.data} advanced={adv} />}
      </div>
    </Card>
  );
}
