import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, Input } from '../design-system';
import { api, isApiError } from '../lib/api';
import { passwordSchema } from '../schemas/users';
import { useAuth } from './AuthContext';

export default function PasswordChangePage() {
  const { refresh } = useAuth();
  const nav = useNavigate();
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const local = next ? passwordSchema.safeParse(next) : null;
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (next !== again) return setErr('As senhas não conferem.');
    if (local && !local.success) return setErr(local.error.issues[0]?.message ?? 'Senha inválida');
    setBusy(true);
    setErr(null);
    try {
      await api('/auth/password', { method: 'POST', body: { current_password: cur, new_password: next } });
      await refresh();
      nav('/auth/mfa', { replace: true });
    } catch (e2) {
      setErr(isApiError(e2) ? e2.detail || e2.title : 'Falha ao trocar a senha.');
    } finally {
      setBusy(false);
    }
    return undefined;
  };
  return (
    <main className="page" style={{ maxWidth: 480, paddingTop: '10vh' }}>
      <Card title="Troca obrigatória de senha">
        <form className="col" onSubmit={submit}>
          <p className="small muted">Mínimo 12 caracteres; evite senhas comuns ou que contenham seu usuário (NIST SP 800-63B). Outras sessões serão encerradas.</p>
          <Input label="Senha atual" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} required />
          <Input
            label="Nova senha"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            error={local && !local.success ? local.error.issues[0]?.message : undefined}
            required
          />
          <Input label="Repita a nova senha" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} required />
          {err && <div className="callout crit" role="alert">{err}</div>}
          <Button type="submit" variant="primary" loading={busy}>Salvar nova senha</Button>
        </form>
      </Card>
    </main>
  );
}
