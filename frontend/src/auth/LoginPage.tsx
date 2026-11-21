import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, Input } from '../design-system';
import { isApiError } from '../lib/api';
import { useAuth } from './AuthContext';
import { t } from '../i18n';

export default function LoginPage() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [mfa, setMfa] = useState<'none' | 'totp' | 'recovery'>('none');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const u = await login({
        username,
        password,
        totp_code: mfa === 'totp' ? code : undefined,
        recovery_code: mfa === 'recovery' ? code : undefined,
      });
      nav(u.must_change_password ? '/auth/password' : u.mfa_enroll_required ? '/auth/mfa' : '/', { replace: true });
    } catch (err) {
      if (isApiError(err) && err.code === 'MFA_REQUIRED') {
        setMfa('totp');
        setError('Informe o código do autenticador (TOTP).');
      } else if (isApiError(err)) {
        const map: Record<string, string> = {
          INVALID_CREDENTIALS: 'Usuário ou senha inválidos.',
          INVALID_MFA: 'Código MFA inválido ou já utilizado.',
          LOCKED: 'Conta temporariamente bloqueada por tentativas excessivas.',
          DISABLED: 'Conta desabilitada ou expirada.',
          RATE_LIMITED: 'Muitas tentativas. Aguarde um minuto.',
        };
        setError(map[err.code] ?? err.title);
      } else setError('Não foi possível contatar o control plane (API). O firewall não é afetado.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="page" style={{ maxWidth: 440, paddingTop: '12vh' }}>
      <Card title={t.product}>
        <form className="col" onSubmit={submit} aria-describedby={error ? 'login-err' : undefined}>
          <Input label="Usuário" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value)} required autoFocus />
          <Input label="Senha" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          {mfa !== 'none' && (
            <>
              <Input
                label={mfa === 'totp' ? 'Código do autenticador (6 dígitos)' : 'Código de recuperação (uso único)'}
                inputMode={mfa === 'totp' ? 'numeric' : 'text'}
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value.trim())}
                required
              />
              <button type="button" className="btn ghost sm" onClick={() => { setMfa(mfa === 'totp' ? 'recovery' : 'totp'); setCode(''); }}>
                {mfa === 'totp' ? 'Usar código de recuperação' : 'Usar autenticador'}
              </button>
            </>
          )}
          {error && (
            <div id="login-err" className="callout crit" role="alert">
              {error}
            </div>
          )}
          <Button type="submit" variant="primary" loading={busy}>
            Entrar
          </Button>
          <p className="small subtle">Sem senha padrão: o primeiro acesso usa a senha one-time do bootstrap e exige troca + MFA.</p>
        </form>
      </Card>
    </main>
  );
}
