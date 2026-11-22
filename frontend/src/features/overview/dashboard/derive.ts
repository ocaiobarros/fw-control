/* Derivações puras do dashboard. Regra: ausência de dado => null/UNKNOWN, nunca 0. */
import type { Accounting, Health, HealthDimension, Resources, TimelineItem } from '../../../api/types';
import type { LiveSnapshot, LiveStatus } from '../../../lib/live';

export type Severity = 'critical' | 'warning' | 'attention' | 'info';
export interface Finding { id: string; severity: Severity; title: string; detail: string | null; scope: string; href?: string }

const DIM_LABEL: Record<HealthDimension, string> = {
  data_plane: 'Data Plane', manageability: 'Manageability', observability: 'Observability', control_plane: 'Control Plane',
};
const DIM_HREF: Partial<Record<HealthDimension, string>> = { data_plane: '/rede/interfaces', manageability: '/rede/avancado', observability: '/logs' };
const RANK: Record<Severity, number> = { critical: 0, warning: 1, attention: 2, info: 3 };

/** Condições de alta criticidade observadas agora, ordenadas da mais grave para a menos grave. */
export function findings(args: {
  health?: Health | null; resources?: Resources | null; accounting?: Accounting | null; stream: LiveStatus;
}): Finding[] {
  const out: Finding[] = [];
  const h = args.health;
  if (h) {
    (Object.keys(DIM_LABEL) as HealthDimension[]).forEach((dim) => {
      for (const c of h.subsystems[dim]?.checks ?? []) {
        if (c.ok !== false || c.informational) continue;
        const severity: Severity = c.critical ? 'critical' : dim === 'manageability' || c.advisory ? 'attention' : 'warning';
        out.push({ id: `${dim}:${c.name}`, severity, title: c.name, detail: c.detail ?? null, scope: DIM_LABEL[dim], href: DIM_HREF[dim] });
      }
    });
  }
  const ct = args.resources?.conntrack;
  if (ct && ct.max > 0) {
    const p = (100 * ct.count) / ct.max;
    if (p >= 80) out.push({ id: 'ct:pct', severity: p >= 90 ? 'critical' : 'warning', title: 'Tabela conntrack próxima do limite', detail: `${p.toFixed(1)}% (${ct.count}/${ct.max})`, scope: 'Data Plane', href: '/protecao' });
  }
  if (args.stream !== 'LIVE') {
    out.push({ id: 'live', severity: 'warning', title: 'Telemetria ao vivo indisponível', detail: args.stream, scope: 'Observability', href: '/logs' });
  }
  if (args.accounting && !args.accounting.bytes_available) {
    out.push({ id: 'acct', severity: 'info', title: 'Bytes por sessão indisponíveis', detail: args.accounting.message, scope: 'Observability', href: '/inteligencia' });
  }
  return out.sort((a, b) => RANK[a.severity] - RANK[b.severity]);
}

export interface TrafficPoint { t: number; rx: number | null; tx: number | null }

/** Série RX/TX a partir do histórico ao vivo. iface=null => soma das interfaces (exceto lo). Sem taxa => null (gap). */
export function trafficSeries(history: LiveSnapshot[], iface: string | null, windowMs: number, now = Date.now()): TrafficPoint[] {
  return history
    .map((s) => {
      const t = Date.parse(s.ts);
      const rates = s.rates;
      if (!rates) return { t, rx: null, tx: null };
      if (iface) {
        const r = rates[iface];
        return { t, rx: r ? r.rx_bps : null, tx: r ? r.tx_bps : null };
      }
      const list = Object.entries(rates).filter(([n]) => n !== 'lo').map(([, r]) => r);
      if (!list.length) return { t, rx: null, tx: null };
      return { t, rx: list.reduce((a, r) => a + r.rx_bps, 0), tx: list.reduce((a, r) => a + r.tx_bps, 0) };
    })
    .filter((p) => Number.isFinite(p.t) && now - p.t <= windowMs);
}

export function lastValue<T>(arr: T[], pick: (x: T) => number | null): number | null {
  for (let i = arr.length - 1; i >= 0; i--) {
    const v = pick(arr[i]);
    if (v != null) return v;
  }
  return null;
}

/** Drops observados na última amostra (soma rx+tx das interfaces). Sem amostra => null. */
export function lastDrops(history: LiveSnapshot[]): number | null {
  const s = history[history.length - 1];
  if (!s?.rates) return null;
  return Object.entries(s.rates).filter(([n]) => n !== 'lo').reduce((a, [, r]) => a + (r.rx_drops ?? 0) + (r.tx_drops ?? 0), 0);
}

export interface EventGroup { key: string; kind: string; summary: string; count: number; first: string; last: string; source: string }

/** Agrupa eventos idênticos consecutivos (kind+summary) para não exibir N cartões iguais. Ordem: mais recente primeiro. */
export function groupEvents(items: TimelineItem[], limit = 12): EventGroup[] {
  const sorted = [...items].sort((a, b) => (a.ts < b.ts ? 1 : -1));
  const out: EventGroup[] = [];
  for (const it of sorted) {
    const prev = out[out.length - 1];
    if (prev && prev.kind === it.kind && prev.summary === it.summary) {
      prev.count += 1;
      prev.first = it.ts;
      continue;
    }
    if (out.length >= limit) break;
    out.push({ key: `${it.kind}-${it.ts}`, kind: it.kind, summary: it.summary, count: 1, first: it.ts, last: it.ts, source: it.source });
  }
  return out;
}

export function eventSeverity(kind: string): Severity {
  if (/error|denied|fail|critical/i.test(kind)) return 'warning';
  if (/drift|gap/i.test(kind)) return 'attention';
  return 'info';
}
