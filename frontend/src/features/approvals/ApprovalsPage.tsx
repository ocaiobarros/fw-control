import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useApprovals, useDiff, useRisk } from '../../api/config';
import type { Approval } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { PageHeader } from '../../components/PageHeader';
import { Button, DataTable, DiffViewer, Drawer, QueryView, StatusBadge, TextArea, useToast } from '../../design-system';
import { api, isApiError } from '../../lib/api';
import { when } from '../../lib/format';

/** Four-eyes approval inbox (§447-449). Requester cannot approve their own request (backend-enforced). */
export default function ApprovalsPage() {
  const q = useApprovals();
  const [sel, setSel] = useState<Approval | null>(null);
  return (
    <div className="page">
      <PageHeader title="Aprovações" subtitle="Solicitações de aplicação (four-eyes). Aprovar não aplica nada por si só; o alvo continua sujeito aos gates." />
      <QueryView q={q} what="listar aprovações">
        {(d) => (
          <DataTable rows={d.items} rowKey={(r) => r.id} onRowClick={setSel} empty={<span className="block max-w-3xl text-left">Não há solicitações porque o appliance está em OBSERVE_ONLY e nenhuma alteração candidata foi enviada para aprovação. Quando a adoção for habilitada, esta área exibirá: solicitação, diff, solicitante, aprovador, status e resultado da aplicação.</span>} columns={[
            { key: 'w', header: 'Quando', render: (r) => when(r.created_at) },
            { key: 'q', header: 'Solicitante', render: (r) => r.requested_by },
            { key: 't', header: 'Alvo', render: (r) => <code>{r.target}</code> },
            { key: 'r', header: 'Motivo', render: (r) => r.reason ?? '—' },
            { key: 's', header: 'Status', render: (r) => <StatusBadge status={r.status} /> },
            { key: 'a', header: 'Aprovador', render: (r) => r.approved_by ?? '—' },
          ]} />
        )}
      </QueryView>
      <Drawer open={!!sel} onClose={() => setSel(null)} title="Solicitação">
        {sel && <Detail a={sel} close={() => setSel(null)} />}
      </Drawer>
    </div>
  );
}

function Detail({ a, close }: { a: Approval; close: () => void }) {
  const diff = useDiff(a.version_id);
  const risk = useRisk(a.version_id);
  const { can, user } = useAuth();
  const qc = useQueryClient();
  const toast = useToast();
  const [comment, setComment] = useState('');
  const act = async (path: string, body: Record<string, unknown>, label: string) => {
    try {
      await api(path, { method: 'POST', body });
      toast.push('ok', label);
      void qc.invalidateQueries({ queryKey: ['approvals'] });
      return true;
    } catch (e) {
      toast.push('crit', `${label}: falhou`, isApiError(e) ? `${e.code} — ${e.detail || e.title}` : '');
      return false;
    }
  };
  const own = a.requested_by === user?.username;
  return (
    <div className="col">
      <div className="small">{a.requested_by} · {when(a.created_at)} · alvo <code>{a.target}</code> · <StatusBadge status={a.status} /></div>
      <div><strong>Motivo:</strong> {a.reason}</div>
      <QueryView q={risk} what="calcular risco">{(r) => <div><StatusBadge status={r.risk.level} label={`Risco ${r.risk.level}`} /> {r.risk.reasons.join('; ')}</div>}</QueryView>
      <QueryView q={diff} what="calcular diff">{(d) => <DiffViewer human={d.human} technical={d.technical} />}</QueryView>
      <h3>Comentários</h3>
      <ul className="small">{a.comments.map((c, i) => <li key={i}><strong>{c.author}</strong> ({when(c.created_at)}): {c.body}</li>)}</ul>
      <TextArea label="Comentário" value={comment} onChange={(e) => setComment(e.target.value)} />
      <div className="row">
        <Button disabled={!comment.trim()} onClick={async () => { if (await act(`/approvals/${a.id}/comments`, { body: comment }, 'Comentário adicionado')) setComment(''); }}>Comentar</Button>
        {a.status === 'PENDING' && (
          <>
            <Button variant="primary" disabled={!can('config.approve') || own} disabledReason={own ? 'O aprovador deve ser outra pessoa (four-eyes)' : 'Requer config.approve'}
              onClick={async () => { if (await act(`/approvals/${a.id}/approve`, { comment }, 'Aprovado')) close(); }}>Aprovar</Button>
            <Button variant="danger" disabled={!can('config.approve') || own} disabledReason="Requer config.approve e outra pessoa"
              onClick={async () => { if (await act(`/approvals/${a.id}/reject`, { comment }, 'Rejeitado')) close(); }}>Rejeitar</Button>
          </>
        )}
      </div>
    </div>
  );
}
