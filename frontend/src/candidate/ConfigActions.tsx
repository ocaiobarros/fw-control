import { useState } from 'react';
import { api, errorMessage, isApiError, itemsOf } from '../api/client';
import type { ConfigSummary, DiffResponse, RenderResponse, ValidationResult } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { useApi } from '../hooks/useApi';
import { BlockedButton, Card, Loading, Notice, Toggle } from '../components/ui';
import { FindingsView } from './FindingsView';

/** Validar · Renderizar · Diff · Aplicar (produção bloqueada; LAB tentado com erro gracioso). */
export function ConfigActions({
  configId,
  validation,
  onValidation,
  validatePath,
  nameOf,
}: {
  configId: string;
  validation: ValidationResult | null;
  onValidation: (r: ValidationResult | null) => void;
  /** Default `/configs/{id}/validate`; network pages use `/configs/{id}/network/validate`. */
  validatePath?: string;
  nameOf?: (id: string) => string | undefined;
}) {
  const { can } = useAuth();
  const base = `/configs/${encodeURIComponent(configId)}`;
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [advanced, setAdvanced] = useState(false);
  const [render, setRender] = useState<RenderResponse | null>(null);
  const [diff, setDiff] = useState<string | null>(null);
  const [against, setAgainst] = useState('');
  const [labResult, setLabResult] = useState<{ ok: boolean; text: string } | null>(null);
  const configs = useApi<unknown>('/configs');
  const others = itemsOf<ConfigSummary>(configs.data).filter((c) => c.id !== configId);

  const act = async (name: string, fn: () => Promise<void>) => {
    setBusy(name);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const validate = () =>
    act('validate', async () => {
      onValidation(await api.post<ValidationResult>(validatePath ?? `${base}/validate`));
    });
  const doRender = () =>
    act('render', async () => {
      setAdvanced(true);
      setRender(await api.get<RenderResponse>(`${base}/render`));
    });
  const doDiff = () =>
    act('diff', async () => {
      const r = await api.get<DiffResponse>(`${base}/diff?against=${encodeURIComponent(against)}`);
      setDiff(r.diff || '(sem diferenças)');
    });
  const applyLab = async () => {
    setBusy('lab');
    setLabResult(null);
    try {
      await api.post(`${base}/apply`, { target: 'lab:fwc-lab-fw' });
      setLabResult({ ok: true, text: 'Aplicado no LAB (namespace fwc-lab-fw). Produção não foi alterada.' });
    } catch (e) {
      if (isApiError(e) && e.code === 'LAB_UNAVAILABLE') {
        setLabResult({
          ok: false,
          text: `LAB_UNAVAILABLE — o LAB não está disponível neste momento${e.detail ? `: ${e.detail}` : ''}. Nenhuma alteração foi feita. Veja Sistema › LAB.`,
        });
      } else {
        setLabResult({ ok: false, text: errorMessage(e) });
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card title="Ações da versão candidata" className="config-actions">
      <div className="btn-row">
        <button type="button" className="btn btn-primary" onClick={validate} disabled={busy !== null}>
          {busy === 'validate' ? 'Validando…' : 'Validar'}
        </button>
        <button type="button" className="btn" onClick={doRender} disabled={busy !== null}>
          {busy === 'render' ? 'Renderizando…' : 'Renderizar'}
        </button>
        <span className="diff-ctl">
          <label className="sr-only" htmlFor={`diff-${configId}`}>
            Comparar com
          </label>
          <select id={`diff-${configId}`} value={against} onChange={(e) => setAgainst(e.target.value)}>
            <option value="">Comparar com…</option>
            {others.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button type="button" className="btn" onClick={doDiff} disabled={busy !== null || !against}>
            {busy === 'diff' ? 'Comparando…' : 'Diff'}
          </button>
        </span>
        <BlockedButton label="Aplicar ao firewall de produção" reason="ADOPTION_NOT_AUTHORIZED" />
        {can('lab.apply') && (
          <button type="button" className="btn" onClick={applyLab} disabled={busy !== null}>
            {busy === 'lab' ? 'Aplicando no LAB…' : 'Aplicar no LAB'}
          </button>
        )}
      </div>
      {busy && <Loading label="Processando…" />}
      {err && (
        <div className="state state-error" role="alert">
          {err}
        </div>
      )}
      {labResult && <Notice tone={labResult.ok ? 'ok' : 'warn'}>{labResult.text}</Notice>}
      {validation && <FindingsView result={validation} nameOf={nameOf} />}
      {diff !== null && (
        <details open className="block">
          <summary>Diff</summary>
          <pre className="code diff">
            {diff.split('\n').map((l, i) => (
              <span key={i} className={l.startsWith('+') ? 'diff-add' : l.startsWith('-') ? 'diff-del' : ''}>
                {l}
                {'\n'}
              </span>
            ))}
          </pre>
        </details>
      )}
      <Toggle checked={advanced} onChange={setAdvanced} label="Avançado (nftables renderizado)" />
      {advanced &&
        (render ? (
          <div className="block">
            <p className="muted">
              {render.rule_count} regras · renderização para <code>table inet fwcontrol</code> (substituição atômica de uma
              tabela própria). Somente texto — não carregado em nenhum host.
            </p>
            {render.warnings.length > 0 && (
              <Notice tone="warn">
                <ul>
                  {render.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </Notice>
            )}
            <pre className="code">{render.text}</pre>
          </div>
        ) : (
          <p className="muted">Clique em Renderizar para gerar o texto nftables.</p>
        ))}
    </Card>
  );
}
