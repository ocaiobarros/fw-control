import { useState } from 'react';
import { useConfigs } from '../api/config';
import { useAuth } from '../auth/AuthContext';
import { Button, Input, Modal, Select, StatusBadge } from '../design-system';
import { isApiError } from '../lib/api';
import { when } from '../lib/format';
import { useCandidate } from './CandidateContext';

/** Choose or create the working candidate. Creating never touches the host. */
export function ConfigSelector() {
  const { configId, select, create, version } = useCandidate();
  const { canAny } = useAuth();
  const list = useConfigs();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [from, setFrom] = useState('empty');
  const [err, setErr] = useState<string | null>(null);
  const canCreate = canAny(['policy.write']);
  const items = list.data?.items ?? [];
  return (
    <div className="row">
      <Select
        aria-label="Configuração candidata"
        value={configId ?? ''}
        onChange={(e) => select(e.target.value || null)}
        placeholder="— selecione um candidato —"
        options={items.map((v) => ({ value: v.id, label: `${v.name} · ${v.state} · rev ${v.revision} · ${when(v.updated_at)}` }))}
      />
      {version && <StatusBadge status={version.state} />}
      <Button size="sm" onClick={() => setOpen(true)} disabled={!canCreate} disabledReason="Requer policy.write">
        + Novo candidato
      </Button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Novo candidato"
        footer={
          <>
            <Button onClick={() => setOpen(false)}>Cancelar</Button>
            <Button
              variant="primary"
              disabled={!name.trim()}
              disabledReason="Informe um nome"
              onClick={async () => {
                try {
                  await create(name.trim(), from);
                  setOpen(false);
                  setName('');
                } catch (e) {
                  setErr(isApiError(e) ? e.detail || e.title : 'Falha ao criar');
                }
              }}
            >
              Criar
            </Button>
          </>
        }
      >
        <div className="col">
          <Input label="Nome" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          <Select
            label="Base"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            options={[
              { value: 'empty', label: 'Vazio' },
              { value: 'sample', label: 'Modelo do LAB (fixture identificada, não é produção)' },
              ...items.map((v) => ({ value: v.id, label: `Clonar: ${v.name} (rev ${v.revision})` })),
            ]}
          />
          <p className="small muted">Um candidato é um rascunho salvo no banco do produto. Nada é aplicado ao firewall.</p>
          {err && <div className="callout crit" role="alert">{err}</div>}
        </div>
      </Modal>
    </div>
  );
}

/** Guard: pages that edit the candidate render this when none is selected (never an empty screen). */
export function NeedCandidate() {
  return (
    <div className="empty">
      <strong>Nenhum candidato selecionado.</strong>
      <div className="small" style={{ margin: '6px 0 12px' }}>Selecione ou crie uma configuração candidata para editar. O estado OBSERVADO continua disponível nas abas de leitura.</div>
      <ConfigSelector />
    </div>
  );
}
