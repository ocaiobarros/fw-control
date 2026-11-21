import { JournalStatusView } from '../components/JournalStatusView';
import { Card, PageHeader } from '../components/ui';

export function LogsPage() {
  return (
    <div className="page">
      <PageHeader title="Logs" source="OBSERVED" />
      <Card title="Journal segmentado — estado e gaps">
        <JournalStatusView />
      </Card>
    </div>
  );
}
