import { useEffect, useState, type FormEvent } from 'react';
import { api, errorMessage, qs } from '../api/client';
import type { AuditPage as AuditPageData, AuditVerify } from '../api/types';
import { useApi } from '../hooks/useApi';
import { fmtDate, fmtNum } from '../format';
import { AsyncView, Badge, Card, JsonBlock, Notice, PageHeader, Pagination } from '../components/ui';

const LIMIT = 50;

function VerifyChain() {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<AuditVerify | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const run = async () => {
    setBusy(true);
    setErr(null);
    setRes(null);
    try {
      setRes(await api.get<AuditVerify>('/audit/verify'));
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const ok = res ? (res.ok ?? res.valid) : undefined;
  const checked = res ? (res.checked ?? res.count) : undefined;
  const bad = res ? (res.first_bad_id ?? res.broken_at) : undefined;
  return (
    <Card title="Integridade do registro de auditoria">
      <p className="muted">
        O registro é append-only e encadeado por hash: a verificação detecta <strong>evidência de adulteração</strong>{' '}
        (alteração, remoção ou reordenação de registros). Ela não impede a adulteração; apenas a torna detectável.
      </p>
      <button type="button" className="btn btn-primary" onClick={run} disabled={busy}>
        {busy ? 'Verificando…' : 'Verificar cadeia de hash'}
      </button>
      {err && (
        <div className="state state-error" role="alert">
          {err}
        </div>
      )}
      {res &&
        (ok === true ? (
          <Notice tone="ok">
            Cadeia consistente: nenhuma evidência de adulteração{checked !== undefined ? ` em ${fmtNum(checked)} registros verificados` : ''}.
          </Notice>
        ) : ok === false ? (
          <Notice tone="crit">
            <strong>Evidência de adulteração detectada</strong>
            {bad !== undefined && bad !== null ? ` a partir do registro ${String(bad)}` : ''}.{res.detail ? ` ${res.detail}` : ''}
          </Notice>
        ) : (
          <Notice tone="warn">
            Resultado em formato não reconhecido:
            <JsonBlock value={res} />
          </Notice>
        ))}
    </Card>
  );
}

export function AuditPage() {
  const [offset, setOffset] = useState(0);
  const [actor, setActor] = useState('');
  const [action, setAction] = useState('');
  const [applied, setApplied] = useState({ actor: '', action: '' });
  useEffect(() => setOffset(0), [applied]);
  const state = useApi<AuditPageData>(`/audit${qs({ limit: LIMIT, offset, actor: applied.actor, action: applied.action })}`);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setApplied({ actor: actor.trim(), action: action.trim() });
  };
  return (
    <div className="page">
      <PageHeader title="Auditoria" />
      <VerifyChain />
      <Card title="Registros">
        <form className="filters" onSubmit={submit} role="search">
          <label className="field field-inline">
            <span>Ator</span>
            <input value={actor} onChange={(e) => setActor(e.target.value)} />
          </label>
          <label className="field field-inline">
            <span>Ação</span>
            <input value={action} onChange={(e) => setAction(e.target.value)} placeholder="ex.: auth.login" />
          </label>
          <button type="submit" className="btn btn-primary">
            Filtrar
          </button>
        </form>
        <AsyncView state={state} isEmpty={(d) => d.items.length === 0} emptyText="Nenhum registro.">
          {(d) => (
            <>
              <div className="table-wrap">
                <table className="table table-compact">
                  <thead>
                    <tr>
                      <th scope="col">#</th>
                      <th scope="col">Quando</th>
                      <th scope="col">Ator</th>
                      <th scope="col">IP de origem</th>
                      <th scope="col">Ação</th>
                      <th scope="col">Alvo</th>
                      <th scope="col">Resultado</th>
                      <th scope="col">Motivo</th>
                      <th scope="col">Antes / depois</th>
                    </tr>
                  </thead>
                  <tbody>
                    {d.items.map((a) => (
                      <tr key={String(a.id)}>
                        <td className="num">{String(a.id)}</td>
                        <td>{fmtDate(a.ts)}</td>
                        <td>{a.actor ?? '—'}</td>
                        <td className="mono">{a.source_ip ?? '—'}</td>
                        <td className="mono">{a.action}</td>
                        <td className="mono small">{a.target ?? '—'}</td>
                        <td>
                          {a.result ? <Badge tone={/ok|success|allow/i.test(a.result) ? 'ok' : /deny|fail|error/i.test(a.result) ? 'crit' : 'neutral'}>{a.result}</Badge> : '—'}
                        </td>
                        <td className="small">{a.reason ?? '—'}</td>
                        <td>
                          {a.before == null && a.after == null ? (
                            '—'
                          ) : (
                            <details>
                              <summary>ver</summary>
                              <div className="small">antes:</div>
                              <JsonBlock value={a.before} />
                              <div className="small">depois:</div>
                              <JsonBlock value={a.after} />
                            </details>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination total={d.total} limit={LIMIT} offset={offset} onChange={setOffset} />
            </>
          )}
        </AsyncView>
      </Card>
    </div>
  );
}
