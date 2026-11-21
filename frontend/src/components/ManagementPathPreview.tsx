import type { LockoutPath, RiskResult } from '../api/types';
import { Badge, StatusBadge } from '../design-system';

/** Current vs candidate management paths (§453-454): Admin → via → Firewall, preserved or not. */
export function ManagementPathPreview({ risk }: { risk: RiskResult }) {
  const m = risk.management;
  const decision = m.lockout.decision;
  return (
    <div className="col" aria-label="Caminhos de gerenciamento">
      <div className="row">
        <strong>Você está administrando a partir de:</strong>
        <code>{m.web_client}</code>
        <Badge tone="neutral">{m.ssh_sessions} sessão(ões) SSH observada(s)</Badge>
        <StatusBadge status={decision} label={`Lockout: ${decision}`} />
      </div>
      {m.lockout.paths.length === 0 && <div className="small muted">Nenhum caminho de gerência avaliável no candidato.</div>}
      <ul style={{ listStyle: 'none', padding: 0, margin: 0 }} className="col">
        {m.lockout.paths.map((p, i) => (
          <PathRow key={`${p.kind}-${p.client}-${i}`} p={p} />
        ))}
      </ul>
      <div className="small muted">Break-glass: {m.break_glass}</div>
    </div>
  );
}

function PathRow({ p }: { p: LockoutPath }) {
  const st = p.preserved === null ? 'UNKNOWN' : p.preserved ? 'OK' : 'BLOCK_APPLY';
  return (
    <li className="row" style={{ gap: 6 }}>
      <Badge tone="neutral">{p.kind}</Badge>
      <code>{p.client}</code>
      <span aria-hidden>→</span>
      <span className="small">{p.via}</span>
      <span aria-hidden>→</span>
      <span className="small">Firewall</span>
      <StatusBadge status={st} label={p.preserved === null ? 'não verificável' : p.preserved ? 'preservado' : 'PERDIDO'} />
      {p.matched && <span className="small subtle">regra: {p.matched}</span>}
    </li>
  );
}
