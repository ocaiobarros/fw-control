import { useMemo, useState } from 'react';
import { useTimeline } from '../../api/system';
import { PageHeader } from '../../components/PageHeader';
import { Input, QueryView, Select, Timeline } from '../../design-system';
import { when } from '../../lib/format';

/** Correlated timeline: user actions (audit) + config drift + collector errors + ingest gaps. */
export default function ForensicsPage() {
  const q = useTimeline(1000);
  const [kind, setKind] = useState('');
  const [text, setText] = useState('');
  const kinds = useMemo(() => Array.from(new Set((q.data?.items ?? []).map((i) => i.kind))), [q.data]);
  const items = useMemo(() => (q.data?.items ?? []).filter((i) => (!kind || i.kind === kind) && (!text || `${i.summary} ${i.source}`.toLowerCase().includes(text.toLowerCase()))), [q.data, kind, text]);
  return (
    <div className="page">
      <PageHeader title="Forense" source="OBSERVED" subtitle="Correlação temporal de ações de usuários, mudanças de configuração, drift e lacunas de telemetria." />
      <div className="row" style={{ marginBottom: 12 }}>
        <Select aria-label="Tipo" value={kind} onChange={(e) => setKind(e.target.value)} options={kinds.map((k) => ({ value: k, label: k }))} placeholder="Todos os tipos" />
        <Input aria-label="Buscar" placeholder="Buscar…" value={text} onChange={(e) => setText(e.target.value)} />
      </div>
      <QueryView q={q} what="montar a timeline">
        {() => (
          <Timeline entries={items.slice(0, 300).map((i, idx) => ({
            id: `${i.ts}-${idx}`, when: when(i.ts), title: <><strong>{i.kind}</strong> · {i.summary}</>, detail: `origem: ${i.source}`,
            tone: /DENIED|FAILURE|error|GAP|drift/i.test(`${i.kind} ${i.summary}`) ? 'warn' : 'info',
          }))} />
        )}
      </QueryView>
    </div>
  );
}
