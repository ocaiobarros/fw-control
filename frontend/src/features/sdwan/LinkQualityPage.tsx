import { useMemo, useState } from 'react';
import { motion, LayoutGroup } from 'motion/react';
import { useRanking } from '../../api/config';
import { useTimeline } from '../../api/system';
import type { RankingItem } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { useCandidate } from '../../candidate/CandidateContext';
import { NeedCandidate } from '../../candidate/ConfigSelector';
import { PageHeader } from '../../components/PageHeader';
import { Card, Gauge, QueryView, Select, StatusBadge, Timeline, Unknown } from '../../design-system';
import { ms, num, pct, when } from '../../lib/format';
import { t } from '../../i18n';
import { PROFILES } from './profiles';

const best = (items: RankingItem[], key: (r: RankingItem) => number | null, asc = true) =>
  items.filter((r) => (r.state === 'UP' || r.state === 'DEGRADED') && key(r) !== null).sort((a, b) => ((key(a) as number) - (key(b) as number)) * (asc ? 1 : -1))[0];

export default function LinkQualityPage() {
  const { configId } = useCandidate();
  const [profile, setProfile] = useState('WEB');
  const ranking = useRanking(configId, profile);
  const realtime = useRanking(configId, 'REALTIME_VIDEO');
  const bulk = useRanking(configId, 'BULK_TRANSFER');
  const { can } = useAuth();
  const tl = useTimeline(200, can('audit.read'));
  const failovers = useMemo(() => (tl.data?.items ?? []).filter((i) => /failover|wan|link/i.test(`${i.kind} ${i.summary}`)), [tl.data]);
  if (!configId) return <div className="page"><PageHeader title="Qualidade dos Links" source="CANDIDATE" /><NeedCandidate /></div>;
  return (
    <div className="page">
      <PageHeader title="SD-WAN / Qualidade dos Links" source="CANDIDATE" gate="SDWAN_FAILOVER" subtitle="Ranking por QUALITY SCORE (0–100) por perfil — não só latência. Fórmulas documentadas (jitter = IPDV de RTT, RFC 3393)." />
      <QueryView q={ranking} what="calcular o ranking">
        {(r) => (
          <div className="col">
            {!r.measured && <div className="callout info">{t.notMeasured}</div>}
            <div className="grid cols-4">
              <BestCard title="BEST LINK NOW" item={r.measured ? r.items[0] : undefined} />
              <BestCard title="BEST REALTIME" item={realtime.data?.measured ? best(realtime.data.items, (x) => x.jitter_ms) : undefined} />
              <BestCard title="BEST BULK" item={bulk.data?.measured ? bulk.data.items[0] : undefined} />
              <BestCard title="CHEAPEST HEALTHY" item={best(r.items, (x) => (x.state === 'UP' ? x.cost : null))} />
            </div>
            <div className="row">
              <Select label="Perfil" value={profile} onChange={(e) => setProfile(e.target.value)} options={PROFILES.map((p) => ({ value: p, label: p }))} />
            </div>
            <LayoutGroup>
              <div className="table-wrap">
                <table className="dt">
                  <thead>
                    <tr>
                      {['Rank', 'Link', 'Provedor', 'Status', 'Quality', 'Latência', 'Jitter', 'Perda', 'Disponib.', 'Capacidade', 'Custo'].map((h) => <th key={h} scope="col">{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {r.items.map((it) => (
                      <motion.tr key={it.link_id} layout transition={{ duration: 0.3 }}>
                        <td>#{it.rank}</td>
                        <td><strong>{it.name}</strong></td>
                        <td>{it.provider || '—'}</td>
                        <td><StatusBadge status={it.state} /></td>
                        <td>{it.score === null ? <Unknown text="sem medição" /> : num(it.score, 1)}</td>
                        <td>{ms(it.latency_ms)}</td>
                        <td>{ms(it.jitter_ms)}</td>
                        <td>{pct(it.loss_pct, 2)}</td>
                        <td>{pct(it.availability_pct, 2)}</td>
                        <td>↓{num(it.capacity_down_mbps)} / ↑{num(it.capacity_up_mbps)} Mbps</td>
                        <td>{it.cost}{it.metered ? ' (tarifado)' : ''}</td>
                      </motion.tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </LayoutGroup>
            <Card title="Timeline de failover">
              <Timeline
                entries={failovers.map((f, i) => ({ id: `${f.ts}-${i}`, when: when(f.ts), title: f.summary, detail: f.kind, tone: /down|fail/i.test(f.summary) ? 'crit' : 'info' }))}
                empty="Nenhum evento de failover registrado (probes desligados: sem medição ≠ sem falhas)."
              />
            </Card>
          </div>
        )}
      </QueryView>
    </div>
  );
}

function BestCard({ title, item }: { title: string; item?: RankingItem }) {
  return (
    <Card title={title}>
      {item ? (
        <div className="row">
          <Gauge value={item.score} title={title} size={96} />
          <div className="small"><strong>{item.name}</strong><div>{ms(item.latency_ms)} · {ms(item.jitter_ms)} jitter</div></div>
        </div>
      ) : (
        <Unknown text="sem medição" />
      )}
    </Card>
  );
}
