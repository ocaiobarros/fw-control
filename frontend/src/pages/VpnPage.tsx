import { useState, type FormEvent } from 'react';
import { api, errorMessage } from '../api/client';
import type { ObservedVpn, VpnDryRunRequest, VpnDryRunResponse } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { useApi } from '../hooks/useApi';
import { daysUntil, fmtBytes, fmtDate } from '../format';
import { AsyncView, Badge, Card, Empty, Notice, PageHeader, Val } from '../components/ui';

const WARN_DAYS = 30;

function ExpiryBadge({ expires, status }: { expires: string | null | undefined; status: string }) {
  if (status.toUpperCase().startsWith('R')) return <Badge>revogado</Badge>;
  const d = daysUntil(expires);
  if (d === null) return <Val text="sem dados" />;
  if (d < 0) return <Badge tone="crit">expirado há {-d} dias</Badge>;
  if (d < WARN_DAYS) return <Badge tone="warn">expira em {d} dias</Badge>;
  return <Badge tone="ok">{d} dias</Badge>;
}

function DryRun() {
  const [form, setForm] = useState<VpnDryRunRequest>({ action: 'create', name: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<VpnDryRunResponse | null>(null);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setRes(null);
    try {
      setRes(await api.post<VpnDryRunResponse>('/vpn/dry-run', form));
    } catch (e2) {
      setErr(errorMessage(e2));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Card title="Simular criação/revogação (dry-run)">
      <Notice tone="info">
        Simulação: <strong>nada é executado</strong>. A lista abaixo descreve os passos que seriam necessários; o gate
        VPN_CLIENT_LIFECYCLE está fechado.
      </Notice>
      <form className="form form-grid" onSubmit={submit}>
        <label className="field">
          <span>Ação</span>
          <select value={form.action} onChange={(e) => setForm({ ...form, action: e.target.value === 'revoke' ? 'revoke' : 'create' })}>
            <option value="create">Criar cliente</option>
            <option value="revoke">Revogar cliente</option>
          </select>
        </label>
        <label className="field">
          <span>Nome do cliente (common name)</span>
          <input required pattern="[A-Za-z0-9_.\-]{1,64}" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <div className="form-actions">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Simulando…' : 'Simular (dry-run)'}
          </button>
        </div>
      </form>
      {err && (
        <div className="state state-error" role="alert">
          {err}
        </div>
      )}
      {res && (
        <>
          <p>
            <Badge tone="info">executed: {String(res.executed)}</Badge> — nenhum comando foi executado.
          </p>
          <ol className="steps">
            {[...res.steps]
              .sort((a, b) => a.order - b.order)
              .map((s) => (
                <li key={s.order}>
                  <strong>{s.description}</strong>
                  {s.command && <pre className="code">{s.command}</pre>}
                  {s.files && s.files.length > 0 && <div className="small muted">arquivos: {s.files.join(', ')}</div>}
                  {s.effect && <div className="small">efeito: {s.effect}</div>}
                </li>
              ))}
          </ol>
        </>
      )}
    </Card>
  );
}

export function VpnPage() {
  const state = useApi<ObservedVpn>('/observed/vpn', 60_000);
  const { can } = useAuth();
  return (
    <div className="page">
      <PageHeader title="VPN" source="OBSERVED" />
      <AsyncView state={state}>
        {(v) =>
          !v.openvpn ? (
            <Empty>OpenVPN não observado neste host (sem dados).</Empty>
          ) : (
            <>
              <Card title={`Clientes conectados (${v.openvpn.clients.length})`}>
                {v.openvpn.clients.length === 0 ? (
                  <Empty>Nenhum cliente conectado.</Empty>
                ) : (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th scope="col">Common name</th>
                          <th scope="col">Endereço real</th>
                          <th scope="col">Endereço virtual</th>
                          <th scope="col">Recebido</th>
                          <th scope="col">Enviado</th>
                          <th scope="col">Conectado desde</th>
                          <th scope="col">Cifra</th>
                        </tr>
                      </thead>
                      <tbody>
                        {v.openvpn.clients.map((c) => (
                          <tr key={`${c.common_name}-${c.real_address ?? ''}`}>
                            <td>{c.common_name}</td>
                            <td className="mono">{c.real_address ?? '—'}</td>
                            <td className="mono">{c.virtual_address ?? '—'}</td>
                            <td className="num"><Val text={fmtBytes(c.bytes_received)} /></td>
                            <td className="num"><Val text={fmtBytes(c.bytes_sent)} /></td>
                            <td>{fmtDate(c.connected_since)}</td>
                            <td>{c.cipher ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
              <Card title={`Certificados (${v.openvpn.certificates.length})`}>
                {v.openvpn.certificates.some((c) => {
                  const d = daysUntil(c.expires);
                  return !c.status.toUpperCase().startsWith('R') && d !== null && d < WARN_DAYS;
                }) && <Notice tone="warn">Há certificados expirados ou expirando em menos de {WARN_DAYS} dias.</Notice>}
                {v.openvpn.certificates.length === 0 ? (
                  <Empty>Nenhum certificado observado.</Empty>
                ) : (
                  <div className="table-wrap">
                    <table className="table">
                      <thead>
                        <tr>
                          <th scope="col">Common name</th>
                          <th scope="col">Status</th>
                          <th scope="col">Expira em</th>
                          <th scope="col">Validade</th>
                          <th scope="col">Revogado em</th>
                          <th scope="col">Serial</th>
                        </tr>
                      </thead>
                      <tbody>
                        {v.openvpn.certificates.map((c) => (
                          <tr key={`${c.common_name}-${c.serial ?? ''}`}>
                            <td>{c.common_name}</td>
                            <td><Badge>{c.status}</Badge></td>
                            <td>{fmtDate(c.expires)}</td>
                            <td><ExpiryBadge expires={c.expires} status={c.status} /></td>
                            <td>{c.revoked_at ? fmtDate(c.revoked_at) : '—'}</td>
                            <td className="mono small">{c.serial ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </>
          )
        }
      </AsyncView>
      {can('vpn.write') && <DryRun />}
    </div>
  );
}
