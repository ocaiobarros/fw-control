import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { api, errorMessage } from '../../api/client';
import type { MfaConfirmResponse, MfaEnrollResponse } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { Loading, Notice } from '../../components/ui';

export function MfaEnrollPage() {
  const { me, refresh } = useAuth();
  const navigate = useNavigate();
  const [enroll, setEnroll] = useState<MfaEnrollResponse | null>(null);
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState<string[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (me === undefined) return <Loading />;
  if (me === null) return <Navigate to="/login" replace />;
  if (me.must_change_password) return <Navigate to="/auth/password" replace />;

  const start = async () => {
    setBusy(true);
    setError(null);
    try {
      setEnroll(await api.post<MfaEnrollResponse>('/auth/mfa/enroll', undefined, { noRedirect: true }));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const confirm = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<MfaConfirmResponse>('/auth/mfa/confirm', { code: code.replace(/\s+/g, '') }, { noRedirect: true });
      setEnroll(null); // secret no longer kept in memory
      setCode('');
      setRecovery(r.recovery_codes);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const finish = async () => {
    setRecovery(null);
    await refresh();
    navigate('/', { replace: true });
  };

  return (
    <div className="auth-screen">
      <div className="auth-card form auth-card-wide">
        <h1>Cadastro de MFA (TOTP)</h1>
        {me.mfa_enroll_required && !recovery && (
          <p className="muted">Seu papel exige um segundo fator. Até concluir o cadastro, apenas as rotas de autenticação respondem.</p>
        )}

        {!enroll && !recovery && (
          <>
            <p>
              O servidor gerará um segredo TOTP (RFC 6238). Ele será exibido <strong>uma única vez</strong>; cadastre-o no
              seu aplicativo autenticador.
            </p>
            <div className="form-actions">
              <button type="button" className="btn btn-primary" onClick={start} disabled={busy}>
                {busy ? 'Gerando…' : 'Iniciar cadastro'}
              </button>
            </div>
          </>
        )}

        {enroll && (
          <form onSubmit={confirm} className="form">
            <Notice tone="warn">Exibido uma única vez. Não fotografe nem compartilhe este segredo.</Notice>
            <label className="field">
              <span>Segredo (digitação manual)</span>
              <input readOnly className="mono" value={enroll.secret} onFocus={(e) => e.target.select()} />
            </label>
            <label className="field">
              <span>URI otpauth (cole no autenticador se ele aceitar)</span>
              <textarea readOnly rows={3} className="mono" value={enroll.otpauth_uri} onFocus={(e) => e.target.select()} />
            </label>
            <label className="field">
              <span>Código de 6 dígitos gerado pelo autenticador</span>
              <input
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9 ]{6,7}"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <div className="form-actions">
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? 'Confirmando…' : 'Confirmar código'}
              </button>
            </div>
          </form>
        )}

        {recovery && (
          <div className="form">
            <Notice tone="crit">
              <strong>Códigos de recuperação — exibidos uma única vez.</strong> Guarde-os offline em local seguro. Cada código
              funciona uma vez e substitui o autenticador se ele for perdido. Depois de sair desta tela, eles não podem ser
              exibidos novamente.
            </Notice>
            <ol className="recovery-codes mono">
              {recovery.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ol>
            <label className="field field-check">
              <input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} />
              <span>Guardei os códigos de recuperação em local seguro.</span>
            </label>
            <div className="form-actions">
              <button type="button" className="btn btn-primary" disabled={!saved} onClick={finish}>
                Concluir
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="state state-error" role="alert">
            {error}
          </div>
        )}
      </div>
    </div>
  );
}
