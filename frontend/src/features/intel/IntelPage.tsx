import { useState } from 'react';
import { useTop } from '../../api/observed';
import { PageHeader } from '../../components/PageHeader';
import { BarList, Card, DataTable, QueryView, Tabs } from '../../design-system';
import { bytes, num } from '../../lib/format';

type By = 'src' | 'dst' | 'dport' | 'protocol';

export default function IntelPage() {
  const [by, setBy] = useState<By>('src');
  const q = useTop(by);
  return (
    <div className="page">
      <PageHeader title="Inteligência" source="OBSERVED" subtitle="Top talkers a partir de amostras de conntrack (metadados apenas; sem payload)." />
      <Tabs tabs={[{ id: 'src', label: 'Origens' }, { id: 'dst', label: 'Destinos' }, { id: 'dport', label: 'Portas' }, { id: 'protocol', label: 'Protocolos' }]} active={by} onChange={(v) => setBy(v as By)}>
        <QueryView q={q} what="calcular o ranking">
          {(d) => (
            <div className="grid cols-2">
              <Card title="Por bytes"><BarList items={d.items.slice(0, 15).map((i) => ({ key: i.key, value: i.bytes }))} format={bytes} /></Card>
              <DataTable rows={d.items} rowKey={(r) => r.key} columns={[
                { key: 'k', header: 'Chave', render: (r) => <code>{r.key}</code> },
                { key: 's', header: 'Sessões', render: (r) => num(r.sessions) },
                { key: 'b', header: 'Bytes', render: (r) => bytes(r.bytes) },
              ]} />
            </div>
          )}
        </QueryView>
      </Tabs>
    </div>
  );
}
