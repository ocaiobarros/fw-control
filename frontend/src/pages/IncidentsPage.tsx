import { TimelineView } from '../components/TimelineView';
import { Notice, PageHeader } from '../components/ui';

export function IncidentsPage() {
  return (
    <div className="page">
      <PageHeader title="Incidentes" source="OBSERVED" />
      <Notice tone="info">
        Eventos de segurança (incidentes, alertas, drift, conflitos de propriedade, gaps de ingestão) extraídos da linha do
        tempo forense.
      </Notice>
      <TimelineView preFilter={/incident|alert|attack|threat|drift|ownership|conflict|gap|lockout|tamper|security/i} />
    </div>
  );
}
