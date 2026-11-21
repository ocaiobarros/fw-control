import { useState } from 'react';
import type { ConfigDocument, Hysteresis, LinkGroup, Probe, ProbeSet } from '../../api/types';
import { linkOptions } from '../../candidate/refs';
import { Button, Input, MultiSelect, Select } from '../../design-system';
import { probeSetSchema } from '../../schemas/network';
import { t } from '../../i18n';

const H0: Hysteresis = { fail_threshold: 3, success_threshold: 5, hold_down_s: 60, recovery_delay_s: 60, min_stable_s: 120, flap_limit: 4, flap_window_s: 600 };

export function LinkGroupForm({ initial, doc, done }: { initial: LinkGroup | null; doc: ConfigDocument; done: (p: Record<string, unknown> | null) => void }) {
  const [g, setG] = useState({
    name: initial?.name ?? '', kind: initial?.kind ?? ('FAILOVER' as LinkGroup['kind']), members: initial?.members ?? [],
    mode: initial?.mode ?? ('STATIC_PRIORITY' as LinkGroup['mode']), lb_method: initial?.lb_method ?? ('WEIGHTED_PER_FLOW' as LinkGroup['lb_method']),
    hysteresis: initial?.hysteresis ?? H0,
  });
  const h = (k: keyof Hysteresis, label: string, unit = '') => (
    <Input label={`${label}${unit}`} type="number" value={g.hysteresis[k]} onChange={(e) => setG({ ...g, hysteresis: { ...g.hysteresis, [k]: Number(e.target.value) } })} />
  );
  return (
    <div className="col">
      <Input label="Nome" value={g.name} onChange={(e) => setG({ ...g, name: e.target.value })} placeholder="WAN-GROUP-PRIMARY" />
      <Select label="Tipo" value={g.kind} onChange={(e) => setG({ ...g, kind: e.target.value as LinkGroup['kind'] })} options={['FAILOVER', 'LOAD_BALANCE', 'SDWAN'].map((x) => ({ value: x, label: x }))} />
      <MultiSelect label="Links (ordem = prioridade estática)" options={linkOptions(doc)} value={g.members} onChange={(m) => setG({ ...g, members: m })} emptyMeansAny={false} />
      <Select label="Modo" value={g.mode} onChange={(e) => setG({ ...g, mode: e.target.value as LinkGroup['mode'] })}
        options={[{ value: 'STATIC_PRIORITY', label: 'STATIC_PRIORITY (ordem configurada)' }, { value: 'DYNAMIC_QUALITY', label: 'DYNAMIC_QUALITY (engine ranqueia)' }]} />
      {g.kind !== 'FAILOVER' && (
        <Select label="Método" value={g.lb_method} onChange={(e) => setG({ ...g, lb_method: e.target.value as LinkGroup['lb_method'] })}
          options={['WEIGHTED_PER_FLOW', 'ECMP', 'POLICY_BASED', 'APPLICATION_AWARE'].map((x) => ({ value: x, label: x }))}
          hint="Sempre por fluxo (sem packet spray): sessões permanecem no link enquanto ele funcionar." />
      )}
      <fieldset className="card" style={{ border: '1px solid var(--border)' }}>
        <legend className="small muted">Histerese (anti-flapping)</legend>
        <div className="grid cols-3">
          {h('fail_threshold', 'Rodadas p/ DOWN')}
          {h('success_threshold', 'Rodadas p/ RECOVERING')}
          {h('hold_down_s', 'Hold-down', ' (s)')}
          {h('recovery_delay_s', 'Atraso de recuperação', ' (s)')}
          {h('min_stable_s', 'Estabilidade mínima', ' (s)')}
          {h('flap_limit', 'Limite de flaps')}
        </div>
      </fieldset>
      <div className="small muted">{t.ecmpNote}</div>
      <div className="row">
        <Button onClick={() => done(null)}>Cancelar</Button>
        <Button variant="primary" disabled={!g.name || g.members.length === 0} disabledReason="Nome e ao menos 1 link" onClick={() => done(g)}>Salvar no candidato</Button>
      </div>
    </div>
  );
}

