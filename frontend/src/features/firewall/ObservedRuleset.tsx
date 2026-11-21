import { useRuleset } from '../../api/observed';
import { Badge, Checkbox, QueryView, StatusBadge } from '../../design-system';
import { num } from '../../lib/format';
import { useState } from 'react';

/** Real ruleset grouped by owner. OPAQUE/UNMANAGED rules are read-only and never rewritten (§500). */
export function ObservedRuleset({ filter = '' }: { filter?: string }) {
  const q = useRuleset();
  const [advanced, setAdvanced] = useState(false);
  return (
    <QueryView q={q} what="ler o ruleset">
      {(d) => (
        <div className="col">
          <div className="row">
            <StatusBadge status={d.summary.conflict ? 'WARNING' : 'OK'} label={d.summary.ownership} />
            {d.summary.conflict && <Badge tone="warn">{d.summary.conflict}</Badge>}
            <Badge tone="neutral">{d.summary.rules} regras</Badge>
            <Badge tone="ok">✓ {d.summary.managed_candidates} compreendidas</Badge>
            <Badge tone="unknown">? {d.summary.opaque} OPAQUE</Badge>
            <Checkbox label="Avançado (handle, hook, prioridade)" checked={advanced} onChange={(e) => setAdvanced(e.target.checked)} />
          </div>
          {d.tables.map((tbl) => (
            <details key={`${tbl.family}-${tbl.name}`} open={tbl.owner === 'CUSTOM_SCRIPT'} className="card">
              <summary>
                <strong>{tbl.family} {tbl.name}</strong> <Badge tone="neutral">{tbl.owner}</Badge> <span className="small muted">{tbl.manager}</span>
              </summary>
              {tbl.chains.map((c) => (
                <div key={c.name} style={{ marginTop: 8 }}>
                  <div className="small">
                    <strong>{c.name}</strong>
                    {c.hook && <> · hook {c.hook}{advanced && ` · prio ${c.prio}`} · política <Badge tone={c.policy === 'drop' ? 'crit' : 'ok'}>{c.policy}</Badge></>}
                  </div>
                  <ol className="small" style={{ margin: '4px 0', paddingLeft: 22 }}>
                    {c.rules
                      .filter((r) => !filter || r.source_syntax.toLowerCase().includes(filter.toLowerCase()) || (r.comment ?? '').toLowerCase().includes(filter.toLowerCase()))
                      .map((r) => (
                        <li key={`${r.handle}-${r.position}`}>
                          {r.status === 'OPAQUE_UNMANAGED' ? <Badge tone="unknown" title={r.unsupported.join('\n')}>OPAQUE · somente leitura</Badge> : null}{' '}
                          <code>{r.source_syntax}</code>
                          {r.counter && <span className="subtle"> · {num(r.counter.packets)} pkts</span>}
                          {advanced && <span className="subtle"> · handle {r.handle ?? '—'} · confiança {Math.round(r.confidence * 100)}%</span>}
                        </li>
                      ))}
                  </ol>
                </div>
              ))}
            </details>
          ))}
        </div>
      )}
    </QueryView>
  );
}
