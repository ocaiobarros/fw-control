import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useSimulate } from '../../api/config';
import { useInterfaces, useProdExplain } from '../../api/observed';
import { useCandidate } from '../../candidate/CandidateContext';
import { NeedCandidate } from '../../candidate/ConfigSelector';
import { PageHeader } from '../../components/PageHeader';
import { Card, Checkbox, ErrorState, Input, Tabs } from '../../design-system';
import { ObservedRuleset } from './ObservedRuleset';
import { PacketForm } from './PacketForm';
import { ProdPath, SimPath } from './PacketPath';
import { PolicyList } from './PolicyList';

export default function FirewallPage() {
  const [sp] = useSearchParams();
  const initial = sp.get('aba') === 'simular' ? 'sim' : sp.get('aba') === 'explicar' ? 'why' : sp.get('q') ? 'obs' : 'cand';
  const [tab, setTab] = useState(initial);
  return (
    <div className="page">
      <PageHeader title="Firewall" source="BOTH" gate="FIREWALL_POLICY" gateLabel="Políticas" subtitle="Regras observadas no host (somente leitura) e regras candidatas. Reordenar/editar altera só o candidato." />
      <Tabs
        tabs={[{ id: 'cand', label: 'Políticas (candidato)' }, { id: 'obs', label: 'Observado' }, { id: 'sim', label: 'Simular tráfego (candidato)' }, { id: 'why', label: 'Por que passou/bloqueou? (produção)' }]}
        active={tab}
        onChange={setTab}
      >
        {tab === 'cand' && <PolicyList openNew={!!sp.get('novo')} query={sp.get('q') ?? ''} />}
        {tab === 'obs' && <ObservedTab q={sp.get('q') ?? ''} />}
        {tab === 'sim' && <SimTab />}
        {tab === 'why' && <WhyTab />}
      </Tabs>
    </div>
  );
}

function ObservedTab({ q }: { q: string }) {
  const [f, setF] = useState(q);
  return (
    <div className="col">
      <Input aria-label="Filtrar regras observadas" placeholder="Filtrar (texto da regra ou comentário)…" value={f} onChange={(e) => setF(e.target.value)} />
      <ObservedRuleset filter={f} />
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
