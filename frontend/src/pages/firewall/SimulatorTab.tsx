import { useState } from 'react';
import { api, errorMessage } from '../../api/client';
import type { SimulateRequest, SimulateResponse } from '../../api/types';
import { CandidateWorkspace } from '../../candidate/CandidateWorkspace';
import { Card, KeyValue, Notice } from '../../components/ui';
import { PacketForm, type PacketInput } from './PacketForm';
import { PathPipeline, VerdictBadge, verdictTone, type PathStep } from './PathView';

const STAGES: { key: string; label: string; re: RegExp }[] = [
  { key: 'ingress', label: 'Ingress', re: /ingress|zone|iface|interface/i },
  { key: 'conntrack', label: 'Conntrack', re: /conntrack|ct[_ ]?state|^ct\b/i },
  { key: 'dnat', label: 'DNAT', re: /dnat|prerouting|port[_ ]?forward/i },
  { key: 'routing', label: 'Roteamento', re: /rout/i },
  { key: 'filter', label: 'Filtro (política)', re: /filter|policy|forward|input|output|default/i },
  { key: 'snat', label: 'SNAT', re: /snat|masq|postrouting/i },
];

function toPipeline(r: SimulateResponse): PathStep[] {
  const used = new Set<number>();
  const steps: PathStep[] = STAGES.map((s) => {
    const idx = r.steps.findIndex((st, i) => !used.has(i) && s.re.test(st.stage));
    if (idx < 0) return { key: s.key, label: s.label, result: null };
    used.add(idx);
    const st = r.steps[idx];
    return { key: s.key, label: s.label, result: st.result, tone: verdictTone(st.result), detail: st.detail };
  });
  steps.push({ key: 'final', label: 'Final', result: r.final_action, tone: verdictTone(r.final_action), detail: r.reason });
  return steps;
}

function SimulatorBody({ configId, zones }: { configId: string; zones: string[] }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<SimulateResponse | null>(null);

  const run = async (p: PacketInput) => {
    setBusy(true);
    setErr(null);
    setRes(null);
    const body: SimulateRequest = {
      src: p.src.trim(),
      dst: p.dst.trim(),
      proto: p.proto,
      dport: p.proto === 'TCP' || p.proto === 'UDP' ? Number(p.dport || 0) : 0,
      ct_state: p.ct_state,
    };
    if (p.proto === 'ICMP' || p.proto === 'ICMPV6') body.icmp_type = p.icmp_type;
    if (p.in_iface.trim()) body.in_iface = p.in_iface.trim();
    else if (p.in_zone) body.in_zone = p.in_zone;
    try {
      setRes(await api.post<SimulateResponse>(`/configs/${encodeURIComponent(configId)}/simulate`, body));
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Card title="Pacote de teste">
        <PacketForm onSubmit={run} busy={busy} zones={zones} submitLabel="Simular" />
      </Card>
      {err && (
        <div className="state state-error" role="alert">
          {err}
        </div>
      )}
      {res && (
        <Card title={<>Resultado: <VerdictBadge v={res.final_action} /></>}>
          <PathPipeline steps={toPipeline(res)} />
          <KeyValue
            rows={[
              ['Motivo', res.reason || '—'],
              ['Zona de entrada → saída', `${res.ingress_zone ?? '—'} → ${res.egress_zone ?? '—'}`],
              ['Interface de saída', res.egress_iface ?? '—'],
              ['Rota', res.route ?? '—'],
              ['Chain', res.chain ?? '—'],
              ['Política casada', res.matched_policy_name ? `${res.matched_policy_name} (${res.rule_tag ?? res.matched_policy_id ?? ''})` : 'nenhuma (padrão da chain)'],
              ['DNAT / SNAT', `${res.dnat ?? '—'} / ${res.snat ?? '—'}`],
              ['Classe QoS', res.qos_class ?? '—'],
              ['Perfil de segurança', res.security_profile ?? '—'],
              ['Registrado em log', res.logged ? 'Sim' : 'Não'],
            ]}
          />
          <details className="block" open>
            <summary>Passos detalhados ({res.steps.length})</summary>
            <ol className="steps">
              {res.steps.map((s, i) => (
                <li key={i}>
                  <strong>{s.stage}</strong> <VerdictBadge v={s.result} />
                  {s.detail ? <span className="muted"> — {s.detail}</span> : null}
                </li>
              ))}
            </ol>
          </details>
        </Card>
      )}
    </>
  );
}

export function SimulatorTab() {
  return (
    <CandidateWorkspace hideActions>
      {(ctx) => (
        <>
          <Notice tone="info">
            Simulação pura sobre a configuração <strong>candidata</strong> selecionada. Nenhum pacote é gerado e nada é
            consultado no kernel.
          </Notice>
          <SimulatorBody configId={ctx.configId} zones={(ctx.doc?.zones ?? []).map((z) => z.name)} />
        </>
      )}
    </CandidateWorkspace>
  );
}
