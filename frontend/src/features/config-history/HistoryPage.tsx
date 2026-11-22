import { useState } from 'react';
import { useConfigs, useDiff, exportConfig } from '../../api/config';
import { useCandidate } from '../../candidate/CandidateContext';
import { PageHeader } from '../../components/PageHeader';
import { Button, CodeViewer, DataTable, DiffViewer, Modal, QueryView, Select, StatusBadge, useToast } from '../../design-system';
import { when } from '../../lib/format';

/** Versions, compare A vs B, clone ("reverter" = NEW candidate, never a silent rollback, §411), export JSON/nft. */
export default function HistoryPage() {
  const list = useConfigs();
  const { select, create } = useCandidate();
  const toast = useToast();
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const diff = useDiff(b || null, a || null);
  const [exported, setExported] = useState<string | null>(null);
  const items = list.data?.items ?? [];
  const opts = items.map((v) => ({ value: v.id, label: `${v.name} · rev ${v.revision} · ${v.state}` }));
  return (
    <div className="page">
      <PageHeader title="Histórico de configuração" source="CANDIDATE" subtitle="Cada versão guarda autor, data, comentário, validação e resultado. Reverter cria um NOVO candidato." />
      <QueryView q={list} what="listar versões">
        {() => (
          <DataTable rows={items} rowKey={(v) => v.id} empty={<span className="block max-w-3xl text-left">Nenhuma versão de configuração candidata foi criada ainda. Em OBSERVE_ONLY, versões existem só como candidatos (nada é aplicado ao firewall). Crie um candidato em Firewall → Candidato para começar o histórico.</span>} columns={[
            { key: 'n', header: 'Nome', render: (v) => <strong>{v.name}</strong> },
            { key: 's', header: 'Estado', render: (v) => <StatusBadge status={v.state} /> },
            { key: 'r', header: 'Rev.', render: (v) => v.revision },
            { key: 'a', header: 'Autor', render: (v) => v.author },
            { key: 'u', header: 'Atualizado', render: (v) => when(v.updated_at) },
            { key: 'v', header: 'Validação', render: (v) => (v.validation_ok === null ? '—' : <StatusBadge status={v.validation_ok ? 'PASS' : 'FAILED'} />) },
            { key: 'x', header: '', render: (v) => (
              <div className="row" style={{ gap: 4 }}>
                <Button size="sm" onClick={() => select(v.id)}>Abrir</Button>
                <Button size="sm" onClick={async () => { await create(`Cópia de ${v.name}`.slice(0, 80), v.id); toast.push('ok', 'Novo candidato criado a partir da versão'); }}>Clonar / reverter para esta</Button>
                <Button size="sm" variant="ghost" onClick={async () => { const r = await exportConfig(v.id, 'json'); setExported(JSON.stringify(r.content, null, 2)); }}>Export JSON</Button>
              </div>
            ) },
          ]} />
        )}
      </QueryView>
      <h2 style={{ marginTop: 24 }}>Comparar versões</h2>
      <div className="row">
        <Select label="Versão A (base)" value={a} onChange={(e) => setA(e.target.value)} options={opts} placeholder="—" />
        <Select label="Versão B" value={b} onChange={(e) => setB(e.target.value)} options={opts} placeholder="—" />
      </div>
      {a && b && <QueryView q={diff} what="comparar">{(d) => <DiffViewer human={d.human} technical={d.technical} />}</QueryView>}
      <Modal open={!!exported} onClose={() => setExported(null)} title="Export (sem segredos)" wide>
        <p className="small muted">Selecione e copie o conteúdo. (O sandbox do navegador pode bloquear downloads automáticos.)</p>
        <CodeViewer text={exported ?? ''} />
      </Modal>
    </div>
  );
}
