/*
 * Barra GLOBAL (todas as telas) enquanto existe alteração do firewall aguardando confirmação.
 * Contagem regressiva até o desfazer automático; "Confirmar" torna definitivo, "Desfazer agora" volta já.
 * Se esta barra não puder ser usada (painel/SSH bloqueados pela própria alteração), o temporizador desfaz sozinho.
 */
import { CheckCircle2, RotateCcw, TimerReset } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useManaged, useManagedConfirm, useManagedRollback } from '../api/observed';

export const mmss = (s: number) => `${String(Math.floor(Math.max(0, s) / 60)).padStart(2, '0')}:${String(Math.max(0, Math.floor(s)) % 60).padStart(2, '0')}`;

export function PendingChangeBar() {
  const q = useManaged();
  const p = q.data?.pending ?? null;
  const confirm = useManagedConfirm();
  const rollback = useManagedRollback();
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    if (!p) return;
    const t = setInterval(() => setNow(Date.now() / 1000), 250);
    return () => clearInterval(t);
  }, [p]);
  const left = p ? p.deadline - now : 0;
  const busy = confirm.isPending || rollback.isPending;
  return (
    <AnimatePresence>
      {p && (
        <motion.div role="alert" aria-live="assertive" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
          className="sticky top-[var(--topbar-h)] z-[30] overflow-hidden border-b border-[var(--alert)]" style={{ background: 'color-mix(in oklab, var(--alert) 16%, var(--canvas))' }}>
          <div className="mx-auto flex max-w-[1800px] flex-wrap items-center gap-3 px-4 py-2 text-[12.5px]">
            <span className="min-w-0 flex-1 basis-[420px] text-fg">
              <TimerReset className="mr-1.5 inline size-4 -translate-y-px text-alert" />
              <b>Alteração no firewall aplicada — aguardando sua confirmação.</b>{' '}
              {left > 0 ? <>Se não confirmar, ela será <b>desfeita automaticamente</b> em <span className="font-mono text-[13px] font-semibold tabular-nums text-alert" data-testid="countdown">{mmss(left)}</span>.</>
                : <>Prazo esgotado: desfazendo…</>}
              <span className="ml-1 text-fg-secondary">({p.changes.filter((c) => c.op !== 'REORDER').length} mudança(s) por {p.by}{p.reason ? ` · ${p.reason}` : ''})</span>
            </span>
            <Link to={p.domain === 'routes' ? '/rede/links' : p.domain === 'dns' ? '/dns/excecoes' : '/firewall/painel'} className="text-[12px] text-info">ver detalhes</Link>
            <button type="button" disabled={busy} onClick={() => rollback.mutate(p.tx)}
              className="flex h-8 items-center gap-1.5 rounded-md bg-surface-2 px-3 font-medium text-fg shadow-[inset_0_0_0_1px_var(--border-subtle)] hover:bg-[var(--hover)] disabled:opacity-50">
              <RotateCcw className="size-3.5" />Desfazer agora
            </button>
            <button type="button" disabled={busy || left <= 0} onClick={() => confirm.mutate(p.tx)}
              className="flex h-8 items-center gap-1.5 rounded-md bg-allow px-3 font-semibold text-[var(--fg-on-accent)] disabled:opacity-50">
              <CheckCircle2 className="size-3.5" />Confirmar (está tudo funcionando)
            </button>
          </div>
          {(confirm.error || rollback.error) && <p className="m-0 px-4 pb-2 text-[12px] text-drop">{String((confirm.error ?? rollback.error) as Error)}</p>}
        </motion.div>
      )}
    </AnimatePresence>
  );
}
