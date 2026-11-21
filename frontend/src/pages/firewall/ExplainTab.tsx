import { useState } from 'react';
import { api, errorMessage } from '../../api/client';
import type { ExplainChain, ExplainRequest, ExplainResponse, ExplainStage } from '../../api/types';
import { Badge, Card, KeyValue, Notice, SourceBadge } from '../../components/ui';
import { PacketForm, type PacketInput } from './PacketForm';
import { PathPipeline, VerdictBadge, verdictTone, type PathStep } from './PathView';

function ChainDetail({ c }: { c: ExplainChain }) {
  const uncertain = c.steps.some((s) => s.result === 'UNCERTAIN');
  return (
    <details className={`chain ${uncertain ? 'chain-uncertain' : ''}`}>
      <summary>
        <span className="mono">{c.base_chain}</span>
        <span className="muted">priority {c.priority}</span>
        <Badge>{c.owner}</Badge>
        <VerdictBadge v={c.verdict} />
        {uncertain && <Badge tone="warn">INCERTO</Badge>}
        <span className="muted">{c.steps.length} passos</span>
      </summary>
      <div className="table-wrap">
        <table className="table table-compact">
          <thead>
            <tr>
              <th scope="col">Tabela / chain</th>
              <th scope="col">Handle</th>
              <th scope="col">Regra</th>
              <th scope="col">Dono</th>
              <th scope="col">Resultado</th>
              <th scope="col">Detalhe</th>
            </tr>
          </thead>
          <tbody>
            {c.steps.map((s, i) => (
              <tr key={i} className={s.result === 'UNCERTAIN' ? 'row-uncertain' : s.result === 'OPAQUE_SIDE_EFFECT' ? 'row-opaque' : ''}>
                <td className="mono">
                  {s.table} / {s.chain}
                </td>
                <td className="num">{s.handle ?? '—'}</td>
                <td>
                  <code className="rule-src">{s.rule}</code>
                </td>
                <td>{s.owner}</td>
                <td>
                  <VerdictBadge v={s.result} />
                </td>
                <td className="small">{s.detail || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function StageCard({ s }: { s: ExplainStage }) {
  const head = s.verdict ?? s.decision ?? null;
  return (
    <div className={`stage-card ${s.uncertain ? 'stage-uncertain' : ''}`}>
      <h4>
        {s.stage} {head && <VerdictBadge v={head} />} {s.uncertain && <Badge tone="warn">INCERTO</Badge>}
      </h4>
      {s.route && (
        <p className="mono small">
          rota: {String(s.route.dst ?? 'default')} {s.route.dev ? `dev ${String(s.route.dev)}` : ''}{' '}
          {s.route.gateway ? `via ${String(s.route.gateway)}` : ''}
        </p>
      )}
      {s.trace && s.trace.length > 0 && (
        <ul className="trace small mono">
          {s.trace.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      )}
      {s.nat && (
        <p className="small">
          NAT: <Badge tone="info">{s.nat.kind}</Badge> {s.nat.addr ?? ''}
          {s.nat.port ? `:${s.nat.port}` : ''}
        </p>
      )}
      {s.chains && s.chains.length > 0 && (
        <div className="chains">
          {s.chains.map((c, i) => (
            <ChainDetail key={i} c={c} />
          ))}
        </div>
      )}
      {s.chains && s.chains.length === 0 && <p className="muted small">Nenhuma base chain neste hook.</p>}
    </div>
  );
}

function toPipeline(req: ExplainRequest, r: ExplainResponse): PathStep[] {
  const find = (re: RegExp) => r.stages.filter((s) => re.test(s.stage));
  const filters = find(/filter/);
  const routing = find(/^routing/)[0];
  const dnatStage = find(/dnat|prerouting\/nat/)[0];
  const snatStage = find(/snat|postrouting/)[0];
  const filterVerdict = filters.length ? filters.map((f) => `${f.stage.split('/')[0]}: ${String(f.verdict ?? '—')}`).join(' · ') : null;
  const filterBad = filters.some((f) => ['drop', 'reject'].includes(String(f.verdict ?? '').toLowerCase()));
  return [
    { key: 'ingress', label: 'Ingress', result: req.in_iface, tone: 'neutral' },
    {
      key: 'ct',
      label: 'Conntrack',
      result: req.ct_state ?? 'new',
      tone: 'neutral',
      detail: 'estado informado; a tabela conntrack real não é consultada',
    },
    { key: 'dnat', label: 'DNAT', result: dnatStage ? r.dnat ?? 'sem tradução' : null, tone: r.dnat ? 'info' : 'neutral' },
    { key: 'routing', label: 'Roteamento', result: routing ? String(routing.decision ?? '—') : null, tone: verdictTone(routing?.decision), detail: r.egress ? `saída: ${r.egress}` : undefined },
    { key: 'filter', label: 'Filtro', result: filterVerdict, tone: filterBad ? 'crit' : filters.length ? 'ok' : 'neutral' },
    { key: 'snat', label: 'SNAT', result: snatStage ? r.snat ?? 'sem tradução' : null, tone: r.snat ? 'info' : 'neutral' },
    { key: 'final', label: 'Final', result: r.final ?? 'indeterminado', tone: r.uncertain ? 'warn' : verdictTone(r.final) },
  ];
}

export function ExplainTab() {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<{ req: ExplainRequest; r: ExplainResponse } | null>(null);

  const run = async (p: PacketInput) => {
    setBusy(true);
    setErr(null);
    setRes(null);
    const req: ExplainRequest = {
      src: p.src.trim(),
      dst: p.dst.trim(),
      proto: p.proto,
      in_iface: p.in_iface.trim(),
      ct_state: p.ct_state,
    };
    if (p.proto === 'TCP' || p.proto === 'UDP') req.dport = Number(p.dport || 0);
    if (p.proto === 'ICMP' || p.proto === 'ICMPV6') req.icmp_type = p.icmp_type;
    try {
      setRes({ req, r: await api.post<ExplainResponse>('/observed/explain', req) });
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="row">
        <SourceBadge source="OBSERVED" />
        <span className="muted">
          Avaliação sobre o snapshot somente leitura do ruleset, rotas e <code>ip rule</code> de produção. Nenhum pacote é
          injetado.
        </span>
      </div>
      <Card title="Pacote a explicar">
        <PacketForm onSubmit={run} busy={busy} requireIface submitLabel="Explicar caminho" />
      </Card>
      {err && (
        <div className="state state-error" role="alert">
          {err}
        </div>
      )}
      {res && (
        <Card title={<>Veredito observado: <VerdictBadge v={res.r.final} /></>}>
          {res.r.uncertain && (
            <Notice tone="crit">
              <strong>RESULTADO INCERTO.</strong> Ao menos uma regra depende de informação que o explicador não consegue
              avaliar (ex.: fwmark, sets dinâmicos, regras OPAQUE). O veredito acima pode não refletir o comportamento real —
              confira os passos marcados como INCERTO.
            </Notice>
          )}
          <PathPipeline steps={toPipeline(res.req, res.r)} />
          <KeyValue
            rows={[
              ['DNAT', res.r.dnat ?? '—'],
              ['Saída', res.r.egress ?? '—'],
              ['SNAT', res.r.snat ?? '—'],
            ]}
          />
          <h3>Etapas</h3>
          {res.r.stages.map((s, i) => (
            <StageCard key={i} s={s} />
          ))}
        </Card>
      )}
    </>
  );
}
