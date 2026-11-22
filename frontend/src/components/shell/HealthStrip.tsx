import * as RPopover from '@radix-ui/react-popover';
import { AnimatePresence, motion } from 'motion/react';
import { useHealth } from '../../api/system';
import type { HealthDimension } from '../../api/types';
import { cn, semOf, semText, StatusDot } from '../../ui/primitives';
import { useLive } from '../LiveContext';

const DIMS: { id: HealthDimension; label: string; short: string; what: string }[] = [
  { id: 'data_plane', label: 'Data Plane', short: 'Data', what: 'Encaminhamento, rota default, conntrack, carrier dos enlaces.' },
  { id: 'manageability', label: 'Manageability', short: 'Mgmt', what: 'Gerenciadores do ruleset, drift, regras opacas, adoption gate.' },
  { id: 'observability', label: 'Observability', short: 'Obs', what: 'Coletor progredindo, snapshot recente, journal.' },
  { id: 'control_plane', label: 'Control Plane', short: 'Ctrl', what: 'API e integridade do banco de controle.' },
];

/** Faixa global de saúde (4 dimensões independentes). Clique = detalhe com cada checagem e evidência. */
export function HealthStrip({ compact = false }: { compact?: boolean }) {
  const h = useHealth();
  const { snapshot } = useLive();
  return (
    <div className="flex min-w-0 shrink items-center gap-0.5 overflow-hidden" role="group" aria-label="Saúde por dimensão">
      {DIMS.map((d) => {
        const state = (snapshot?.subsystems[d.id] as string | undefined) ?? h.data?.dimensions?.[d.id] ?? h.data?.subsystems[d.id]?.state ?? 'UNKNOWN';
        const sem = semOf(state);
        const checks = h.data?.subsystems[d.id]?.checks ?? [];
        return (
          <RPopover.Root key={d.id}>
            <RPopover.Trigger
              className="group flex h-7 items-center gap-1.5 rounded-md px-1.5 text-left transition-colors duration-[var(--dur-micro)] hover:bg-[var(--hover)] data-[state=open]:bg-[var(--active)]"
              aria-label={`${d.label}: ${state}`}
            >
              <StatusDot sem={sem} live={sem !== 'allow' && sem !== 'unknown'} />
              {!compact && <span className="whitespace-nowrap text-[10.5px] font-medium uppercase tracking-[0.08em] text-fg-tertiary">{d.short}</span>}
              <AnimatePresence mode="popLayout" initial={false}>
                <motion.span
                  key={state}
                  initial={{ y: 6, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: -6, opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  className={cn('whitespace-nowrap font-mono text-[11px] font-semibold', semText(sem))}
                >
                  <span className="2xl:hidden">{state === 'OPERATIONAL' ? 'OK' : state}</span>
                  <span className="hidden 2xl:inline">{state}</span>
                </motion.span>
              </AnimatePresence>
            </RPopover.Trigger>
            <RPopover.Portal>
              <RPopover.Content sideOffset={8} align="start" className="z-[80] w-[340px] rounded-lg border border-strong bg-surface-2 p-3 shadow-[var(--shadow-float)] outline-none data-[state=open]:animate-in">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[13px] font-semibold text-fg-strong">{d.label}</span>
                  <span className={cn('font-mono text-[11px] font-semibold', semText(sem))}>{state}</span>
                </div>
                <p className="mb-2 text-[12px] text-fg-secondary">{d.what}</p>
                <ul className="space-y-1">
                  {checks.length === 0 && <li className="text-[12px] text-fg-tertiary">Sem checagens observadas ainda.</li>}
                  {checks.map((c) => (
                    <li key={c.name} className="flex items-start gap-2 text-[12px]">
                      <StatusDot sem={c.ok === true ? 'allow' : c.ok === false ? (c.critical ? 'drop' : 'alert') : 'unknown'} className="mt-1.5" />
                      <span className="min-w-0 flex-1 text-fg">{c.name}</span>
                      {c.detail != null && <span className="max-w-[45%] truncate font-mono text-[11px] text-fg-tertiary" title={String(c.detail)}>{String(c.detail)}</span>}
                    </li>
                  ))}
                </ul>
                <RPopover.Arrow className="fill-[var(--surface-2)]" />
              </RPopover.Content>
            </RPopover.Portal>
          </RPopover.Root>
        );
      })}
    </div>
  );
}
