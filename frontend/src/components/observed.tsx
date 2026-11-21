// Read-only views of the production host (OBSERVADO). OPAQUE/UNMANAGED rules are flagged;
// nft handle/hook/priority only show with "Avançado".
import { useState } from 'react';
import type { ObservedChain, ObservedNat, ObservedRoutes, ObservedRule, ObservedRuleset, ObservedTable } from '../api/types';
import { useApi } from '../hooks/useApi';
import { fmtBytes, fmtNum, fmtPct, has } from '../format';
import { AsyncView, Badge, Card, Notice, SourceBadge, Toggle, Val } from './ui';

export function RuleStatusBadge({ status }: { status: string }) {
  if (status === 'OPAQUE_UNMANAGED' || status.includes('OPAQUE') || status.includes('UNMANAGED')) {
    return (
      <Badge tone="crit" title="Regra não representável no modelo do produto: nunca é convertida nem gerenciada">
        ⚠ OPAQUE / UNMANAGED
      </Badge>
    );
  }
  if (status === 'MANAGED_CANDIDATE') return <Badge tone="ok">MANAGED_CANDIDATE</Badge>;
  return <Badge>{status}</Badge>;
}

function Confidence({ v }: { v: number | null | undefined }) {
  if (!has(v)) return <Val text={fmtPct(v)} />;
  const pct = v <= 1 ? v * 100 : v;
  return <Badge tone={pct >= 90 ? 'ok' : pct >= 50 ? 'warn' : 'crit'}>{fmtPct(pct)}</Badge>;
}

function verdictTone(v: string | null | undefined) {
  const x = (v || '').toLowerCase();
  if (x === 'accept') return 'ok' as const;
  if (x === 'drop' || x === 'reject') return 'crit' as const;
  if (x.startsWith('jump') || x.startsWith('goto') || x === 'return') return 'info' as const;
  return 'neutral' as const;
}

function RuleRow({ r, advanced }: { r: ObservedRule; advanced: boolean }) {
  const opaque = r.status !== 'MANAGED_CANDIDATE';
  return (
    <tr className={opaque ? 'row-opaque' : ''}>
      <td className="num">{r.position}</td>
      {advanced && <td className="num">{has(r.handle) ? r.handle : <Val text={fmtNum(r.handle)} />}</td>}
      <td>
        <code className="rule-src">{r.source_syntax}</code>
        {r.unsupported.length > 0 && <div className="small crit-text">Não suportado: {r.unsupported.join('; ')}</div>}
        {r.comment && <div className="small muted">comentário: {r.comment}</div>}
      </td>
      <td>{r.verdict ? <Badge tone={verdictTone(r.verdict)}>{r.verdict}</Badge> : r.nat ? <Badge tone="info">{r.nat.kind}</Badge> : <span className="muted">—</span>}</td>
      <td>
        <RuleStatusBadge status={r.status} />
      </td>
      <td>
        <Confidence v={r.confidence} />
      </td>
      <td className="num">
        {r.counter ? (
          <>
            <Val text={fmtNum(r.counter.packets)} /> pkts / <Val text={fmtBytes(r.counter.bytes)} />
          </>
        ) : (
          <span className="muted" title="Regra sem counter: o kernel não contabiliza">sem counter</span>
        )}
      </td>
    </tr>
  );
}

