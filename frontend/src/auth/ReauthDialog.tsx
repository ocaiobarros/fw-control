import { useEffect, useRef, useState } from 'react';
import { Button, Input, Modal } from '../design-system';
import { api, registerApiHooks } from '../lib/api';

/** Handles 403 REAUTH_REQUIRED globally: asks password (+TOTP), POST /auth/reauth, original request retried once. */
export function ReauthDialog() {
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [totp, setTotp] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  useEffect(() => {
    registerApiHooks({
      reauth: () =>
        new Promise<boolean>((resolve) => {
          resolver.current = resolve;
          setPw('');
          setTotp('');
          setErr(null);
          setOpen(true);
        }),
    });
  }, []);
  const finish = (ok: boolean) => {
    setOpen(false);
    resolver.current?.(ok);
    resolver.current = null;
  };
  const submit = async () => {
    try {
      await api('/auth/reauth', { method: 'POST', body: { password: pw, totp_code: totp || undefined }, retried: true });
      finish(true);
    } catch {
      setErr('Reautenticação falhou.');
    }
  };
  return (
    <Modal
      open={open}
      onClose={() => finish(false)}
      title="Confirme sua identidade"
      footer={
        <>
          <Button onClick={() => finish(false)}>Cancelar</Button>
          <Button variant="primary" onClick={submit} disabled={!pw} disabledReason="Informe a senha">Confirmar</Button>
        </>
      }
    >
      <div className="col">
        <p className="small muted">Ação sensível: reautenticação exigida (válida por 15 minutos).</p>
        <Input label="Senha" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        <Input label="Código TOTP (se cadastrado)" inputMode="numeric" value={totp} onChange={(e) => setTotp(e.target.value.trim())} />
        {err && <div className="callout crit" role="alert">{err}</div>}
      </div>
    </Modal>
  );
}
