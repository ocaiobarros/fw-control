/* Primitivas visuais 2026 (estilo shadcn, customizadas). Cor = semântica, nunca decoração. */
import * as RTooltip from '@radix-ui/react-tooltip';
import { clsx, type ClassValue } from 'clsx';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { useEffect, type ReactNode } from 'react';
import { twMerge } from 'tailwind-merge';

export function cn(...c: ClassValue[]) {
  return twMerge(clsx(c));
}

export type Sem = 'allow' | 'drop' | 'reject' | 'alert' | 'inspect' | 'info' | 'candidate' | 'unknown';

/** Mapeia estados do backend para semântica visual. Desconhecido nunca vira "ok". */
export function semOf(state: string | null | undefined): Sem {
  const s = (state ?? 'UNKNOWN').toUpperCase();
  if (['OPERATIONAL', 'OK', 'UP', 'IN_SYNC', 'PASS_OBSERVED', 'PASS_BEHAVIORAL', 'LIVE', 'ACCEPT', 'ALLOW', 'ON', 'NORMAL', 'EXPECTED_CHANGE', 'RESOLVED'].includes(s)) return 'allow';
  if (['CRITICAL', 'DOWN', 'DROP', 'FAILED', 'ERROR', 'OFFLINE', 'UNEXPECTED_CHANGE', 'ACTIVE_ERROR'].includes(s)) return 'drop';
  if (['REJECT'].includes(s)) return 'reject';
  if (['ATTENTION', 'DEGRADED', 'DRIFT_DETECTED', 'POTENTIAL_DEVIATION', 'RECONNECTING', 'WARNING', 'OFF'].includes(s)) return 'alert';
  if (['INSPECT', 'VPN', 'OBSERVE_ONLY', 'OBSERVED'].includes(s)) return 'inspect';
  if (['CANDIDATE', 'STAGED'].includes(s)) return 'candidate';
  return 'unknown';
}

const DOT: Record<Sem, string> = {
  allow: 'bg-allow', drop: 'bg-drop', reject: 'bg-reject', alert: 'bg-alert', inspect: 'bg-inspect', info: 'bg-info', candidate: 'bg-candidate', unknown: 'bg-unknown',
};
const TXT: Record<Sem, string> = {
  allow: 'text-allow', drop: 'text-drop', reject: 'text-reject', alert: 'text-alert', inspect: 'text-inspect', info: 'text-info', candidate: 'text-candidate', unknown: 'text-unknown',
};
export const semText = (s: Sem) => TXT[s];
export const semDot = (s: Sem) => DOT[s];

/** Ponto de estado. `live` pulsa (anel) — desligado com reduced-motion. Nunca é o único sinal: sempre acompanha texto. */
export function StatusDot({ sem, live = false, className }: { sem: Sem; live?: boolean; className?: string }) {
  const reduce = useReducedMotion();
  return (
    <span className={cn('relative inline-flex size-2 shrink-0', className)} aria-hidden>
      {live && !reduce && (
        <motion.span
          className={cn('absolute inset-0 rounded-full', DOT[sem])}
          initial={{ scale: 1, opacity: 0.55 }}
          animate={{ scale: 2.6, opacity: 0 }}
          transition={{ duration: 1.8, repeat: Infinity, ease: 'easeOut' }}
        />
      )}
      <span className={cn('relative inline-flex size-2 rounded-full', DOT[sem])} />
    </span>
  );
}

/** Badge semântico compacto (fundo sutil + linha). */
export function SemBadge({ sem, children, className, title }: { sem: Sem; children: ReactNode; className?: string; title?: string }) {
  return (
    <span
      title={title}
      className={cn('inline-flex h-5 items-center gap-1 whitespace-nowrap rounded-[5px] px-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-wide', TXT[sem], className)}
      style={{ background: `var(--${sem}-bg)`, boxShadow: `inset 0 0 0 1px var(--${sem}-line)` }}
    >
      {children}
    </span>
  );
}

/** Número que transiciona suavemente entre valores reais (sem contador girando à toa). null => texto de ausência. */
export function AnimatedNumber({ value, format, na = 'N/A', className }: {
  value: number | null | undefined; format: (n: number) => string; na?: string; className?: string;
}) {
  const reduce = useReducedMotion();
  const mv = useMotionValue(value ?? 0);
  const text = useTransform(mv, (v) => format(v));
  useEffect(() => {
    if (value == null) return undefined;
    if (reduce) {
      mv.set(value);
      return undefined;
    }
    const c = animate(mv, value, { duration: 0.6, ease: [0.22, 1, 0.36, 1] });
    return () => c.stop();
  }, [value, mv, reduce]);
  if (value == null) return <span className={cn('font-mono text-fg-tertiary', className)}>{na}</span>;
  return <motion.span className={cn('font-mono tnum', className)}>{text}</motion.span>;
}

export function Tip({ content, children, side = 'top' }: { content: ReactNode; children: ReactNode; side?: 'top' | 'bottom' | 'left' | 'right' }) {
  return (
    <RTooltip.Root delayDuration={350}>
      <RTooltip.Trigger asChild>{children}</RTooltip.Trigger>
      <RTooltip.Portal>
        <RTooltip.Content
          side={side}
          sideOffset={6}
          className="z-[90] max-w-xs rounded-md bg-surface-3 px-2 py-1 text-[12px] leading-snug text-fg-strong shadow-[var(--shadow-float)]"
        >
          {content}
        </RTooltip.Content>
      </RTooltip.Portal>
    </RTooltip.Root>
  );
}

export const TipProvider = RTooltip.Provider;

/** Skeleton com a forma do conteúdo (shimmer). */
export function Shimmer({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('block animate-pulse rounded-md bg-surface-2', className)}
    />
  );
}