function ChainView({ c, advanced }: { c: ObservedChain; advanced: boolean }) {
  return (
    <details className="chain" open>
      <summary>
        <strong>{c.name}</strong>
        {c.hook ? <Badge tone="info">base chain</Badge> : <Badge>regular</Badge>}
        {c.policy && (
          <span>
            policy <Badge tone={verdictTone(c.policy)}>{c.policy}</Badge>
          </span>
        )}
        {advanced && (
          <span className="muted mono">
            hook={c.hook ?? '—'} type={c.type ?? '—'} priority={has(c.prio) ? c.prio : '—'}
          </span>
        )}
        <span className="muted">{c.rules.length} regras</span>
      </summary>
      {c.rules.length === 0 ? (
        <p className="muted">Sem regras.</p>
      ) : (
        <div className="table-wrap">
          <table className="table table-compact">
            <thead>
              <tr>
                <th scope="col">Pos.</th>
                {advanced && <th scope="col">Handle</th>}
                <th scope="col">Regra (sintaxe de origem)</th>
                <th scope="col">Veredito</th>
                <th scope="col">Status</th>
                <th scope="col">Confiança</th>
                <th scope="col">Contadores</th>
              </tr>
            </thead>
            <tbody>
              {c.rules.map((r, i) => (
                <RuleRow key={`${r.handle ?? 'p'}-${i}`} r={r} advanced={advanced} />
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}

/** Observed ruleset grouped by owner. `chainFilter` selects which chains are relevant for the page. */
export function ObservedRulesetView({ chainFilter }: { chainFilter?: (c: ObservedChain) => boolean }) {
  const state = useApi<ObservedRuleset>('/observed/ruleset');
  const [advanced, setAdvanced] = useState(false);
  const [onlyOpaque, setOnlyOpaque] = useState(false);
  return (
    <AsyncView state={state}>
      {(rs) => {
        const byOwner = new Map<string, ObservedTable[]>();
        for (const t of rs.tables) {
          const k = `${t.owner} · ${t.manager}`;
          byOwner.set(k, [...(byOwner.get(k) ?? []), t]);
        }
        const s = rs.summary;
        return (
          <div className="observed">
            <div className="row">
              <SourceBadge source="OBSERVED" />
              <Toggle checked={advanced} onChange={setAdvanced} label="Avançado (handle, hook, priority)" />
              <Toggle checked={onlyOpaque} onChange={setOnlyOpaque} label="Somente OPAQUE/UNMANAGED" />
            </div>
            <div className="stats">
              <div className="stat"><span>Tabelas</span><strong>{s.tables}</strong></div>
              <div className="stat"><span>Regras</span><strong>{s.rules}</strong></div>
              <div className="stat"><span>Candidatas gerenciáveis</span><strong>{s.managed_candidates}</strong></div>
              <div className="stat stat-crit"><span>OPAQUE / UNMANAGED</span><strong>{s.opaque}</strong></div>
              <div className="stat"><span>Propriedade</span><strong className="small">{s.ownership}</strong></div>
            </div>
            {s.conflict && (
              <Notice tone="crit">
                <strong>{s.conflict}</strong>: mais de um gerenciador escreve no netfilter deste host ({s.owners.join(', ')}). O
                produto não converte nem altera regras de terceiros.
              </Notice>
            )}
            {Object.keys(s.shared_hooks ?? {}).length > 0 && (
              <Notice tone="warn">
                Hooks compartilhados:{' '}
                {Object.entries(s.shared_hooks)
                  .map(([h, m]) => `${h} (${m.join(', ')})`)
                  .join(' · ')}
              </Notice>
            )}
            {[...byOwner.entries()].map(([owner, tables]) => (
              <Card key={owner} title={<>Dono: {owner}</>}>
                {tables.map((t) => {
                  const chains = t.chains
                    .filter((c) => (chainFilter ? chainFilter(c) : true))
                    .map((c) => (onlyOpaque ? { ...c, rules: c.rules.filter((r) => r.status !== 'MANAGED_CANDIDATE') } : c))
                    .filter((c) => !onlyOpaque || c.rules.length > 0);
                  if (chains.length === 0) return null;
                  return (
                    <div key={`${t.family}/${t.name}`} className="nft-table">
                      <h3>
                        table {t.family} {t.name}
                      </h3>
                      {chains.map((c) => (
                        <ChainView key={c.name} c={c} advanced={advanced} />
                      ))}
                    </div>
                  );
                })}
              </Card>
            ))}
          </div>
        );
      }}
    </AsyncView>
  );
}

export function ObservedNatView() {
  const state = useApi<ObservedNat>('/observed/nat');
  const [advanced, setAdvanced] = useState(false);
  return (
    <AsyncView state={state} isEmpty={(d) => d.items.length === 0} emptyText="Nenhuma regra NAT observada.">
      {(d) => {
        const byOwner = new Map<string, typeof d.items>();
        for (const it of d.items) byOwner.set(it.owner, [...(byOwner.get(it.owner) ?? []), it]);
        return (
          <div className="observed">
            <div className="row">
              <SourceBadge source={d.source} />
              <Toggle checked={advanced} onChange={setAdvanced} label="Avançado (hook, priority)" />
            </div>
            {[...byOwner.entries()].map(([owner, items]) => (
              <Card key={owner} title={<>Dono: {owner}</>}>
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th scope="col">Tabela / chain</th>
                        {advanced && <th scope="col">Hook / prio</th>}
                        <th scope="col">Tipo</th>
                        <th scope="col">Casamento</th>
                        <th scope="col">Tradução</th>
                        <th scope="col">Status</th>
                        <th scope="col">Pacotes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((n, i) => (
                        <tr key={i} className={n.status !== 'MANAGED_CANDIDATE' ? 'row-opaque' : ''}>
                          <td className="mono">
                            {n.family} {n.table} / {n.chain}
                          </td>
                          {advanced && (
                            <td className="mono">
                              {n.hook ?? '—'} / {has(n.prio) ? n.prio : '—'}
                            </td>
                          )}
                          <td>
                            <Badge tone="info">{n.kind}</Badge>
                          </td>
                          <td>
                            <code>{n.match || '—'}</code>
                          </td>
                          <td>
                            <code>{n.translate || '—'}</code>
                          </td>
                          <td>
                            <RuleStatusBadge status={n.status} />
                          </td>
                          <td className="num">
                            <Val text={fmtNum(n.packets)} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            ))}
          </div>
        );
      }}
    </AsyncView>
  );
}

export function ObservedRoutesView() {
  const state = useApi<ObservedRoutes>('/observed/routes');
  const [advanced, setAdvanced] = useState(false);
  return (
    <AsyncView state={state}>
      {(d) => {
        const byTable = new Map<string, typeof d.items>();
        for (const r of d.items) {
          const k = `${String(r.family)} · tabela ${String(r.table)}`;
          byTable.set(k, [...(byTable.get(k) ?? []), r]);
        }
        const visible = [...byTable.entries()].filter(([k]) => advanced || !k.endsWith('tabela local') && !k.endsWith('tabela 255'));
        return (
          <div className="observed">
            <div className="row">
              <SourceBadge source={d.source} />
              <Toggle checked={advanced} onChange={setAdvanced} label="Avançado (tabela local, proto, tipo)" />
            </div>
            <Card title="Policy routing (ip rule)">
              {d.rules.length === 0 ? (
                <p className="muted">Nenhuma regra observada.</p>
              ) : (
                <div className="table-wrap">
                  <table className="table table-compact">
                    <thead>
                      <tr>
                        <th scope="col">Família</th>
                        <th scope="col">Prioridade</th>
                        <th scope="col">Seletor</th>
                        <th scope="col">Ação</th>
                        <th scope="col">Tabela</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[...d.rules]
                        .sort((a, b) => a.priority - b.priority)
                        .map((r, i) => (
                          <tr key={i}>
                            <td>IPv{String(r.family).replace(/\D/g, '') || String(r.family)}</td>
                            <td className="num">{r.priority}</td>
                            <td className="mono">{r.selector || 'all'}</td>
                            <td>{r.action || 'lookup'}</td>
                            <td className="mono">{r.table ?? '—'}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
            {visible.map(([k, routes]) => (
              <Card key={k} title={k}>
                <div className="table-wrap">
                  <table className="table table-compact">
                    <thead>
                      <tr>
                        <th scope="col">Destino</th>
                        <th scope="col">Gateway</th>
                        <th scope="col">Interface</th>
                        <th scope="col">Métrica</th>
                        {advanced && <th scope="col">Proto</th>}
                        {advanced && <th scope="col">Tipo</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {routes.map((r, i) => (
                        <tr key={i}>
                          <td className="mono">{r.dst}</td>
                          <td className="mono">{r.gateway ?? '—'}</td>
                          <td className="mono">{r.dev ?? '—'}</td>
                          <td className="num">{has(r.metric) ? r.metric : '—'}</td>
                          {advanced && <td>{r.proto ?? '—'}</td>}
                          {advanced && <td>{r.type ?? 'unicast'}</td>}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            ))}
          </div>
        );
      }}
    </AsyncView>
  );
}
