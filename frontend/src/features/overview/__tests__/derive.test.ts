// Dashboard: verdade dos dados + severidade correta (REQ P0-10/P0-11, P2-03, Visual §26-29).
import type { Health, TimelineItem } from '../../../api/types';
import type { LiveSnapshot } from '../../../lib/live';
import { findings, groupEvents, lastDrops, trafficSeries } from '../dashboard/derive';

const snap = (ts: string, rates: LiveSnapshot['rates']): LiveSnapshot => ({ ts, overall: 'OPERATIONAL', subsystems: {}, rates, conntrack: null, drift: 'IN_SYNC', telemetry: 'LIVE' });
const r = (rx: number, tx: number, drops = 0) => ({ rx_bps: rx, tx_bps: tx, rx_pps: 0, tx_pps: 0, rx_drops: drops, tx_drops: 0 });

describe('trafficSeries', () => {
  const now = Date.parse('2026-11-21T22:00:00Z');
  const h = [
    snap('2026-11-21T21:59:50Z', { enp3s0: r(100, 10), lo: r(999, 999) }),
    snap('2026-11-21T21:59:55Z', null),
    snap('2026-11-21T21:59:58Z', { enp3s0: r(300, 30), enp4s0: r(50, 5) }),
  ];
  it('soma interfaces exceto lo', () => {
    expect(trafficSeries(h, null, 60_000, now)[0]).toMatchObject({ rx: 100, tx: 10 });
  });
  it('amostra sem taxas vira null (gap), nunca 0', () => {
    expect(trafficSeries(h, null, 60_000, now)[1]).toMatchObject({ rx: null, tx: null });
  });
  it('filtra por interface e por janela', () => {
    expect(trafficSeries(h, 'enp4s0', 60_000, now).map((p) => p.rx)).toEqual([null, null, 50]);
    expect(trafficSeries(h, null, 3_000, now)).toHaveLength(1);
  });
  it('drops: sem amostra => null', () => {
    expect(lastDrops([])).toBeNull();
    expect(lastDrops([snap('2026-11-21T22:00:00Z', { enp3s0: r(1, 1, 4), lo: r(0, 0, 9) })])).toBe(4);
  });
});

describe('findings', () => {
  const health = (over: Partial<Health['subsystems']>): Health => ({
    overall: 'OPERATIONAL', evaluated_at: '', subsystems: {
      data_plane: { state: 'OPERATIONAL', checks: [{ name: 'rota default presente', ok: true, critical: true }] },
      manageability: { state: 'ATTENTION', checks: [{ name: 'firewall com um único gerenciador', ok: false, detail: 'MULTIPLE_MANAGERS' }, { name: 'adoption gate', ok: null, informational: true }] },
      ...over,
    },
  });
  it('conflito de ownership é ATTENTION, não crítico', () => {
    const f = findings({ health: health({}), stream: 'LIVE' });
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ severity: 'attention', scope: 'Manageability', detail: 'MULTIPLE_MANAGERS' });
  });
  it('falha crítica do data plane vem primeiro', () => {
    const f = findings({ health: health({ data_plane: { state: 'CRITICAL', checks: [{ name: 'rota default presente', ok: false, critical: true }] } }), stream: 'LIVE' });
    expect(f[0].severity).toBe('critical');
  });
  it('accounting OFF e stream offline aparecem; checagem informativa não', () => {
    const f = findings({ health: health({}), stream: 'OFFLINE', accounting: { state: 'OFF', source: 'sysctl', sysctl_value: '0', bytes_available: false, sessions_available: true, flows_with_counters: 0, flows_sampled: 1, message: 'Bytes indisponíveis' } });
    expect(f.map((x) => x.id)).toEqual(expect.arrayContaining(['live', 'acct']));
    expect(f.find((x) => x.title === 'adoption gate')).toBeUndefined();
  });
  it('conntrack ≥ 90% é crítico', () => {
    const f = findings({ resources: { conntrack: { count: 950, max: 1000 } } as never, stream: 'LIVE' });
    expect(f[0]).toMatchObject({ id: 'ct:pct', severity: 'critical' });
  });
});

describe('groupEvents', () => {
  it('agrupa repetições consecutivas com contagem e primeiro/último', () => {
    const it = (ts: string, kind = 'config.drift', summary = 'config.drift'): TimelineItem => ({ ts, kind, summary, source: 'history', data: {} });
    const g = groupEvents([it('2026-11-21T20:00:00Z'), it('2026-11-21T20:01:00Z'), it('2026-11-21T20:02:00Z'), it('2026-11-21T19:00:00Z', 'collector.error', 'x')]);
    expect(g[0]).toMatchObject({ kind: 'config.drift', count: 3, first: '2026-11-21T20:00:00Z', last: '2026-11-21T20:02:00Z' });
    expect(g[1]).toMatchObject({ kind: 'collector.error', count: 1 });
  });
});
