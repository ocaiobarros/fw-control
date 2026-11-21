import { useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage, itemsOf } from '../api/client';
import type { ConfigSummary, CreateConfigRequest } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { useApi } from '../hooks/useApi';
import { CONFIG_CREATE_PERMS } from '../nav';
import { fmtDate } from '../format';
import { Badge, ErrorBox, Loading } from '../components/ui';
import { useCandidate } from './CandidateContext';

/** Choose or create a candidate config version (/configs). */
export function ConfigSelector() {
  const { configId, setConfigId } = useCandidate();
  const { canAny } = useAuth();
  const list = useApi<unknown>('/configs');
  const configs = itemsOf<ConfigSummary>(list.data);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState<CreateConfigRequest>({ name: '', comment: '', from: 'empty' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // drop a stale selection (config deleted, other site)
  useEffect(() => {
    if (list.data !== undefined && configId && !configs.some((c) => c.id === configId)) setConfigId(null);
  }, [list.data, configId, configs, setConfigId]);

  const selected = configs.find((c) => c.id === configId);
  const canCreate = canAny(CONFIG_CREATE_PERMS);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const created = await api.post<ConfigSummary>('/configs', form);
      list.reload();
      if (created && created.id) setConfigId(created.id);
      setCreating(false);
      setForm({ name: '', comment: '', from: 'empty' });
    } catch (e2) {
      setErr(errorMessage(e2));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="config-selector">
      <div className="row">
        <label className="field field-inline">
          <span>Versão de configuração candidata</span>
          {list.loading && list.data === undefined ? (
            <Loading label="Carregando versões…" />
          ) : (
            <select value={configId ?? ''} onChange={(e) => setConfigId(e.target.value || null)}>
              <option value="">— selecione —</option>
              {configs.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                  {c.state ? ` [${c.state}]` : ''}
                </option>
              ))}
            </select>
          )}
        </label>
        {selected && (
          <span className="muted">
            {selected.state && <Badge tone="accent">{selected.state}</Badge>} atualizado {fmtDate(selected.updated_at ?? selected.created_at)}
            {selected.comment ? ` · ${selected.comment}` : ''}
          </span>
        )}
        {canCreate && (
          <button type="button" className="btn" onClick={() => setCreating((v) => !v)} aria-expanded={creating}>
            {creating ? 'Cancelar' : 'Nova versão'}
          </button>
        )}
      </div>
      {list.error ? <ErrorBox error={list.error} onRetry={list.reload} /> : null}
      {creating && (
        <form className="form form-grid" onSubmit={submit}>
          <label className="field">
            <span>Nome</span>
            <input required maxLength={63} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </label>
          <label className="field">
            <span>Comentário</span>
            <input value={form.comment} onChange={(e) => setForm({ ...form, comment: e.target.value })} />
          </label>
          <label className="field">
            <span>Origem</span>
            <select value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })}>
              <option value="empty">Vazia</option>
              <option value="sample">Exemplo (sample)</option>
              {configs.map((c) => (
                <option key={c.id} value={c.id}>
                  Copiar de: {c.name}
                </option>
              ))}
            </select>
          </label>
          <div className="form-actions">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Criando…' : 'Criar versão'}
            </button>
          </div>
          {err && (
            <div className="state state-error" role="alert">
              {err}
            </div>
          )}
        </form>
      )}
    </div>
  );
}
