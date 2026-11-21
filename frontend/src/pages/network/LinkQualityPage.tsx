import { useState } from 'react';
import type { SdwanRanking, SdwanRankingItem, WanLink } from '../../api/types';
import { CandidateWorkspace, type WorkspaceCtx } from '../../candidate/CandidateWorkspace';
import { TimelineView } from '../../components/TimelineView';
import { fmtNum, fmtPct, has } from '../../format';
import { AsyncView, Badge, Card, PageHeader, StateBadge, healthTone } from '../../components/ui';
import { FlowsNotice, NO_MEASUREMENT, NotMeasured, SDWAN_PROFILES, capacity, metric, useCollection, useRanking } from './common';

function top(r: SdwanRanking | undefined): SdwanRankingItem | undefined {
  if (!r || !r.measured) return undefined;
  return [...r.items].filter((i) => has(i.rank)).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))[0];
}

function BestCard({ title, ranking, pick, extra }: { title: string; ranking: SdwanRanking | undefined; pick: SdwanRankingItem | undefined; extra?: string }) {
  return (
    <div className="best-card">
      <span className="best-title">{title}</span>
      {!ranking ? (
        <span className="nodata">sem dados</span>
      ) : !ranking.measured ? (
        <span className="nodata" title={NO_MEASUREMENT}>
          SEM MEDIÇÃO
        </span>
      ) : pick ? (
        <>
          <strong>{pick.name}</strong>
          <span className="small muted">
            {pick.provider ?? ''} {extra ?? (has(pick.score) ? `· score ${fmtNum(Math.round(pick.score))}` : '')}
          </span>
        </>
      ) : (
        <span className="muted">nenhum link elegível</span>
      )}
    </div>
  );
}

function Body({ ctx }: { ctx: WorkspaceCtx }) {
  const [profile, setProfile] = useState('');
  const main = useRanking(ctx.configId, profile || undefined);
  const realtime = useRanking(ctx.configId, 'REALTIME_VIDEO');
  const bulk = useRanking(ctx.configId, 'BULK');
  const links = useCollection<WanLink>(ctx.configId, 'wan_links', ctx.refreshKey).items;
  const r = main.data;
  const measured = Boolean(r?.measured);
  const healthy = measured ? (r?.items ?? []).filter((i) => healthTone(i.state) === 'ok' || /UP|HEALTHY/i.test(i.state ?? '')) : [];
  const cheapest = [...healthy].filter((i) => has(i.cost)).sort((a, b) => (a.cost ?? 0) - (b.cost ?? 0))[0];
  const backups = links.filter((l) => l.role === 'BACKUP');
  const stateOf = (id: string) => r?.items.find((i) => i.link_id === id)?.state;

  return (
    <>
      <NotMeasured ranking={r} />
      <div className="best-cards">
        <BestCard title="BEST LINK NOW" ranking={r} pick={top(r)} />
        <BestCard title="BEST REALTIME" ranking={realtime.data} pick={top(realtime.data)} />
        <BestCard title="BEST BULK" ranking={bulk.data} pick={top(bulk.data)} />
        <BestCard title="CHEAPEST HEALTHY" ranking={r} pick={cheapest} extra={cheapest && has(cheapest.cost) ? `· custo ${fmtNum(cheapest.cost)}` : undefined} />
        <div className="best-card">
          <span className="best-title">BACKUP STATUS</span>
          {backups.length === 0 ? (
            <span className="muted">nenhum link backup</span>
          ) : (
            backups.map((b) => (
              <span key={b.id}>
                <strong>{b.name}</strong> {measured ? <StateBadge state={stateOf(b.id) ?? null} /> : <span className="nodata">sem medição</span>}
              </span>
            ))
          )}
        </div>
      </div>
      <Card
        title="Qualidade dos links"
        actions={
          <label className="field field-inline">
            <span>Perfil</span>
            <select value={profile} onChange={(e) => setProfile(e.target.value)}>
              <option value="">padrão da API</option>
              {SDWAN_PROFILES.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
        }
      >
        <AsyncView state={main} isEmpty={(d) => d.items.length === 0} emptyText="Nenhum link na versão candidata.">
          {(d) => (
            <div className="table-wrap">
              <table className="table table-compact">
                <thead>
                  <tr>
                    <th scope="col">Link</th>
                    <th scope="col">Provedor</th>
                    <th scope="col">Status</th>
                    <th scope="col">Qualidade</th>
                    <th scope="col">Latência</th>
                    <th scope="col">Jitter</th>
                    <th scope="col">Perda</th>
                    <th scope="col">Capacidade</th>
                    <th scope="col">Utilização</th>
                    <th scope="col">Sessões</th>
                    <th scope="col">Custo</th>
                    <th scope="col">Rank</th>
                  </tr>
                </thead>
                <tbody>
                  {[...d.items]
                    .sort((a, b) => (a.rank ?? 1e9) - (b.rank ?? 1e9))
                    .map((i) => (
                      <tr key={i.link_id}>
                        <td>{i.name}</td>
                        <td>{i.provider ?? '—'}</td>
                        <td>{d.measured ? <StateBadge state={i.state} /> : <span className="nodata">sem medição</span>}</td>
                        <td className="num">{d.measured ? (has(i.score) ? fmtNum(Math.round(i.score)) : 'sem dados') : 'sem medição'}</td>
                        <td className="num">{metric(d.measured, i.latency_ms, 'ms')}</td>
                        <td className="num">{metric(d.measured, i.jitter_ms, 'ms')}</td>
                        <td className="num">{metric(d.measured, i.loss_pct, '%', 2)}</td>
                        <td className="num">{capacity(i.capacity_down_mbps)}</td>
                        <td className="num">{has(i.utilization_pct) ? fmtPct(i.utilization_pct) : 'sem dados'}</td>
                        <td className="num">{has(i.sessions) ? fmtNum(i.sessions) : 'sem dados'}</td>
                        <td className="num">{has(i.cost) ? fmtNum(i.cost) : '—'}</td>
                        <td className="num">{d.measured && has(i.rank) ? <Badge tone={i.rank === 1 ? 'ok' : 'neutral'}>{i.rank}</Badge> : '—'}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          )}
        </AsyncView>
      </Card>
      <Card title="Linha do tempo de failover">
        <TimelineView preFilter={/failover|link|wan|sdwan/i} limit={200} />
      </Card>
    </>
  );
}

export function LinkQualityPage() {
  return (
    <div className="page">
      <PageHeader title="Qualidade dos Links" source="CANDIDATE" />
      <FlowsNotice />
      <CandidateWorkspace network hideActions>
        {(ctx) => <Body ctx={ctx} />}
      </CandidateWorkspace>
    </div>
  );
}
