import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type {
  Drift,
  IntelTop,
  Nullable,
  ObservedInterfaces,
  ObservedSessions,
  ObservedVpn,
  Ownership,
  SystemHealth,
  SystemResources,
} from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { useApi } from '../hooks/useApi';
import { fmtBps, fmtBytes, fmtDate, fmtNum, has, shortHash } from '../format';
import { HBar, Legend, Meter, SERIES_COLORS, Sparkline } from '../components/charts';
import { AsyncView, Badge, Card, KeyValue, Notice, PageHeader, StateBadge, Val, healthTone } from '../components/ui';

const HISTORY = 30;
const POLL_MS = 10_000;

const SUBSYSTEM_LABEL: Record<string, string> = {
  data_plane: 'Data Plane',
  control_plane: 'Control Plane',
  observability: 'Observabilidade',
  history: 'Histórico',
  security_plane: 'Security Plane',
  integrations: 'Integrações',
};

function HealthCard() {
  const state = useApi<SystemHealth>('/system/health', 30_000);
  return (
    <Card title="Saúde dos subsistemas">
      <AsyncView state={state}>
        {(h) => (
          <>
            <p>
              Global: <StateBadge state={h.overall} />
            </p>
            <ul className="health-list">
              {Object.entries(h.subsystems).map(([k, s]) => (
                <li key={k}>
                  <details>
                    <summary>
                      <span className={`dot dot-${healthTone(s.state)}`} aria-hidden="true" />
                      {SUBSYSTEM_LABEL[k] ?? k} <StateBadge state={s.state} />
                    </summary>
                    <ul className="checks">
                      {s.checks.map((c) => (
                        <li key={c.name}>
                          <Badge tone={c.ok ? 'ok' : 'crit'}>{c.ok ? 'OK' : 'FALHA'}</Badge> {c.name}
                          {c.detail ? <span className="muted"> — {c.detail}</span> : null}
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              ))}
            </ul>
          </>
        )}
      </AsyncView>
    </Card>
  );
}

type Samples = Record<string, { rx: Nullable<number>[]; tx: Nullable<number>[] }>;

function ThroughputCard() {
  const state = useApi<ObservedInterfaces>('/observed/interfaces', POLL_MS);
  const [samples, setSamples] = useState<Samples>({});
  const [lastAt, setLastAt] = useState<string | null>(null);

  // Accumulate client-side samples for the sparklines (the API returns an instantaneous snapshot).
  useEffect(() => {
    const d = state.data;
    if (!d) return;
    const stamp = d.collected_at ?? String(Date.now());
    if (stamp === lastAt) return;
    setLastAt(stamp);
    setSamples((prev) => {
      const next: Samples = {};
      for (const i of d.items) {
        const p = prev[i.name] ?? { rx: [], tx: [] };
        next[i.name] = { rx: [...p.rx, i.rx_bps].slice(-HISTORY), tx: [...p.tx, i.tx_bps].slice(-HISTORY) };
      }
      return next;
    });
  }, [state.data, lastAt]);

  return (
    <Card title="Throughput por interface" className="span-2">
      <AsyncView state={state} isEmpty={(d) => d.items.length === 0} emptyText="Nenhuma interface observada.">
        {(d) => {
          const max = Math.max(1, ...d.items.flatMap((i) => [i.rx_bps, i.tx_bps].filter(has) as number[]));
          return (
            <>
              <div className="row">
                <Legend
                  items={[
                    { color: SERIES_COLORS.rx, label: 'RX (recebido)' },
                    { color: SERIES_COLORS.tx, label: 'TX (enviado)' },
                  ]}
                />
                <span className="muted small">
                  Coletado {fmtDate(d.collected_at)} · histórico local das últimas {HISTORY} amostras ({POLL_MS / 1000}s)
                </span>
              </div>
              <div className="table-wrap">
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th scope="col">Interface</th>
                      <th scope="col">Estado</th>
                      <th scope="col">RX atual</th>
                      <th scope="col">TX atual</th>
                      <th scope="col">Tendência RX</th>
                      <th scope="col">Tendência TX</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.items.map((i) => (
                      <tr key={i.name}>
                        <th scope="row" className="mono">
                          {i.name}
                        </th>
                        <td>
                          <StateBadge state={i.state} />
                        </td>
                        <td>
                          <HBar value={i.rx_bps} max={max} color={SERIES_COLORS.rx} label={`${i.name} RX`} text={fmtBps(i.rx_bps)} />
                        </td>
                        <td>
                          <HBar value={i.tx_bps} max={max} color={SERIES_COLORS.tx} label={`${i.name} TX`} text={fmtBps(i.tx_bps)} />
                        </td>
                        <td>
                          <Sparkline values={samples[i.name]?.rx ?? []} color={SERIES_COLORS.rx} label={`${i.name} RX`} format={(v) => fmtBps(v)} />
                        </td>
                        <td>
                          <Sparkline values={samples[i.name]?.tx ?? []} color={SERIES_COLORS.tx} label={`${i.name} TX`} format={(v) => fmtBps(v)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          );
        }}
      </AsyncView>
    </Card>
  );
}

function ConntrackCard() {
  const sessions = useApi<ObservedSessions>('/observed/sessions?limit=1&offset=0', 30_000);
  const res = useApi<SystemResources>('/system/resources', 30_000);
  const count = sessions.data?.total;
  const max = res.data?.conntrack?.max;
  const ratio = has(count) && has(max) && max > 0 ? count / max : null;
  return (
    <Card title="Conntrack">
      <AsyncView state={sessions}>
        {() => (
          <>
            <KeyValue
              rows={[
                ['Entradas', <Val key="c" text={fmtNum(count)} />],
                ['Limite (nf_conntrack_max)', <Val key="m" text={fmtNum(max)} />],
              ]}
            />
            <Meter ratio={ratio} label="Uso da tabela conntrack" text={has(ratio) ? `${(ratio * 100).toFixed(1)}%` : 'sem dados'} />
            {!has(max) && <p className="muted small">O limite não é exposto pela API; uso percentual indisponível.</p>}
          </>
        )}
      </AsyncView>
    </Card>
  );
}

function TopCard({ by, title }: { by: 'src' | 'dst'; title: string }) {
  const state = useApi<IntelTop>(`/intel/top?by=${by}`, 60_000);
  return (
    <Card title={title} actions={<Link to="/inteligencia">detalhes</Link>}>
      <AsyncView state={state} isEmpty={(d) => d.items.length === 0} emptyText="Sem dados de inteligência.">
        {(d) => {
          const top = d.items.slice(0, 8);
          const max = Math.max(1, ...top.map((t) => t.bytes).filter(has));
          return (
            <table className="table table-compact">
              <thead>
                <tr>
                  <th scope="col">{by === 'src' ? 'Origem' : 'Destino'}</th>
                  <th scope="col">Sessões</th>
                  <th scope="col">Volume</th>
                </tr>
              </thead>
              <tbody>
                {top.map((t) => (
                  <tr key={t.key}>
                    <td className="mono">{t.key}</td>
                    <td className="num">
                      <Val text={fmtNum(t.sessions)} />
                    </td>
                    <td>
                      <HBar value={t.bytes} max={max} label={t.key} text={fmtBytes(t.bytes)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          );
        }}
      </AsyncView>
    </Card>
  );
}

function DriftCard() {
  const state = useApi<Drift>('/observed/drift', 60_000);
  return (
    <Card title="Drift do ruleset de produção">
      <AsyncView state={state}>
        {(d) => (
          <>
            <p>
              <StateBadge state={d.state} />
            </p>
            {d.state === 'DRIFT_DETECTED' && (
              <Notice tone="warn">O ruleset mudou em relação à baseline. O produto nunca "corrige" a produção.</Notice>
            )}
            <KeyValue
              rows={[
                ['Hash atual', <code key="a">{shortHash(d.current_sha256)}</code>],
                ['Hash baseline', <code key="b">{shortHash(d.baseline_sha256)}</code>],
                ['Coletado', fmtDate(d.collected_at)],
              ]}
            />
          </>
        )}
      </AsyncView>
    </Card>
  );
}

function OwnershipCard() {
  const state = useApi<Ownership>('/observed/ownership', 300_000);
  return (
    <Card title="Propriedade do netfilter">
      <AsyncView state={state}>
        {(o) => (
          <>
            {o.conflict ? <Badge tone="crit">{o.conflict}</Badge> : <Badge tone="ok">sem conflito</Badge>}
            <KeyValue
              rows={[
                ['Classificação', o.classification],
                ['Gerenciadores ativos', o.managers.length ? o.managers.map((m) => (typeof m === 'string' ? m : JSON.stringify(m))).join(', ') : '—'],
                ['Dormentes', o.dormant.length ? o.dormant.map((m) => (typeof m === 'string' ? m : JSON.stringify(m))).join(', ') : '—'],
              ]}
            />
          </>
        )}
      </AsyncView>
    </Card>
  );
}

function VpnCard() {
  const state = useApi<ObservedVpn>('/observed/vpn', 60_000);
  return (
    <Card title="VPN" actions={<Link to="/vpn">detalhes</Link>}>
      <AsyncView state={state}>
        {(v) =>
          v.openvpn ? (
            <div className="big-number">
              <strong>{v.openvpn.clients.length}</strong>
              <span>sessões OpenVPN conectadas</span>
            </div>
          ) : (
            <p className="nodata">sem dados (OpenVPN não observado)</p>
          )
        }
      </AsyncView>
    </Card>
  );
}

export function OverviewPage() {
  const { can } = useAuth();
  return (
    <div className="page">
      <PageHeader title="Visão Geral" source="OBSERVED" />
      <div className="grid">
        <HealthCard />
        <DriftCard />
        <OwnershipCard />
        {can('network.read') && <ThroughputCard />}
        {can('sessions.read') && <ConntrackCard />}
        {can('vpn.read') && <VpnCard />}
        {can('intel.read') && <TopCard by="src" title="Top origens" />}
        {can('intel.read') && <TopCard by="dst" title="Top destinos" />}
      </div>
    </div>
  );
}
