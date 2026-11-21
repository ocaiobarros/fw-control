import { useState } from 'react';
import { TimelineView } from '../components/TimelineView';
import { PageHeader } from '../components/ui';

export function ForensicsPage() {
  const [limit, setLimit] = useState(200);
  return (
    <div className="page">
      <PageHeader title="Forense" source="OBSERVED">
        <label className="field field-inline">
          <span>Eventos</span>
          <select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
            {[100, 200, 500, 1000].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      </PageHeader>
      <TimelineView limit={limit} />
    </div>
  );
}
