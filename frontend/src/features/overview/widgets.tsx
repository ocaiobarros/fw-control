import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useDrift, useObservedVpn, useOwnership, useTop } from '../../api/observed';
import { useResources, useTimeline } from '../../api/system';
import { useLive } from '../../components/LiveContext';
import { IncidentCard } from '../../components/Cards';
import { BarList, MetricCard, QueryView, SeriesChart, StatusBadge, Unknown } from '../../design-system';
import { bits, bytes, num, pct, raw } from '../../lib/format';

export type WidgetId = 'traffic' | 'conntrack' | 'health' | 'topsrc' | 'topdst' | 'drift' | 'vpn' | 'resources' | 'incidents';
export const WIDGETS: { id: WidgetId; title: string; perm: string }[] = [
  { id: 'traffic', title: 'Tráfego (ao vivo)', perm: 'network.read' },
  { id: 'conntrack', title: 'Conntrack', perm: 'system.read' },
  { id: 'health', title: 'Saúde por plano', perm: 'dashboard.read' },
  { id: 'topsrc', title: 'Top origens', perm: 'intel.read' },
  { id: 'topdst', title: 'Top destinos', perm: 'intel.read' },
  { id: 'drift', title: 'Drift e ownership', perm: 'policy.read' },
  { id: 'vpn', title: 'Sessões VPN', perm: 'vpn.read' },
  { id: 'resources', title: 'CPU / RAM / Disco', perm: 'system.read' },
  { id: 'incidents', title: 'Eventos recentes', perm: 'audit.read' },
];

export function Widget({ id }: { id: WidgetId }) {
  switch (id) {
    case 'traffic':
      return <Traffic />;
    case 'conntrack':
      return <Conntrack />;
    case 'health':
      return <HealthW />;
    case 'topsrc':
      return <Top by="src" />;
    case 'topdst':
      return <Top by="dst" />;
    case 'drift':
      return <DriftW />;
    case 'vpn':
      return <VpnW />;
    case 'resources':
      return <ResourcesW />;
    case 'incidents':
      return <Incidents />;
    default:
      return null;
  }
}

function Traffic() {
  const { history, stream } = useLive();
  const data = useMemo(
    () =>
      history.map((s) => {
        const r = s.rates ? Object.values(s.rates) : null;
        return {
          ts: s.ts,
          rx: r ? r.reduce((a, x) => a + x.rx_bps, 0) : null,
          tx: r ? r.reduce((a, x) => a + x.tx_bps, 0) : null,
        };
      }),
    [history],
  );
  if (!data.length) return <div className="small muted">{stream === 'LIVE' ? 'Aguardando amostras…' : 'Sem stream ao vivo (telemetria ausente ≠ zero).'}</div>;
  const last = data[data.length - 1];
  return (
    <div className="col">
      <div className="row small">
        <span title={raw(last.rx, 'bit/s')}>RX total {bits(last.rx)}</span>
        <span title={raw(last.tx, 'bit/s')}>TX total {bits(last.tx)}</span>
      </div>
      <SeriesChart data={data} series={[{ key: 'rx', label: 'RX' }, { key: 'tx', label: 'TX' }]} format={(v) => bits(v)} />
    </div>
  );
}

function Conntrack() {
  const r = useResources();
  return (
    <QueryView q={r} what="ler conntrack">
      {(d) =>
        d.conntrack ? (
          <MetricCard label="Entradas" value={num(d.conntrack.count)} sub={`máx ${num(d.conntrack.max)} · ${pct((100 * d.conntrack.count) / d.conntrack.max)}`} />
        ) : (
          <Unknown />
        )
      }
    </QueryView>
  );
}

function HealthW() {
  const { snapshot } = useLive();
  if (!snapshot) return <Unknown text="sem snapshot ao vivo" />;
  return (
    <div className="col">
      <StatusBadge status={snapshot.overall} label={`Global: ${snapshot.overall}`} />
      {Object.entries(snapshot.subsystems).map(([k, v]) => (
        <div key={k} className="row between small">
          <span>{k}</span>
          <StatusBadge status={v} />
        </div>
      ))}
    </div>
  );
}

function Top({ by }: { by: 'src' | 'dst' }) {
  const q = useTop(by);
  return (
    <QueryView q={q} what="calcular top">
      {(d) =>
        d.items.length ? (
          <div className="col">
            {!d.accounting.bytes_available && <span className="muted small" title={d.warning ?? ''}>Por sessões · bytes N/A (conntrack sem contabilização)</span>}
            <BarList items={d.items.slice(0, 8).map((i) => ({ key: i.key, value: i.sessions, label: `${i.key} (${num(i.sessions)} sessões)` }))} format={num} />
          </div>
        ) : (
          <Unknown text="nenhuma sessão na amostra mais recente" />
        )
      }
    </QueryView>
  );
}

function DriftW() {
  const d = useDrift();
  const o = useOwnership();
  return (
    <div className="col">
      <QueryView q={d} what="ler drift">{(x) => <StatusBadge status={x.state} label={`Ruleset: ${x.state}`} />}</QueryView>
      <QueryView q={o} what="ler ownership">
        {(x) => (
          <div className="small">
            <StatusBadge status={x.conflict ? 'WARNING' : 'OK'} label={x.classification} />
            {x.conflict && <div className="muted">{x.conflict}: {x.managers.length} gerenciadores. Nada é consolidado automaticamente.</div>}
          </div>
        )}
      </QueryView>
    </div>
  );
}

function VpnW() {
  const v = useObservedVpn();
  return (
    <QueryView q={v} what="ler VPN">
      {(x) => <MetricCard label="Clientes conectados" value={num(x.openvpn.clients.length)} sub={<Link to="/vpn">Ver VPN</Link>} />}
    </QueryView>
  );
}

function ResourcesW() {
  const r = useResources();
  return (
    <QueryView q={r} what="ler recursos">
      {(d) => (
        <div className="col small">
          <span>Load: {d.load.map((x) => x.toFixed(2)).join(' / ')} ({d.cpus ?? '?'} CPUs)</span>
          <span>RAM disponível: {bytes(d.mem.available)} de {bytes(d.mem.total)}</span>
          <span>Disco livre: {bytes(d.disk.free)} (reserva {bytes(d.disk.reserve_bytes)})</span>
          {!d.disk.within_reserve && <StatusBadge status="DEGRADED" label="Analytics em SHED (reserva de disco)" />}
        </div>
      )}
    </QueryView>
  );
}

function Incidents() {
  const t = useTimeline(30);
  return <QueryView q={t} what="ler eventos">{(d) => <div className="col">{d.items.slice(0, 5).map((i, idx) => <IncidentCard key={`${i.ts}-${idx}`} item={i} />)}</div>}</QueryView>;
}
