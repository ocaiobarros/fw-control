import type { Finding, ValidationReport } from '../api/types';
import { Badge, StatusBadge } from '../design-system';

const EXPLAIN: Record<string, string> = {
  SHADOWED: 'Nunca é alcançada: uma regra anterior corresponde a todo o tráfego desta.',
  DUPLICATE: 'Idêntica a uma regra anterior.',
  REDUNDANT: 'Uma regra anterior já cobre este tráfego com a mesma ação.',
  OVERLAP: 'Sobreposição parcial com ação diferente: a ordem importa.',
  MANAGEMENT_LOCKOUT: 'O acesso de gerência seria bloqueado por este candidato.',
  NAT_COLLISION: 'Duas regras de entrada disputam a mesma zona/porta.',
  POTENTIAL_MTU_BLACKHOLE: 'MTU acima do suportado pelo encapsulamento: PMTUD pode falhar.',
  DHCP_CONFLICT: 'Já existe servidor DHCP ativo: apply bloqueado até confirmação explícita.',
};

export function FindingsList({ report }: { report: ValidationReport }) {
  return (
    <div className="col">
      <div className="row">
        <StatusBadge status={report.ok ? 'PASS' : 'FAILED'} label={report.ok ? 'VÁLIDO' : 'COM ERROS'} />
        <Badge tone="neutral">sintaxe nft: {report.syntax}</Badge>
        <Badge tone="crit">× {report.counts.ERROR ?? 0} erros</Badge>
        <Badge tone="warn">! {report.counts.WARNING ?? 0} avisos</Badge>
        <Badge tone="info">i {report.counts.INFO ?? 0} info</Badge>
      </div>
      {report.syntax_output && <pre className="code">{report.syntax_output}</pre>}
      <ul style={{ listStyle: 'none', padding: 0, margin: 0 }} className="col">
        {report.findings.map((f, i) => (
          <FindingRow key={`${f.code}-${i}`} f={f} />
        ))}
      </ul>
    </div>
  );
}

function FindingRow({ f }: { f: Finding }) {
  return (
    <li className={`callout ${f.severity === 'ERROR' ? 'crit' : f.severity === 'WARNING' ? 'warn' : 'info'}`}>
      <div className="row">
        <StatusBadge status={f.severity} />
        <code>{f.code}</code>
      </div>
      <div>{f.message}</div>
      {EXPLAIN[f.code] && <div className="small muted">{EXPLAIN[f.code]}</div>}
    </li>
  );
}

/** Per-object badges (SHADOWED/DUPLICATE/…) from the last validation (§372-373). */
export function findingBadges(report: ValidationReport | null | undefined, objectId: string) {
  return (report?.findings ?? [])
    .filter((f) => f.object_id === objectId && ['SHADOWED', 'DUPLICATE', 'REDUNDANT', 'OVERLAP', 'MANAGEMENT_LOCKOUT', 'NAT_COLLISION'].includes(f.code))
    .map((f, i) => (
      <Badge key={i} tone={f.severity === 'ERROR' ? 'crit' : f.severity === 'WARNING' ? 'warn' : 'info'} title={`${f.message}\n${EXPLAIN[f.code] ?? ''}`}>
        {f.code}
      </Badge>
    ));
}
