import { useSearchParams } from 'react-router-dom';
import { useInterfaces } from '../../api/observed';
import type { Vlan } from '../../api/types';
import { CollectionPanel } from '../../candidate/CollectionPanel';
import { useCandidate } from '../../candidate/CandidateContext';
import { PageHeader } from '../../components/PageHeader';
import { Badge, Card, DataTable, QueryView, Tabs } from '../../design-system';
import { useState } from 'react';
import { VlanForm } from './VlanForm';

export default function VlansPage() {
  const [sp] = useSearchParams();
  const [tab, setTab] = useState(sp.get('novo') ? 'cand' : 'obs');
  const ifs = useInterfaces();
  const { doc } = useCandidate();
  const parents = (ifs.data?.items ?? []).filter((i) => i.kind === 'physical' || i.kind === 'bond').map((i) => i.name);
  return (
    <div className="page">
      <PageHeader title="VLANs" source="BOTH" gate="VLAN_MANAGEMENT" subtitle="VLANs observadas no host e VLANs propostas no candidato. Nada é criado no host." />
      <Tabs tabs={[{ id: 'obs', label: 'Observado' }, { id: 'cand', label: 'Candidato' }]} active={tab} onChange={setTab}>
        {tab === 'obs' ? (
          <QueryView q={ifs} what="ler interfaces">
            {(d) => (
              <DataTable
                rows={d.items.filter((i) => i.kind === 'vlan')}
                rowKey={(r) => r.name}
                empty="Nenhuma VLAN observada."
                columns={[
                  { key: 'n', header: 'Interface', render: (r) => <code>{r.name}</code> },
                  { key: 'id', header: 'VLAN', render: (r) => r.vlan_id ?? '—' },
                  { key: 'p', header: 'Pai', render: (r) => r.parent ?? '—' },
                  { key: 'a', header: 'Endereços', render: (r) => [...r.ipv4, ...r.ipv6].join(', ') || '—' },
                  { key: 'm', header: 'MTU', render: (r) => r.mtu ?? '—' },
                  { key: 's', header: 'Estado', render: (r) => <Badge tone={r.state === 'UP' ? 'ok' : 'warn'}>{r.state ?? '?'}</Badge> },
                ]}
              />
            )}
          </QueryView>
        ) : (
          <Card>
            <CollectionPanel<Vlan>
              collection="vlans"
              noun="VLAN"
              openNew={!!sp.get('novo')}
              emptyHint="Use + VLAN para propor uma VLAN (ex.: 110 Financeiro em enp5s0)."
              columns={[
                { key: 'id', header: 'VLAN', render: (r) => r.vlan_id },
                { key: 'n', header: 'Nome', render: (r) => r.name },
                { key: 'p', header: 'Pai', render: (r) => <code>{r.parent}</code> },
                { key: 'a', header: 'IPv4', render: (r) => r.ipv4 ?? '—' },
                { key: 'z', header: 'Zona', render: (r) => r.zone ?? '—' },
                { key: 'm', header: 'MTU', render: (r) => r.mtu },
                { key: 'd', header: 'DHCP', render: (r) => (r.dhcp ? 'sim' : 'não') },
              ]}
              form={(init, done) => (doc ? <VlanForm initial={init} doc={doc} parents={parents} done={done} /> : null)}
            />
          </Card>
        )}
      </Tabs>
    </div>
  );
}
