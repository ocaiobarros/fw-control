import type { ReactNode } from 'react';

export type Tone = 'ok' | 'warn' | 'crit' | 'info' | 'observed' | 'candidate' | 'unknown' | 'neutral';

export function Badge({ tone = 'neutral', children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span className={`badge ${tone}`} title={title}>
      {children}
    </span>
  );
}

const OK = ['OPERATIONAL', 'HEALTHY', 'UP', 'PASS', 'PASS_OBSERVED', 'OK', 'IN_SYNC', 'ACCEPT', 'VALID', 'EQUIVALENT', 'COMMITTED', 'RESTORED', 'LIVE', 'LOW', 'APPROVED', 'TESTED', 'IMPLEMENTED', 'NORMAL'];
const WARN = ['ATTENTION', 'DEGRADED', 'WARNING', 'POTENTIAL_DEVIATION', 'RECOVERING', 'HIGH_RISK', 'MEDIUM', 'HIGH', 'DRIFT_DETECTED', 'RECONNECTING', 'UNVERIFIED', 'PENDING', 'RATE_LIMIT', 'ELEVATED', 'SUSPICIOUS', 'DNS_DEGRADED', 'MAINTENANCE', 'DRAIN', 'ROLLING_BACK', 'EXPIRING'];
const CRIT = ['CRITICAL', 'DOWN', 'FAILED', 'ERROR', 'BLOCK_APPLY', 'DROP', 'REJECT', 'REVOKED', 'OFFLINE', 'QUARANTINED', 'UNDER_ATTACK', 'SATURATED', 'REJECTED', 'EXPIRED', 'BLACKHOLE', 'BLOCKED'];
const UNKNOWN = ['UNKNOWN', 'NOT_OBSERVED', 'NOT_APPLICABLE', 'NOT_RUN', 'NOT_IMPLEMENTED', 'CONDITIONAL', 'N/A', 'UNCERTAIN', 'OPAQUE_UNMANAGED', 'NOT_REPRESENTABLE'];

export function toneOf(status: string): Tone {
  const s = status.toUpperCase();
  if (s === 'OBSERVED') return 'observed';
  if (s === 'CANDIDATE' || s === 'STAGED') return 'candidate';
  if (OK.includes(s)) return 'ok';
  if (WARN.includes(s)) return 'warn';
  if (CRIT.includes(s)) return 'crit';
  if (UNKNOWN.includes(s)) return 'unknown';
  return 'neutral';
}

const ICON: Record<Tone, string> = { ok: '✓', warn: '!', crit: '×', info: 'i', observed: '◉', candidate: '●', unknown: '?', neutral: '•' };

/** Status is NEVER conveyed by color alone: icon + text always (§336). */
export function StatusBadge({ status, label, applying = false }: { status: string | null | undefined; label?: string; applying?: boolean }) {
  const s = status ?? 'UNKNOWN';
  const tone = applying ? 'info' : toneOf(s);
  return (
    <span className={`badge ${tone}`} role="status">
      {applying ? <span className="spin" aria-hidden style={{ width: 10, height: 10 }} /> : <span aria-hidden>{ICON[tone]}</span>}
      {label ?? s}
    </span>
  );
}

/** OBSERVADO (real host, read-only) vs CANDIDATO (draft) — mandatory on every operational screen (§436). */
export function SourceBadge({ source }: { source: 'OBSERVED' | 'CANDIDATE' }) {
  return source === 'OBSERVED' ? (
    <Badge tone="observed" title="Estado real do host (somente leitura)">◉ OBSERVADO</Badge>
  ) : (
    <Badge tone="candidate" title="Configuração candidata: nada é aplicado ao host">● CANDIDATO</Badge>
  );
}
