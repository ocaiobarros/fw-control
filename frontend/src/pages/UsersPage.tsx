import { useState, type FormEvent } from 'react';
import { api, errorMessage, itemsOf } from '../api/client';
import type { CreateUserRequest, PatchUserRequest, RolesResponse, User } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { useApi } from '../hooks/useApi';
import { fmtDate } from '../format';
import { AsyncView, Badge, Card, Modal, Notice, PageHeader } from '../components/ui';

const MFA_ROLES = new Set(['SUPER_ADMIN', 'NETWORK_ADMIN', 'SECURITY_ADMIN']);

function RolePicker({ order, value, onChange, roles }: { order: string[]; value: string[]; onChange: (v: string[]) => void; roles: Record<string, string[]> }) {
  return (
    <fieldset className="field field-wide">
      <legend>Papéis</legend>
      <div className="multiselect-options">
        {order.map((r) => (
          <label key={r} className="chip-check" title={(roles[r] ?? []).join(', ')}>
            <input
              type="checkbox"
              checked={value.includes(r)}
              onChange={(e) => onChange(e.target.checked ? [...value, r] : value.filter((x) => x !== r))}
            />
            {r}
            {MFA_ROLES.has(r) && <small className="muted"> (exige MFA)</small>}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function toIso(local: string): string | undefined {
  if (!local) return undefined;
  const d = new Date(local);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

function CreateUser({ rolesResp, onDone, onCancel }: { rolesResp: RolesResponse; onDone: () => void; onCancel: () => void }) {
  const [f, setF] = useState({ username: '', display_name: '', password: '', roles: [] as string[], expires_at: '' });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (f.password.length < 12) {
      setErr('A senha inicial deve ter no mínimo 12 caracteres.');
      return;
    }
    if (f.roles.length === 0) {
      setErr('Selecione ao menos um papel.');
      return;
    }
    setBusy(true);
    setErr(null);
    const body: CreateUserRequest = { username: f.username.trim(), display_name: f.display_name.trim(), password: f.password, roles: f.roles };
    const exp = toIso(f.expires_at);
    if (exp) body.expires_at = exp;
    try {
      await api.post('/users', body);
      onDone();
    } catch (e2) {
      setErr(errorMessage(e2));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title="Novo usuário" onClose={onCancel}>
      <form className="form form-grid" onSubmit={submit}>
        <label className="field">
          <span>Usuário</span>
          <input required autoComplete="off" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} />
        </label>
        <label className="field">
          <span>Nome de exibição</span>
          <input required value={f.display_name} onChange={(e) => setF({ ...f, display_name: e.target.value })} />
        </label>
        <label className="field">
          <span>Senha inicial (mín. 12)</span>
          <input type="password" autoComplete="new-password" required minLength={12} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          <small className="help">O usuário deverá trocá-la no primeiro acesso.</small>
        </label>
        <label className="field">
          <span>Expira em (opcional)</span>
          <input type="datetime-local" value={f.expires_at} onChange={(e) => setF({ ...f, expires_at: e.target.value })} />
        </label>
        <RolePicker order={rolesResp.order} roles={rolesResp.roles} value={f.roles} onChange={(roles) => setF({ ...f, roles })} />
        {err && (
          <div className="state state-error field-wide" role="alert">
            {err}
          </div>
        )}
        <div className="form-actions field-wide">
          <button type="button" className="btn" onClick={onCancel}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Criando…' : 'Criar usuário'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function EditUser({ user, rolesResp, onDone, onCancel }: { user: User; rolesResp: RolesResponse; onDone: () => void; onCancel: () => void }) {
  const [display, setDisplay] = useState(user.display_name);
  const [roles, setRoles] = useState<string[]>(user.roles);
  const [expires, setExpires] = useState(() => {
    if (!user.expires_at) return '';
    const d = new Date(user.expires_at);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const body: PatchUserRequest = { display_name: display.trim(), roles, expires_at: toIso(expires) ?? null };
    try {
      await api.patch(`/users/${encodeURIComponent(user.id)}`, body);
      onDone();
    } catch (e2) {
      setErr(errorMessage(e2));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={`Editar ${user.username}`} onClose={onCancel}>
      <form className="form form-grid" onSubmit={submit}>
        <label className="field">
          <span>Nome de exibição</span>
          <input required value={display} onChange={(e) => setDisplay(e.target.value)} />
        </label>
        <label className="field">
          <span>Expira em (horário local; vazio = sem expiração)</span>
          <input type="datetime-local" value={expires} onChange={(e) => setExpires(e.target.value)} />
        </label>
        <RolePicker order={rolesResp.order} roles={rolesResp.roles} value={roles} onChange={setRoles} />
        {err && (
          <div className="state state-error field-wide" role="alert">
            {err}
          </div>
        )}
        <div className="form-actions field-wide">
          <button type="button" className="btn" onClick={onCancel}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || roles.length === 0}>
            {busy ? 'Salvando…' : 'Salvar'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ResetPassword({ user, onDone, onCancel }: { user: User; onDone: (msg: string) => void; onCancel: () => void }) {
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (pw.length < 12) {
      setErr('Mínimo de 12 caracteres.');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await api.post(`/users/${encodeURIComponent(user.id)}/reset-password`, { new_password: pw });
      setPw('');
      onDone(`Senha de ${user.username} redefinida. O usuário deverá trocá-la no próximo acesso.`);
    } catch (e2) {
      setErr(errorMessage(e2));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal title={`Redefinir senha de ${user.username}`} onClose={onCancel}>
      <form className="form" onSubmit={submit}>
        <label className="field">
          <span>Nova senha temporária (mín. 12)</span>
          <input type="password" autoComplete="new-password" required minLength={12} value={pw} onChange={(e) => setPw(e.target.value)} />
        </label>
        {err && (
          <div className="state state-error" role="alert">
            {err}
          </div>
        )}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onCancel}>
            Cancelar
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Redefinindo…' : 'Redefinir'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

type Dialog = { kind: 'create' } | { kind: 'edit'; user: User } | { kind: 'reset'; user: User } | null;

export function UsersPage() {
  const { can, me } = useAuth();
  const users = useApi<unknown>('/users');
  const roles = useApi<RolesResponse>('/roles');
  const writable = can('users.write');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ id: string; action: 'delete' | 'revoke' | 'toggle' } | null>(null);

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setErr(null);
    setMsg(null);
    try {
      await fn();
      setMsg(ok);
      users.reload();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setConfirm(null);
    }
  };

  const done = () => {
    setDialog(null);
    users.reload();
  };

  return (
    <div className="page">
      <PageHeader title="Usuários">
        {writable && roles.data && (
          <button type="button" className="btn btn-primary" onClick={() => setDialog({ kind: 'create' })}>
            + Novo usuário
          </button>
        )}
      </PageHeader>
      <p className="muted small">Ações sensíveis podem pedir confirmação da sua senha (reautenticação).</p>
      {msg && <Notice tone="ok">{msg}</Notice>}
      {err && (
        <div className="state state-error" role="alert">
          {err}
        </div>
      )}
      <Card title="Contas">
        <AsyncView state={users} isEmpty={(d) => itemsOf<User>(d).length === 0} emptyText="Nenhum usuário.">
          {(d) => (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th scope="col">Usuário</th>
                    <th scope="col">Nome</th>
                    <th scope="col">Papéis</th>
                    <th scope="col">Estado</th>
                    <th scope="col">MFA</th>
                    <th scope="col">Expira</th>
                    <th scope="col">Último login</th>
                    {writable && <th scope="col" className="actions-col">Ações</th>}
                  </tr>
                </thead>
                <tbody>
                  {itemsOf<User>(d).map((u) => {
                    const self = u.id === me?.user_id;
                    const pending = confirm?.id === u.id ? confirm.action : null;
                    return (
                      <tr key={u.id} className={u.disabled ? 'row-disabled' : ''}>
                        <td className="mono">{u.username}{self && <Badge tone="info">você</Badge>}</td>
                        <td>{u.display_name}</td>
                        <td>{u.roles.map((r) => <Badge key={r}>{r}</Badge>)}</td>
                        <td>
                          {u.disabled ? <Badge tone="crit">desabilitado</Badge> : <Badge tone="ok">ativo</Badge>}
                          {u.must_change_password && <Badge tone="warn">troca de senha pendente</Badge>}
                        </td>
                        <td>{u.mfa_enrolled === undefined ? '—' : u.mfa_enrolled ? <Badge tone="ok">cadastrado</Badge> : <Badge tone={u.roles.some((r) => MFA_ROLES.has(r)) ? 'warn' : 'neutral'}>não</Badge>}</td>
                        <td>{u.expires_at ? fmtDate(u.expires_at) : '—'}</td>
                        <td>{u.last_login_at ? fmtDate(u.last_login_at) : '—'}</td>
                        {writable && (
                          <td className="actions-col">
                            {pending ? (
                              <div className="btn-row">
                                <span className="small">
                                  {pending === 'delete' ? 'Excluir definitivamente?' : pending === 'revoke' ? 'Encerrar todas as sessões?' : u.disabled ? 'Reabilitar?' : 'Desabilitar?'}
                                </span>
                                <button
                                  type="button"
                                  className="btn btn-small btn-danger"
                                  onClick={() => {
                                    const path = `/users/${encodeURIComponent(u.id)}`;
                                    if (pending === 'delete') void act(() => api.del(path), `Usuário ${u.username} excluído.`);
                                    else if (pending === 'revoke') void act(() => api.post(`${path}/revoke-sessions`), `Sessões de ${u.username} encerradas.`);
                                    else void act(() => api.patch(path, { disabled: !u.disabled }), `Usuário ${u.username} ${u.disabled ? 'reabilitado' : 'desabilitado'}.`);
                                  }}
                                >
                                  Confirmar
                                </button>
                                <button type="button" className="btn btn-small" onClick={() => setConfirm(null)}>
                                  Cancelar
                                </button>
                              </div>
                            ) : (
                              <div className="btn-row">
                                <button type="button" className="btn btn-small" disabled={!roles.data} onClick={() => setDialog({ kind: 'edit', user: u })}>
                                  Editar
                                </button>
                                <button type="button" className="btn btn-small" onClick={() => setDialog({ kind: 'reset', user: u })}>
                                  Redefinir senha
                                </button>
                                <button type="button" className="btn btn-small" onClick={() => setConfirm({ id: u.id, action: 'revoke' })}>
                                  Encerrar sessões
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-small"
                                  disabled={self}
                                  title={self ? 'Não é possível desabilitar a própria conta' : undefined}
                                  onClick={() => setConfirm({ id: u.id, action: 'toggle' })}
                                >
                                  {u.disabled ? 'Reabilitar' : 'Desabilitar'}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-small btn-danger"
                                  disabled={self}
                                  title={self ? 'Não é possível excluir a própria conta' : undefined}
                                  onClick={() => setConfirm({ id: u.id, action: 'delete' })}
                                >
                                  Excluir
                                </button>
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </AsyncView>
      </Card>
      <Card title="Papéis e permissões">
        <AsyncView state={roles}>
          {(r) => (
            <div className="table-wrap">
              <table className="table table-compact">
                <thead>
                  <tr>
                    <th scope="col">Papel</th>
                    <th scope="col">Permissões</th>
                  </tr>
                </thead>
                <tbody>
                  {r.order.map((name) => (
                    <tr key={name}>
                      <td>
                        <strong>{name}</strong>
                        {MFA_ROLES.has(name) && <div className="small muted">MFA obrigatório</div>}
                      </td>
                      <td className="small">{[...(r.roles[name] ?? [])].sort().join(', ')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </AsyncView>
      </Card>
      {dialog?.kind === 'create' && roles.data && <CreateUser rolesResp={roles.data} onDone={done} onCancel={() => setDialog(null)} />}
      {dialog?.kind === 'edit' && roles.data && <EditUser user={dialog.user} rolesResp={roles.data} onDone={done} onCancel={() => setDialog(null)} />}
      {dialog?.kind === 'reset' && (
        <ResetPassword
          user={dialog.user}
          onCancel={() => setDialog(null)}
          onDone={(m) => {
            setDialog(null);
            setMsg(m);
          }}
        />
      )}
    </div>
  );
}
