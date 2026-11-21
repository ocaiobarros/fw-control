import { useMemo } from 'react';
import { useTimeline } from '../../api/system';
import { IncidentCard } from '../../components/Cards';
import { PageHeader } from '../../components/PageHeader';
import { EmptyState, QueryView } from '../../design-system';

const INCIDENT = /drift|error|gap|denied|attack|threat|rollback|down/i;

export default function IncidentsPage() {
  const tl = useTimeline(500);
  const items = useMemo(() => (tl.data?.items ?? []).filter((i) => INCIDENT.test(`${i.kind} ${i.summary}`)), [tl.data]);
  return (
    <div className="page">
      <PageHeader title="Incidentes" source="OBSERVED" subtitle="Eventos operacionais relevantes (drift, gaps de telemetria, apply negado, erros do collector)." />
      <QueryView q={tl} what="ler eventos">
        {() => (items.length ? <div className="grid cols-2">{items.map((i, idx) => <IncidentCard key={`${i.ts}-${idx}`} item={i} />)}</div> : <EmptyState title="Nenhum incidente registrado." />)}
      </QueryView>
    </div>
  );
}
