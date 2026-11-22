import { useState } from 'react';
import { useTop } from '../../api/observed';
import type { TopResp } from '../../api/types';
import { AccountingNotice } from '../../components/AccountingNotice';
import { PageHeader } from '../../components/PageHeader';
import { BarList, Button, Card, DataTable, QueryView, Tabs } from '../../design-system';
import { bytes, ctBytes, num } from '../../lib/format';

type By = 'src' | 'dst' | 'dport' | 'protocol';
type Metric = 'sessions' | 'bytes';

/** Ranking puro (testável): a métrica efetiva vem da API; sem accounting só existe "Por sessões". */
export function TopRanking({ d, onMetric }: { d: TopResp; onMetric?: (m: Metric) => void }) {
  const byBytes = d.metric === 'bytes';
  const bytesOk = d.metrics_available.includes('bytes');
  return (
    <div className="col">
      <AccountingNotice accounting={d.accounting} />
      <div className="row" role="group" aria-label="Métrica do ranking">
        <Button size="sm" variant={byBytes ? 'default' : 'primary'} aria-pressed={!byBytes} onClick={() => onMetric?.('sessions')}>Por sessões</Button>
        <Button size="sm" variant={byBytes ? 'primary' : 'default'} aria-pressed={byBytes} disabled={!bytesOk}
          disabledReason={d.warning ?? 'Bytes indisponíveis'} onClick={() => onMetric?.('bytes')}>
          {bytesOk ? 'Por bytes' : 'Por bytes (indisponível)'}
        </Button>
      </div>
      <div className="grid cols-2">
        <Card title={byBytes ? 'Por bytes' : 'Por sessões'}>
          <BarList
            items={d.items.slice(0, 15).map((i) => ({ key: i.key, value: byBytes ? i.bytes ?? 0 : i.sessions }))}
            format={byBytes ? bytes : num}
          />
        </Card>
        <DataTable rows={d.items} rowKey={(r) => r.key} empty="Nenhuma sessão na amostra de conntrack mais recente." columns={[
          { key: 'k', header: 'Chave', render: (r) => <code>{r.key}</code> },
          { key: 's', header: 'Sessões', render: (r) => num(r.sessions) },
          { key: 'b', header: 'Bytes', render: (r) => ctBytes(r.bytes) },
        ]} />
      </div>
    </div>
  );
}

export default function IntelPage() {
  const [by, setBy] = useState<By>('src');
  const [metric, setMetric] = useState<Metric>('sessions');
  const q = useTop(by, metric);
  return (
    <div className="page">
      <PageHeader title="Inteligência" source="OBSERVED" subtitle="Top talkers a partir de amostras de conntrack (metadados apenas; sem payload)." />
      <Tabs tabs={[{ id: 'src', label: 'Origens' }, { id: 'dst', label: 'Destinos' }, { id: 'dport', label: 'Portas' }, { id: 'protocol', label: 'Protocolos' }]} active={by} onChange={(v) => setBy(v as By)}>
        <QueryView q={q} what="calcular o ranking">
          {(d) => <TopRanking d={d} onMetric={setMetric} />}
        </QueryView>
      </Tabs>
    </div>
  );
}
