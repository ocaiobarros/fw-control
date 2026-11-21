import { useState } from 'react';
import { useObservedNat } from '../../api/observed';
import type { NatRule } from '../../api/types';
import { CollectionPanel } from '../../candidate/CollectionPanel';
import { useCandidate } from '../../candidate/CandidateContext';
import { findingBadges } from '../../candidate/FindingsList';
import { nameOf } from '../../candidate/refs';
import { useConfig } from '../../api/config';
import { PageHeader } from '../../components/PageHeader';
import { Badge, Card, DataTable, QueryView, Tabs } from '../../design-system';
import { num } from '../../lib/format';
import { NatForm } from './NatForm';

export default function NatPage() {
  const [tab, setTab] = useState('obs');
  const nat = useObservedNat();
  const { doc, configId } = useCandidate();
  const cfg = useConfig(configId);
  return (
    <div className="page">
      <PageHeader title="NAT" source="BOTH" gate="NAT_POLICY" subtitle="NAT é um modelo separado das políticas de firewall: SNAT, MASQUERADE, DNAT, port forward, 1:1, redirect e hairpin." />
      <Tabs tabs={[{ id: 'obs', label: 'Observado' }, { id: 'cand', label: 'Candidato' }]} active={tab} onChange={setTab}>
        {tab === 'obs' ? (
          <QueryView q={nat} what="ler NAT">
            {(d) => (
              <DataTable
                rows={d.items}
                rowKey={(r, i) => `${r.table}-${r.chain}-${i}`}
                columns={[
                  { key: 'k', header: 'Tipo', render: (r) => <Badge tone={r.status === 'OPAQUE_UNMANAGED' ? 'unknown' : 'info'}>{r.kind}</Badge> },
                  { key: 'm', header: 'Regra', render: (r) => <code className="small">{r.match}</code> },
                  { key: 't', header: 'Tradução', render: (r) => Object.entries(r.translate).map(([k, v]) => `${k} ${String(v)}`).join(' ') || '—' },
                  { key: 'h', header: 'Hook', render: (r) => r.hook ?? '—' },
                  { key: 'o', header: 'Dono', render: (r) => <span className="small">{r.owner}</span> },
                  { key: 'p', header: 'Pacotes', render: (r) => (r.packets === null ? '—' : num(r.packets)) },
                ]}
              />
            )}
          </QueryView>
        ) : (
          <Card>
            <CollectionPanel<NatRule>
              collection="nat"
              noun="regra NAT"
              sortable
              renderSortable={(r, i, handle) => (
                <div className="sortable-row card" style={{ padding: 10, opacity: r.enabled ? 1 : 0.6 }}>
                  {handle}
                  <span className="muted mono">#{i + 1}</span>
                  <strong>{r.name}</strong>
                  <Badge tone="info">{r.kind}</Badge>
                  <span className="small">
                    {r.in_zones.join(', ') || r.out_zones.join(', ')} {r.dst_addrs.length ? `→ ${r.dst_addrs.map((x) => nameOf(doc, x)).join(', ')}` : ''}
                    {r.translate_addr ? ` ⇒ ${r.translate_addr}${r.translate_port ? `:${r.translate_port}` : ''}` : ''}
                    {r.hairpin_zones.length ? ` · hairpin ${r.hairpin_zones.join(', ')}` : ''}
                  </span>
                  {findingBadges(cfg.data?.validation, r.id)}
                </div>
              )}
              columns={[]}
              form={(init, done) => (doc ? <NatForm initial={init} doc={doc} done={done} /> : null)}
            />
          </Card>
        )}
      </Tabs>
    </div>
  );
}
