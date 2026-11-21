import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, Input } from '../design-system';
import { api, isApiError } from '../lib/api';
import { useAuth } from './AuthContext';

export default function MfaEnrollPage() {
  const { refresh, user } = useAuth();
  const nav = useNavigate();
  const [enroll, setEnroll] = useState<{ secret: string; otpauth_uri: string } | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    setErr(null);
    try {
      setEnroll(await api('/auth/mfa/enroll', { method: 'POST' }));
    } catch (e) {
      setErr(isApiError(e) ? e.title : 'Falha ao iniciar o cadastro.');
    } finally {
      setBusy(false);
    }
  };
  const confirm = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ recovery_codes: string[] }>('/auth/mfa/confirm', { method: 'POST', body: { code } });
      setCodes(r.recovery_codes);
      setEnroll(null); // the secret is not kept in memory after enrollment
    } catch (e) {
      setErr(isApiError(e) ? 'Código inválido. Confira a hora do dispositivo.' : 'Falha ao confirmar.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <main className="page" style={{ maxWidth: 560, paddingTop: '8vh' }}>
      <Card title="Autenticação de dois fatores (TOTP, RFC 6238)">
        {codes ? (
          <div className="col">
            <div className="callout warn" role="alert">
              Guarde estes códigos de recuperação AGORA, fora deste computador. Cada um funciona uma única vez e eles não serão exibidos novamente.
            </div>
            <pre className="code">{codes.join('\n')}</pre>
            <Button variant="primary" onClick={async () => { await refresh(); nav('/', { replace: true }); }}>
              Guardei os códigos — continuar
            </Button>
          </div>
        ) : enroll ? (
          <div className="col">
            <p className="small">Cadastre no aplicativo autenticador (Aegis, Google Authenticator, 1Password…) usando a chave abaixo. Ela é exibida somente agora.</p>
            <label className="small muted" htmlFor="otp-secret">Chave secreta</label>
            <code id="otp-secret" className="mono" style={{ wordBreak: 'break-all' }}>{enroll.secret}</code>
            <details>
              <summary className="small">URI otpauth (para importação)</summary>
              <code className="small" style={{ wordBreak: 'break-all' }}>{enroll.otpauth_uri}</code>
            </details>
            <Input label="Código de 6 dígitos" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.trim())} />
            {err && <div className="callout crit" role="alert">{err}</div>}
            <Button variant="primary" loading={busy} disabled={code.length !== 6} disabledReason="Digite os 6 dígitos" onClick={confirm}>Confirmar</Button>
          </div>
        ) : (
          <div className="col">
            <p>{user?.mfa_enroll_required ? 'Seu papel exige MFA. Cadastre um autenticador para continuar.' : 'Cadastre um autenticador.'}</p>
            {err && <div className="callout crit" role="alert">{err}</div>}
            <Button variant="primary" loading={busy} onClick={start}>Iniciar cadastro</Button>
          </div>
        )}
      </Card>
    </main>
  );
}
