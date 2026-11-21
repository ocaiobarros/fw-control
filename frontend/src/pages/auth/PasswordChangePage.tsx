import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api, errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { Loading } from '../../components/ui';

export function PasswordChangePage() {
  const { me, refresh } = useAuth();
  const navigate = useNavigate();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (me === undefined) return <Loading />;
  if (me === null) return <Navigate to="/login" replace />;

  const forced = me.must_change_password;
  const localError =
    next && next.length < 12
      ? 'A nova senha deve ter no mínimo 12 caracteres.'
      : confirm && next !== confirm
        ? 'A confirmação não confere.'
        : next && next === current
          ? 'A nova senha deve ser diferente da atual.'
          : null;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (localError) return;
    setBusy(true);
    setError(null);
    try {
      await api.post('/auth/password', { current_password: current, new_password: next }, { noRedirect: true });
      setCurrent('');
      setNext('');
      setConfirm('');
      const m = await refresh();
      if (!m) navigate('/login', { replace: true });
      else if (m.mfa_enroll_required) navigate('/auth/mfa', { replace: true });
      else navigate('/', { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-screen">
      <form className="auth-card form" onSubmit={submit}>
        <h1>{forced ? 'Troca de senha obrigatória' : 'Alterar senha'}</h1>
        {forced && <p className="muted">Antes de continuar, defina uma nova senha. Até lá, apenas as rotas de autenticação respondem.</p>}
        <label className="field">
          <span>Senha atual</span>
          <input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </label>
        <label className="field">
          <span>Nova senha (mínimo 12 caracteres)</span>
          <input
            type="password"
            autoComplete="new-password"
            required
            minLength={12}
            value={next}
            onChange={(e) => setNext(e.target.value)}
            aria-describedby="pw-hint"
          />
          <small id="pw-hint" className="help">
            Use uma frase longa. Senhas comuns são recusadas pelo servidor.
          </small>
        </label>
        <label className="field">
          <span>Confirmar nova senha</span>
          <input type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </label>
        {(localError || error) && (
          <div className="state state-error" role="alert">
            {localError ?? error}
          </div>
        )}
        <div className="form-actions">
          {!forced && (
            <button type="button" className="btn" onClick={() => navigate(-1)}>
              Cancelar
            </button>
          )}
          <button type="submit" className="btn btn-primary" disabled={busy || Boolean(localError)}>
            {busy ? 'Salvando…' : 'Alterar senha'}
          </button>
        </div>
      </form>
    </div>
  );
}
