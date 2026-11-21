import { useState, type FormEvent } from 'react';
import { useSteering } from '../../api/config';
import { useCandidate } from '../../candidate/CandidateContext';
import { Badge, Button, DataTable, Input, Select, StatusBadge } from '../../design-system';
import { isIp } from '../../lib/net';
import { ms, num, pct } from '../../lib/format';
import { PROFILES } from './profiles';

/** "Por que usou este link?" (§263): explainable reasons with numbers — never "a IA escolheu". */
export function SteeringExplainer() {
  const { configId } = useCandidate();
  const m = useSteering(configId);
  const [f, setF] = useState({ src: '10.10.1.55', dst: '52.113.1.1', proto: 'UDP', dport: 3478, profile: '' });
  const valid = isIp(f.src) && isIp(f.dst);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    m.mutate({ src: f.src, dst: f.dst, proto: f.proto, dport: f.dport, profile: f.profile || undefined });
  };
  const r = m.data;
  return (
    <div className="col">
      <form className="row" onSubmit={submit} style={{ alignItems: 'flex-end' }}>
        <Input label="Origem" value={f.src} onChange={(e) => setF({ ...f, src: e.target.value.trim() })} error={f.src && !isIp(f.src) ? 'IP inválido' : undefined} />
        <Input label="Destino" value={f.dst} onChange={(e) => setF({ ...f, dst: e.target.value.trim() })} error={f.dst && !isIp(f.dst) ? 'IP inválido' : undefined} />
        <Select label="Protocolo" value={f.proto} onChange={(e) => setF({ ...f, proto: e.target.value })} options={['TCP', 'UDP', 'ICMP', 'ICMPV6'].map((x) => ({ value: x, label: x }))} />
        <Input label="Porta" type="number" value={f.dport} onChange={(e) => setF({ ...f, dport: Number(e.target.value) })} />
        <Select label="Perfil (opcional)" value={f.profile} onChange={(e) => setF({ ...f, profile: e.target.value })} placeholder="pela política" options={PROFILES.map((p) => ({ value: p, label: p }))} />
        <Button type="submit" variant="primary" disabled={!valid || !configId} disabledReason="Informe IPs válidos e selecione um candidato" loading={m.isPending}>Explicar</Button>
      </form>
      {m.error && <div className="callout crit" role="alert">Não foi possível explicar a decisão.</div>}
      {r && (
        <div className="col">
          <div className="card">
            <div className="row">
              <span>Link selecionado:</span>
              {r.selected_link ? <Badge tone="ok">✓ {r.selected_link}</Badge> : <Badge tone="crit">× nenhum</Badge>}
              {!r.measured && <Badge tone="unknown">? sem medição (ordem estática)</Badge>}
            </div>
            <dl className="small" style={{ margin: '8px 0 0' }}>
              <div>Política: {r.policy ?? '— (perfil padrão)'} · Perfil: {r.profile} · Preferência: {r.preference}</div>
              {r.routing_table && <div>Tabela: {r.routing_table} · Nexthop: {r.nexthop} · Saída: {r.egress_interface}</div>}
              {r.nat && <div>NAT: {r.nat}</div>}
              {r.flow_stickiness && <div>{r.flow_stickiness}</div>}
              <div><strong>Motivo:</strong> {r.reason}</div>
            </dl>
          </div>
          <DataTable
            rows={r.candidates}
            rowKey={(c) => c.name}
            columns={[
              { key: 'n', header: 'Link', render: (c) => c.name },
              { key: 's', header: 'Estado', render: (c) => <StatusBadge status={c.state} /> },
              { key: 'q', header: 'Score', render: (c) => num(c.score, 1) },
              { key: 'l', header: 'Latência', render: (c) => ms(c.latency_ms) },
              { key: 'j', header: 'Jitter', render: (c) => ms(c.jitter_ms) },
              { key: 'p', header: 'Perda', render: (c) => pct(c.loss_pct, 2) },
              { key: 'e', header: 'Elegível', render: (c) => (c.eligible ? '✓' : `× ${c.why}`) },
            ]}
          />
        </div>
      )}
    </div>
  );
}
