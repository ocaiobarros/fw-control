import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { api, errorMessage, isApiError, rememberCsrf } from '../../api/client';
import type { LoginRequest, LoginResponse } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';

function safeNext(v: string | null): string {
  // only same-app relative paths
  if (!v || !v.startsWith('/') || v.startsWith('//')) return '/';
  if (v.startsWith('/login') || v.startsWith('/auth/')) return '/';
  return v;
}

export function LoginPage() {
  const { me, refresh } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get('next'));
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [mfaNeeded, setMfaNeeded] = useState(false);
  const [useRecovery, setUseRecovery] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (me) {
    if (me.must_change_password) return <Navigate to="/auth/password" replace />;
    if (me.mfa_enroll_required) return <Navigate to="/auth/mfa" replace />;
    return <Navigate to={next} replace />;
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const body: LoginRequest = { username, password };
    if (mfaNeeded && code.trim()) {
      if (useRecovery) body.recovery_code = code.trim();
      else body.totp_code = code.replace(/\s+/g, '');
    }
    try {
      const res = await api.post<LoginResponse>('/auth/login', body, { noRedirect: true });
      rememberCsrf(res?.csrf);
      setPassword('');
      setCode('');
      const m = await refresh();
      if (m?.must_change_password) navigate('/auth/password', { replace: true });
      else if (m?.mfa_enroll_required) navigate('/auth/mfa', { replace: true });
      else navigate(next, { replace: true });
    } catch (err) {
      if (isApiError(err) && err.code === 'MFA_REQUIRED') {
        setMfaNeeded(true);
        setError(mfaNeeded ? errorMessage(err) : null);
      } else {
        if (isApiError(err) && err.code === 'INVALID_MFA') setCode('');
        setError(errorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="auth-screen">
      <form className="auth-card form" onSubmit={submit} aria-describedby="login-mode">
        <div className="brand brand-lg">
          <span className="brand-mark" aria-hidden="true">◆</span> FIREWALL CONTROL
        </div>
        <p id="login-mode" className="muted small">
          Modo OBSERVE_ONLY · ADOPTION_NOT_AUTHORIZED
        </p>
        <label className="field">
          <span>Usuário</span>
          <input
            autoComplete="username"
            required
            value={username}
            disabled={mfaNeeded}
            onChange={(e) => setUsername(e.target.value)}
          />
        </label>
        <label className="field">
          <span>Senha</span>
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            disabled={mfaNeeded}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {mfaNeeded && (
          <fieldset className="field">
            <legend>Segundo fator</legend>
            <label className="field">
              <span>{useRecovery ? 'Código de recuperação' : 'Código do autenticador (TOTP, 6 dígitos)'}</span>
              <input
                autoFocus
                autoComplete="one-time-code"
                inputMode={useRecovery ? 'text' : 'numeric'}
                pattern={useRecovery ? undefined : '[0-9 ]{6,7}'}
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <button type="button" className="btn btn-link" onClick={() => { setUseRecovery((v) => !v); setCode(''); }}>
              {useRecovery ? 'Usar código do autenticador' : 'Usar código de recuperação'}
            </button>
          </fieldset>
        )}
        {error && (
          <div className="state state-error" role="alert">
            {error}
          </div>
        )}
        <div className="form-actions">
          {mfaNeeded && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setMfaNeeded(false);
                setCode('');
                setPassword('');
                setError(null);
              }}
            >
              Voltar
            </button>
          )}
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Entrando…' : 'Entrar'}
          </button>
        </div>
      </form>
    </div>
  );
}
