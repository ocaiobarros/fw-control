import { useJournal } from '../../api/system';
import { PageHeader } from '../../components/PageHeader';
import { Card, DataTable, MetricCard, QueryView, StatusBadge } from '../../design-system';
import { bytes, pct, when } from '../../lib/format';

export default function LogsPage() {
  const q = useJournal();
  return (
    <div className="page">
      <PageHeader title="Logs e Telemetria" source="OBSERVED" subtitle="Journal segmentado e limitado. INGEST_GAP = eventos perdidos: ausência de dado nunca é mostrada como zero." />
      <QueryView q={q} what="ler o journal">
        {(d) => (
          <div className="col">
            <div className="grid cols-4">
              <MetricCard label="Pressão" value={<StatusBadge status={d.journal.pressure} />} />
              <MetricCard label="Uso (blocos alocados)" value={bytes(d.journal.allocated_bytes)} sub={`limite ${bytes(d.journal.hard_cap_bytes)} · ${pct((100 * d.journal.allocated_bytes) / d.journal.hard_cap_bytes)}`} />
              <MetricCard label="Segmentos" value={d.journal.segments} sub={d.journal.paused ? 'PAUSADO' : 'ativo'} />
              <MetricCard label="Histórico" value={d.history.backend} sub={`${d.history.retention_days} d · ClickHouse ${d.history.clickhouse}${d.history.shed ? ' · SHED' : ''}`} />
            </div>
            <Card title="Cursores dos consumidores">
              <DataTable rows={Object.entries(d.journal.cursors)} rowKey={([k]) => k} empty="Nenhum consumidor registrado." columns={[
                { key: 'c', header: 'Consumidor', render: ([k]) => k },
                { key: 's', header: 'Segmento', render: ([, v]) => v[0] },
                { key: 'o', header: 'Offset', render: ([, v]) => v[1] },
              ]} />
            </Card>
            <Card title="INGEST_GAP">
              <DataTable rows={d.gaps} rowKey={(g, i) => `${g.ts}-${i}`} empty="Nenhum gap registrado." columns={[
                { key: 't', header: 'Quando', render: (g) => when(g.ts) },
                { key: 'c', header: 'Consumidor', render: (g) => g.consumer },
                { key: 'r', header: 'Motivo', render: (g) => g.reason },
              ]} />
            </Card>
          </div>
        )}
      </QueryView>
    </div>
  );
}
