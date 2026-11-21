// Formatting helpers. `null`/`undefined` NEVER become 0: callers render "sem dados".
import type { Nullable } from './api/types';

export const NO_DATA = 'sem dados';

export function has<T>(v: Nullable<T>): v is T {
  return v !== null && v !== undefined && !(typeof v === 'number' && Number.isNaN(v));
}

const nf = new Intl.NumberFormat('pt-BR');
const nf1 = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

export function fmtNum(v: Nullable<number>): string {
  return has(v) ? nf.format(v) : NO_DATA;
}

function scaled(v: number, units: string[], base: number): string {
  let i = 0;
  let x = Math.abs(v);
  while (x >= base && i < units.length - 1) {
    x /= base;
    i += 1;
  }
  return `${v < 0 ? '-' : ''}${nf1.format(x)} ${units[i]}`;
}

export function fmtBytes(v: Nullable<number>): string {
  return has(v) ? scaled(v, ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'], 1024) : NO_DATA;
}

export function fmtBps(v: Nullable<number>): string {
  return has(v) ? scaled(v, ['b/s', 'kb/s', 'Mb/s', 'Gb/s', 'Tb/s'], 1000) : NO_DATA;
}

export function fmtPps(v: Nullable<number>): string {
  return has(v) ? `${scaled(v, ['', 'k', 'M', 'G'], 1000).trim()} pps` : NO_DATA;
}

export function fmtPct(v: Nullable<number>): string {
  return has(v) ? `${nf1.format(v)}%` : NO_DATA;
}

export function fmtDate(v: Nullable<string>): string {
  if (!has(v) || v === '') return NO_DATA;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  return d.toLocaleString('pt-BR', { timeZone: 'UTC', hour12: false }) + ' UTC';
}

/** Days from now until an RFC 3339 date (negative = past). */
export function daysUntil(v: Nullable<string>): number | null {
  if (!has(v)) return null;
  const t = new Date(v).getTime();
  if (Number.isNaN(t)) return null;
  return Math.floor((t - Date.now()) / 86_400_000);
}

export function shortHash(v: Nullable<string>): string {
  return has(v) && v ? `${v.slice(0, 12)}…` : NO_DATA;
}

export function joinOr(list: Nullable<string[]>, empty = 'qualquer'): string {
  return list && list.length ? list.join(', ') : empty;
}
