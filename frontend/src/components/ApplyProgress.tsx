import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import type { ApplyState, ApplyTimelineEntry } from '../api/types';
import { Button, StatusBadge } from '../design-system';

export const APPLY_FLOW: ApplyState[] = [
  'PRECHECK', 'VALIDATING', 'SIMULATING', 'MANAGEMENT_SAFETY_CHECK', 'BACKUP', 'STAGING', 'APPLYING', 'VERIFYING', 'WAITING_CONFIRMATION', 'COMMITTED',
];
const LABEL: Record<ApplyState, string> = {
  PRECHECK: 'Pré-verificação', VALIDATING: 'Candidato validado', SIMULATING: 'Simulação concluída', MANAGEMENT_SAFETY_CHECK: 'Acesso de gerência preservado',
  BACKUP: 'Backup (last-known-good) criado', STAGING: 'Staging', APPLYING: 'Configuração aplicada', VERIFYING: 'Verificando conectividade',
  WAITING_CONFIRMATION: 'Aguardando confirmação', COMMITTED: 'Confirmado', ROLLING_BACK: 'Revertendo', RESTORED: 'Restaurado (last-known-good)', FAILED: 'Falhou',
};

/**
 * Renders ONLY states reported by the backend (no optimistic success, §433). Steps not reported stay "○".
 * The rollback watchdog is independent of this UI: closing the browser triggers automatic rollback (§404).
 */
export function ApplyProgress({ timeline, rollbackInS, onConfirm, onRollback, failure }: {
  timeline: ApplyTimelineEntry[]; rollbackInS?: number; onConfirm?: () => void; onRollback?: () => void;
  failure?: { title: string; reason: string; current: string };
}) {
  const reported = new Map(timeline.map((e) => [e.state, e]));
  const last = timeline[timeline.length - 1];
  const extra = timeline.filter((e) => !APPLY_FLOW.includes(e.state));
  return (
    <div className="col" aria-live="polite">
      {failure && (
        <div className="callout crit" role="alert">
          <strong>{failure.title}</strong>
          <div>Motivo: {failure.reason}</div>
          <div>Estado atual: {failure.current}</div>
        </div>
      )}
      <ol className="timeline">
        {APPLY_FLOW.map((s) => {
          const e = reported.get(s);
          const current = last?.state === s && s !== 'COMMITTED';
          return (
            <motion.li key={s} className={e ? (e.ok ? 'ok' : 'crit') : ''} initial={false} animate={{ opacity: e ? 1 : 0.55 }}>
              <span aria-hidden>{e ? (e.ok ? '✓' : '×') : current ? '●' : '○'} </span>
              {LABEL[s]}
              {e?.detail && <div className="small muted">{e.detail}</div>}
            </motion.li>
          );
        })}
        {extra.map((e, i) => (
          <li key={`${e.state}-${i}`} className={e.ok ? 'warn' : 'crit'}>
            <StatusBadge status={e.state} /> {LABEL[e.state] ?? e.state}
            {e.detail && <div className="small muted">{e.detail}</div>}
          </li>
        ))}
      </ol>
      {last?.state === 'WAITING_CONFIRMATION' && rollbackInS !== undefined && (
        <Countdown seconds={rollbackInS} onConfirm={onConfirm} onRollback={onRollback} />
      )}
    </div>
  );
}

function Countdown({ seconds, onConfirm, onRollback }: { seconds: number; onConfirm?: () => void; onRollback?: () => void }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const t = window.setInterval(() => setLeft((l) => Math.max(0, l - 1)), 1000);
    return () => window.clearInterval(t);
  }, []);
  const mm = String(Math.floor(left / 60)).padStart(2, '0');
  const ss = String(left % 60).padStart(2, '0');
  return (
    <div className="callout warn" role="timer" aria-live="assertive">
      <strong>CONFIGURAÇÃO APLICADA TEMPORARIAMENTE</strong>
      <div style={{ fontSize: 'var(--fs-2xl)', fontVariantNumeric: 'tabular-nums' }}>Rollback automático em {mm}:{ss}</div>
      <div className="small muted">O watchdog é independente do navegador e da API: sem confirmação, a configuração anterior é restaurada.</div>
      <div className="row" style={{ marginTop: 8 }}>
        <Button variant="primary" onClick={onConfirm} disabled={!onConfirm || left === 0} disabledReason="Confirmação indisponível">Confirmar configuração</Button>
        <Button variant="danger" onClick={onRollback} disabled={!onRollback}>Rollback agora</Button>
      </div>
    </div>
  );
}
