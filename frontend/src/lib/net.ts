// Client-side IP/CIDR helpers for INLINE validation (UX only; the backend is authoritative).
export interface Cidr {
  version: 4 | 6;
  addr: bigint;
  prefix: number;
}

function v4(s: string): bigint | null {
  const p = s.split('.');
  if (p.length !== 4) return null;
  let x = 0n;
  for (const o of p) {
    if (!/^\d{1,3}$/.test(o) || Number(o) > 255) return null;
    x = (x << 8n) + BigInt(Number(o));
  }
  return x;
}

function v6(s: string): bigint | null {
  if (!/^[0-9a-fA-F:.]+$/.test(s) || (s.match(/::/g) ?? []).length > 1) return null;
  const [head, tail] = s.includes('::') ? s.split('::') : [s, undefined];
  const h = head ? head.split(':') : [];
  const t = tail !== undefined && tail !== '' ? tail.split(':') : [];
  const groups = tail === undefined ? h : [...h, ...Array(8 - h.length - t.length).fill('0'), ...t];
  if (groups.length !== 8) return null;
  let x = 0n;
  for (const g of groups) {
    if (!/^[0-9a-fA-F]{1,4}$/.test(g)) return null;
    x = (x << 16n) + BigInt(parseInt(g, 16));
  }
  return x;
}

export function parseIp(s: string): { version: 4 | 6; addr: bigint } | null {
  const a = v4(s.trim());
  if (a !== null) return { version: 4, addr: a };
  const b = v6(s.trim());
  return b !== null ? { version: 6, addr: b } : null;
}

export const isIp = (s: string): boolean => parseIp(s) !== null;

export function parseCidr(s: string): Cidr | null {
  const [ip, len] = s.trim().split('/');
  const p = parseIp(ip ?? '');
  if (!p || len === undefined || !/^\d{1,3}$/.test(len)) return null;
  const prefix = Number(len);
  if (prefix > (p.version === 4 ? 32 : 128)) return null;
  return { version: p.version, addr: p.addr, prefix };
}

export const isCidr = (s: string): boolean => parseCidr(s) !== null;

function bitsOf(v: 4 | 6): bigint {
  return v === 4 ? 32n : 128n;
}

export function network(c: Cidr): bigint {
  const host = bitsOf(c.version) - BigInt(c.prefix);
  return (c.addr >> host) << host;
}

export function overlaps(a: Cidr, b: Cidr): boolean {
  if (a.version !== b.version) return false;
  const p = Math.min(a.prefix, b.prefix);
  const host = bitsOf(a.version) - BigInt(p);
  return a.addr >> host === b.addr >> host;
}

export function contains(c: Cidr, ip: string): boolean {
  const p = parseIp(ip);
  if (!p || p.version !== c.version) return false;
  return overlaps(c, { version: p.version, addr: p.addr, prefix: p.version === 4 ? 32 : 128 });
}

/** Find which named prefixes overlap a candidate prefix (shows the SOURCE of the conflict, §350). */
export function findOverlaps(candidate: string, existing: { label: string; cidr: string }[]): { label: string; cidr: string }[] {
  const c = parseCidr(candidate);
  if (!c) return [];
  return existing.filter((e) => {
    const o = parseCidr(e.cidr);
    return o !== null && overlaps(c, o);
  });
}