const P0: Probe = { kind: 'ICMP', target: '', port: null, query_name: null, expected_status: null, timeout_ms: 1000, weight: 1, role: 'INTERNET' };

export function ProbeSetForm({ initial, done }: { initial: ProbeSet | null; done: (p: Record<string, unknown> | null) => void }) {
  const [s, setS] = useState({
    name: initial?.name ?? '', probes: initial?.probes ?? [], quorum_up: initial?.quorum_up ?? 4, quorum_degraded: initial?.quorum_degraded ?? 3,
    interval_s: initial?.interval_s ?? 10, jitter_pct: initial?.jitter_pct ?? 20,
  });
  const r = probeSetSchema.safeParse(s);
  const issues = r.success ? [] : r.error.issues.map((i) => i.message);
  const setProbe = (i: number, p: Partial<Probe>) => setS({ ...s, probes: s.probes.map((x, j) => (j === i ? { ...x, ...p } : x)) });
  return (
    <div className="col">
      <div className="callout warn small">{t.notMeasured} Probes nunca fazem login, chamadas ou tráfego pesado; usam DNS/TCP/TLS handshake mínimos e com limite de taxa.</div>
      <Input label="Nome" value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} placeholder="CORE_INTERNET" />
      {s.probes.map((p, i) => (
        <div key={i} className="card" style={{ padding: 8 }}>
          <div className="grid cols-4">
            <Select label="Tipo" value={p.kind} onChange={(e) => setProbe(i, { kind: e.target.value as Probe['kind'] })} options={['ICMP', 'TCP_CONNECT', 'DNS_QUERY', 'HTTPS_HEAD', 'UDP'].map((x) => ({ value: x, label: x }))} />
            <Input label="Alvo" value={p.target} onChange={(e) => setProbe(i, { target: e.target.value.trim() })} />
            <Select label="Papel" value={p.role} onChange={(e) => setProbe(i, { role: e.target.value as Probe['role'] })} options={['GATEWAY', 'INTERNET', 'DNS', 'SERVICE'].map((x) => ({ value: x, label: x }))} />
            <Input label="Timeout (ms)" type="number" value={p.timeout_ms} onChange={(e) => setProbe(i, { timeout_ms: Number(e.target.value) })} />
          </div>
          <Button size="sm" variant="ghost" onClick={() => setS({ ...s, probes: s.probes.filter((_, j) => j !== i) })}>Remover probe</Button>
        </div>
      ))}
      <Button size="sm" onClick={() => setS({ ...s, probes: [...s.probes, { ...P0 }] })}>+ Probe</Button>
      <div className="grid cols-4">
        <Input label="Quorum UP" type="number" value={s.quorum_up} onChange={(e) => setS({ ...s, quorum_up: Number(e.target.value) })} />
        <Input label="Quorum DEGRADED" type="number" value={s.quorum_degraded} onChange={(e) => setS({ ...s, quorum_degraded: Number(e.target.value) })} />
        <Input label="Intervalo (s)" type="number" value={s.interval_s} onChange={(e) => setS({ ...s, interval_s: Number(e.target.value) })} />
        <Input label="Jitter de agendamento (%)" type="number" value={s.jitter_pct} onChange={(e) => setS({ ...s, jitter_pct: Number(e.target.value) })} />
      </div>
      {issues.map((m) => <div key={m} className="error small" role="alert">{m}</div>)}
      <div className="row">
        <Button onClick={() => done(null)}>Cancelar</Button>
        <Button variant="primary" disabled={!r.success} disabledReason="Corrija os itens acima" onClick={() => done(s)}>Salvar no candidato</Button>
      </div>
    </div>
  );
}
