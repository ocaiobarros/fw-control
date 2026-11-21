import { useState } from 'react';
import { useAudit, useAuditVerify, type AuditFilter } from '../../api/system';
import type { AuditItem } from '../../api/types';
import { PageHeader } from '../../components/PageHeader';
import { Badge, Button, CodeViewer, DataTable, Drawer, Input, QueryView, StatusBadge } from '../../design-system';
import { when } from '../../lib/format';

const PAGE = 100;

export default function AuditPage() {
  const [f, setF] = useState<AuditFilter>({ limit: PAGE, offset: 0 });
  const q = useAudit(f);
  const verify = useAuditVerify();
  const [sel, setSel] = useState<AuditItem | null>(null);
  return (
    <div className="page">
      <PageHeader title="Auditoria" subtitle="Registro append-only com hash chain: evidência de adulteração (não garante imutabilidade)."
        actions={<Button onClick={() => verify.mutate()} loading={verify.isPending}>Verificar cadeia de hash</Button>} />
      {verify.data && (
        <div className={`callout ${verify.data.ok ? 'info' : 'crit'}`} style={{ marginBottom: 12 }} role="status">
          <StatusBadge status={verify.data.ok ? 'OK' : 'FAILED'} label={verify.data.ok ? 'Cadeia íntegra' : `Quebra no evento ${verify.data.broken_at}`} /> {verify.data.checked} eventos verificados. {verify.data.note}
        </div>
      )}
      <div className="row" style={{ marginBottom: 12 }}>
        <Input aria-label="Ator" placeholder="Ator…" value={f.actor ?? ''} onChange={(e) => setF({ ...f, actor: e.target.value || undefined, offset: 0 })} />
        <Input aria-label="Ação" placeholder="Ação (ex.: config.)" value={f.action ?? ''} onChange={(e) => setF({ ...f, action: e.target.value || undefined, offset: 0 })} />
        <Input aria-label="Resultado" placeholder="Resultado (SUCCESS, DENIED…)" value={f.result ?? ''} onChange={(e) => setF({ ...f, result: e.target.value || undefined, offset: 0 })} />
      </div>
      <QueryView q={q} what="ler auditoria">
        {(d) => (
          <div className="col">
            <div className="row between small muted">
              <span>{d.total} eventos</span>
              <span className="row">
                <Button size="sm" disabled={f.offset === 0} onClick={() => setF({ ...f, offset: Math.max(0, f.offset - PAGE) })}>‹</Button>
                <Button size="sm" disabled={f.offset + PAGE >= d.total} onClick={() => setF({ ...f, offset: f.offset + PAGE })}>›</Button>
              </span>
            </div>
            <DataTable rows={d.items} rowKey={(r) => String(r.id)} onRowClick={setSel} columns={[
              { key: 't', header: 'Quando', render: (r) => when(r.ts) },
              { key: 'a', header: 'Quem', render: (r) => r.actor },
              { key: 'i', header: 'Origem', render: (r) => r.source_ip ?? '—' },
              { key: 'x', header: 'Ação', render: (r) => <code>{r.action}</code> },
              { key: 'g', header: 'Alvo', render: (r) => <span className="small">{r.target ?? '—'}</span> },
              { key: 'r', header: 'Resultado', render: (r) => <StatusBadge status={r.result === 'SUCCESS' ? 'OK' : r.result === 'DENIED' || r.result === 'FAILURE' ? 'FAILED' : 'WARNING'} label={r.result} /> },
              { key: 'm', header: 'Motivo', render: (r) => r.reason ?? '' },
            ]} />
          </div>
        )}
      </QueryView>
      <Drawer open={!!sel} onClose={() => setSel(null)} title={`Evento ${sel?.id ?? ''}`}>
        {sel && (
          <div className="col small">
            <div>{when(sel.ts)} · {sel.actor} · sessão {sel.session ?? '—'}</div>
            <div><Badge tone="neutral">{sel.action}</Badge> {sel.target}</div>
            {sel.approver && <div>Aprovador: {sel.approver}</div>}
            <h3>Antes</h3>
            <CodeViewer text={pretty(sel.before)} />
            <h3>Depois</h3>
            <CodeViewer text={pretty(sel.after)} />
          </div>
        )}
      </Drawer>
    </div>
  );
}

function pretty(s: string | null): string {
  if (!s) return '—';
  try {
    return JSON.stringify(JSON.parse(s), null, 2);
  } catch {
    return s;
  }
}
