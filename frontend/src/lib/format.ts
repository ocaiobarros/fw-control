// Units and human values (§489-490). Missing data is NEVER rendered as 0.
export const NA = 'sem dados';
/** Contador que o host não contabiliza (ex.: nf_conntrack_acct=0): NOT AVAILABLE, nunca 0 B. */
export const COUNTER_NA = 'N/A';

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export function bits(v: number | null | undefined, perSecond = true): string {
  if (!isNum(v)) return NA;
  const u = ['bit', 'kbit', 'Mbit', 'Gbit', 'Tbit'];
  let i = 0;
  let x = v;
  while (x >= 1000 && i < u.length - 1) {
    x /= 1000;
    i += 1;
  }
  const label = perSecond ? ['bps', 'kbps', 'Mbps', 'Gbps', 'Tbps'][i] : u[i];
  return `${x.toLocaleString('pt-BR', { maximumFractionDigits: x < 10 ? 2 : 1 })} ${label}`;
}

export function bytes(v: number | null | undefined): string {
  if (!isNum(v)) return NA;
  const u = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let i = 0;
  let x = v;
  while (x >= 1024 && i < u.length - 1) {
    x /= 1024;
    i += 1;
  }
  return `${x.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${u[i]}`;
}

export const rate = (v: number | null | undefined, unit = 'pps'): string =>
  isNum(v) ? `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${unit}` : NA;

export const num = (v: number | null | undefined, digits = 0): string =>
  isNum(v) ? v.toLocaleString('pt-BR', { maximumFractionDigits: digits }) : NA;

export const pct = (v: number | null | undefined, digits = 1): string =>
  isNum(v) ? `${v.toLocaleString('pt-BR', { maximumFractionDigits: digits })}%` : NA;

export const ms = (v: number | null | undefined): string =>
  isNum(v) ? `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ms` : NA;

/** Exact raw value for tooltips, e.g. "1.240.000.000 bit/s". */
export const raw = (v: number | null | undefined, unit: string): string =>
  isNum(v) ? `${Math.round(v).toLocaleString('pt-BR')} ${unit}` : NA;

const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
/** Backend timestamps are UTC (RFC 3339); shown in the browser timezone. */
export function when(ts: string | null | undefined): string {
  if (!ts) return NA;
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts;
  return d.toLocaleString('pt-BR', { timeZone: tz });
}
export const timezone = tz;

export function ago(ts: string | null | undefined): string {
  if (!ts) return NA;
  const s = Math.round((Date.now() - new Date(ts).getTime()) / 1000);
  if (!Number.isFinite(s)) return NA;
  if (s < 60) return `há ${s}s`;
  if (s < 3600) return `há ${Math.round(s / 60)} min`;
  if (s < 86400) return `há ${Math.round(s / 3600)} h`;
  return `há ${Math.round(s / 86400)} d`;
}

/** Bytes de conntrack: null => "N/A" (contabilização indisponível), jamais "0 B". */
export function ctBytes(v: number | null | undefined): string {
  return isNum(v) ? bytes(v) : COUNTER_NA;
}
