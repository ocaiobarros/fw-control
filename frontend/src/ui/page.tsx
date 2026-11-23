/* Peças de página 2026 reutilizáveis: cabeçalho, abas com indicador animado, painel e estado vazio (motivo + próximo passo). */
import { Info, type LucideIcon } from 'lucide-react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import { cn } from './primitives';

export function PageShell({ icon: Icon, title, subtitle, right, children, wide = true }: { icon: LucideIcon; title: string; subtitle: string; right?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div className={cn('mx-auto flex flex-col gap-3 px-4 pb-24 pt-4', wide ? 'max-w-[1800px]' : 'max-w-[1400px]')}>
      <header className="flex flex-wrap items-center gap-3">
        <span className="grid size-9 place-items-center rounded-lg bg-surface-2 text-fg-strong shadow-[inset_0_0_0_1px_var(--border-subtle)]"><Icon className="size-[18px]" /></span>
        <div className="min-w-0"><h1 className="m-0 text-[18px] font-semibold tracking-tight text-fg-strong">{title}</h1><p className="m-0 text-[12.5px] text-fg-secondary">{subtitle}</p></div>
        <span className="flex-1" />{right}
      </header>
      {children}
    </div>
  );
}

export function TabBar<T extends string>({ id, tabs, value, onChange }: { id: string; tabs: { id: T; label: ReactNode; candidate?: boolean }[]; value: T; onChange: (v: T) => void }) {
  return (
    <nav className="flex gap-0.5 overflow-x-auto border-b border-subtle" role="tablist">
      {tabs.map((t) => (
        <button key={t.id} role="tab" type="button" aria-selected={value === t.id} onClick={() => onChange(t.id)}
          className={cn('relative h-10 shrink-0 px-3 text-[12.5px] font-medium', value === t.id ? 'text-fg-strong' : 'text-fg-secondary hover:text-fg', t.candidate && 'text-candidate')}>
          {t.label}{value === t.id && <motion.span layoutId={`tab-${id}`} className="absolute inset-x-2 -bottom-px h-0.5 rounded bg-accent" />}
        </button>
      ))}
    </nav>
  );
}

export function Panel({ title, icon: Icon, right, children, className, bodyClass }: { title: string; icon: LucideIcon; right?: ReactNode; children: ReactNode; className?: string; bodyClass?: string }) {
  return (
    <motion.section initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className={cn('min-w-0 rounded-[10px] bg-surface-1 shadow-[inset_0_0_0_1px_var(--border-subtle)]', className)}>
      <header className="flex min-h-9 flex-wrap items-center gap-2 border-b border-subtle px-3 py-1"><Icon className="size-3.5 text-fg-tertiary" /><h2 className="m-0 text-[12px] font-semibold uppercase tracking-[0.08em] text-fg-secondary">{title}</h2><span className="flex-1" />{right}</header>
      <div className={cn('p-3', bodyClass)}>{children}</div>
    </motion.section>
  );
}

export function EmptyNote({ icon: Icon = Info, title, why, next }: { icon?: LucideIcon; title: string; why: string; next?: string }) {
  return (
    <div className="flex items-start gap-3 rounded-[10px] bg-surface-1 p-5 shadow-[inset_0_0_0_1px_var(--border-subtle)]">
      <Icon className="mt-0.5 size-5 shrink-0 text-fg-tertiary" />
      <div><div className="text-[13px] font-medium text-fg-strong">{title}</div><div className="text-[12px] text-fg-secondary">{why}</div>{next && <div className="mt-0.5 text-[12px] text-fg-tertiary">{next}</div>}</div>
    </div>
  );
}

export function Kpis({ items }: { items: { label: string; value: ReactNode; sem?: string; hint?: string }[] }) {
  return (
    <div className={cn('grid grid-cols-2 gap-px overflow-hidden rounded-[10px] bg-[var(--border-subtle)] shadow-[inset_0_0_0_1px_var(--border-subtle)]', items.length <= 4 ? 'md:grid-cols-4' : items.length === 5 ? 'md:grid-cols-5' : 'md:grid-cols-4 xl:grid-cols-6')}>
      {items.map((k, i) => (
        <motion.div key={k.label} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }} className="bg-surface-1 p-3" title={k.hint}>
          <div className="text-[11px] uppercase tracking-[0.07em] text-fg-tertiary">{k.label}</div>
          <div className="mt-1 font-mono text-[17px] font-semibold text-fg-strong" style={k.sem ? { color: `var(--${k.sem})` } : undefined}>{k.value}</div>
        </motion.div>
      ))}
    </div>
  );
}
