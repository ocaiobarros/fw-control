import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api, errorMessage, setReauthHandler } from '../api/client';
import { Modal } from '../components/ui';

/**
 * Registers the global REAUTH_REQUIRED handler: shows a password modal, POSTs /auth/reauth
 * (CSRF header added by the client) and resolves true so the client retries the original request once.
 */
export function ReauthProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  useEffect(() => {
    setReauthHandler(
      () =>
        new Promise<boolean>((resolve) => {
          // a pending prompt is cancelled if a second one arrives
          resolver.current?.(false);
          resolver.current = resolve;
          setPassword('');
          setError(null);
          setOpen(true);
        }),
    );
    return () => setReauthHandler(null);
  }, []);

  const finish = useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOpen(false);
    setPassword('');
  }, []);

  const cancel = useCallback(() => finish(false), [finish]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      // reauthRetried=true prevents a recursive prompt if the endpoint itself answered REAUTH_REQUIRED
      await api.post('/auth/reauth', { password }, { noRedirect: true, reauthRetried: true });
      finish(true);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {children}
      {open && (
        <Modal title="Confirme sua senha" onClose={cancel}>
          <form onSubmit={submit} className="form">
            <p>Esta ação é sensível e exige reautenticação. A requisição original será repetida uma única vez.</p>
            <label className="field">
              <span>Senha atual</span>
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            {error && (
              <div className="state state-error" role="alert">
                {error}
              </div>
            )}
            <div className="form-actions">
              <button type="button" className="btn" onClick={cancel}>
                Cancelar
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy || !password}>
                {busy ? 'Verificando…' : 'Confirmar'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </>
  );
}
