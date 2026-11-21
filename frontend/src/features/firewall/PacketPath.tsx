import { motion } from 'motion/react';
import type { ProdExplain, SimResult } from '../../api/types';
import { Badge, StatusBadge } from '../../design-system';
import { useReducedMotionPref } from '../../lib/useReducedMotion';

/** Animated packet path (§373-374). Step i lights up after i*120ms; with reduced motion everything shows at once. */
export function SimPath({ r }: { r: SimResult }) {
  const reduced = useReducedMotionPref();
  return (
    <div className="col">
      <div className="row">
        <StatusBadge status={r.final_action === 'ACCEPT' ? 'ACCEPT' : r.final_action} label={r.final_action === 'ACCEPT' ? 'PERMITIDO' : r.final_action} />
        <Badge tone="candidate">● CANDIDATO · kernel não tocado</Badge>
      </div>
      <ol className="timeline" aria-label="Caminho do pacote">
        {r.steps.map((s, i) => (
          <motion.li
            key={`${s.stage}-${i}`}
            className={/ACCEPT|NEW|FORWARD|LOCAL|DNAT|SNAT|HAIRPIN/.test(s.result) ? 'ok' : /DROP|REJECT|NO_ROUTE/.test(s.result) ? 'crit' : 'info'}
            initial={reduced ? false : { opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: reduced ? 0 : i * 0.12 }}
          >
            <strong>{s.stage}</strong> <Badge tone="neutral">{s.result}</Badge>
            <div className="small muted">{s.detail}</div>
          </motion.li>
        ))}
      </ol>
      <dl className="small grid cols-3">
        <div><dt className="muted">Política</dt><dd>{r.matched_policy_name ?? 'padrão da cadeia'}</dd></div>
        <div><dt className="muted">NAT</dt><dd>{[r.dnat && `DNAT ${r.dnat}`, r.snat && `SNAT ${r.snat}`].filter(Boolean).join(' · ') || '—'}</dd></div>
        <div><dt className="muted">Rota / saída</dt><dd>{r.route ?? '—'} {r.egress_iface ? `(${r.egress_iface})` : ''}</dd></div>
        <div><dt className="muted">Zonas</dt><dd>{r.ingress_zone ?? '—'} → {r.egress_zone ?? '—'}</dd></div>
        <div><dt className="muted">QoS</dt><dd>{r.qos_class ?? '—'}</dd></div>
        <div><dt className="muted">Motivo</dt><dd>{r.reason}</dd></div>
      </dl>
    </div>
  );
}

/** Production explanation: every base chain by priority, owner and verdict (OBSERVED, read-only). */
export function ProdPath({ r, advanced }: { r: ProdExplain; advanced: boolean }) {
  return (
    <div className="col">
      <div className="row">
        <StatusBadge status={r.final.startsWith('ACCEPT') ? 'ACCEPT' : r.final} label={r.final} />
        <Badge tone="observed">◉ OBSERVADO · kernel não tocado</Badge>
        {r.uncertain && <Badge tone="warn">! INCERTO: regras opacas/marks impedem certeza</Badge>}
      </div>
      <div className="small">
        Saída: {r.egress ?? '—'} {r.dnat && `· DNAT ${r.dnat}`} {r.snat && `· SNAT ${r.snat}`}
      </div>
      <ol className="timeline">
        {r.stages.map((s, i) => (
          <li key={`${s.stage}-${i}`} className={s.verdict === 'drop' || s.verdict === 'reject' ? 'crit' : s.uncertain ? 'warn' : 'ok'}>
            <strong>{s.stage}</strong> {s.verdict && <Badge tone="neutral">{s.verdict}</Badge>} {s.decision && <Badge tone="neutral">{s.decision}</Badge>}
            {s.trace && <div className="small muted">{s.trace.join(' · ')}</div>}
            {s.chains?.map((c) => (
              <details key={c.base_chain} className="small">
                <summary>
                  {c.base_chain} {advanced && <span className="subtle">(prio {c.priority})</span>} — <em>{c.owner}</em> → <strong>{c.verdict}</strong>
                </summary>
                <ul>
                  {c.steps.map((st, j) => (
                    <li key={j}>
                      <Badge tone={/DROP|REJECT/.test(st.result) ? 'crit' : /UNCERTAIN/.test(st.result) ? 'warn' : 'neutral'}>{st.result}</Badge>{' '}
                      {advanced ? <code>{st.rule}</code> : st.rule.length > 80 ? `${st.rule.slice(0, 80)}…` : st.rule}
                      {advanced && st.handle !== null && <span className="subtle"> #handle {st.handle}</span>}
                      {st.detail && <div className="muted">{st.detail}</div>}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </li>
        ))}
      </ol>
    </div>
  );
}
