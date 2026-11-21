import type { Finding, Severity, ValidationResult } from '../api/types';
import { Badge, Notice } from '../components/ui';

const ORDER: Severity[] = ['ERROR', 'WARNING', 'INFO'];
const LABEL: Record<Severity, string> = { ERROR: 'Erros', WARNING: 'Avisos', INFO: 'Informativos' };
const HIGHLIGHT: Record<string, string> = {
  SHADOWED: 'Regra sombreada: nunca casa porque uma regra anterior cobre todo o tráfego com outra ação.',
  DUPLICATE: 'Regra duplicada: idêntica a uma anterior.',
  MANAGEMENT_LOCKOUT: 'Risco de perda do acesso de gerência (lockout) ao aplicar esta configuração.',
};

export function FindingsView({ result, nameOf }: { result: ValidationResult; nameOf?: (id: string) => string | undefined }) {
  const groups = ORDER.map((sev) => ({ sev, items: result.findings.filter((f) => f.severity === sev) }));
  const critical = result.findings.filter((f) => f.code in HIGHLIGHT);
  return (
    <div className="findings">
      <div className="row">
        <Badge tone={result.ok ? 'ok' : 'crit'}>{result.ok ? 'VALIDAÇÃO OK' : 'VALIDAÇÃO COM ERROS'}</Badge>
        <span>
          Sintaxe nft: <Badge tone={result.syntax === 'PASS' ? 'ok' : result.syntax === 'FAIL' ? 'crit' : 'neutral'}>{result.syntax}</Badge>
        </span>
        {result.counts &&
          Object.entries(result.counts).map(([k, v]) => (
            <span key={k} className="muted">
              {k}: {v}
            </span>
          ))}
      </div>
      {result.syntax !== 'PASS' && result.syntax_output ? <p className="muted small">{result.syntax_output}</p> : null}
      {critical.length > 0 && (
        <Notice tone="crit">
          <strong>Atenção:</strong>
          <ul>
            {critical.map((f, i) => (
              <li key={i}>
                <strong>{f.code}</strong> — {HIGHLIGHT[f.code]} {f.message}
              </li>
            ))}
          </ul>
        </Notice>
      )}
      {result.findings.length === 0 && <p>Nenhum achado.</p>}
      {groups
        .filter((g) => g.items.length > 0)
        .map((g) => (
          <details key={g.sev} open={g.sev !== 'INFO'} className="findings-group">
            <summary>
              {LABEL[g.sev]} ({g.items.length})
            </summary>
            <ul>
              {g.items.map((f: Finding, i) => (
                <li key={i} className={f.code in HIGHLIGHT ? 'finding-flag' : ''}>
                  <Badge tone={g.sev === 'ERROR' ? 'crit' : g.sev === 'WARNING' ? 'warn' : 'info'}>{f.code}</Badge> {f.message}
                  {f.object_id && nameOf?.(f.object_id) ? <span className="muted"> · objeto: {nameOf(f.object_id)}</span> : null}
                  {f.related && f.related.length > 0 ? (
                    <span className="muted"> · relacionado: {f.related.map((r) => nameOf?.(r) ?? r).join(', ')}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          </details>
        ))}
    </div>
  );
}
