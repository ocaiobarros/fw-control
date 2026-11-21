import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';

type ToastTone = 'ok' | 'warn' | 'crit' | 'info';
interface ToastItem {
  id: number;
  tone: ToastTone;
  title: string;
  body?: string;
}
interface ToastApi {
  push: (tone: ToastTone, title: string, body?: string) => void;
}
const Ctx = createContext<ToastApi>({ push: () => undefined });
let seq = 0;

/** Toasts are transient; critical operations ALSO keep persistent status on screen (§435). */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const dismiss = useCallback((id: number) => setItems((l) => l.filter((x) => x.id !== id)), []);
  const push = useCallback(
    (tone: ToastTone, title: string, body?: string) => {
      seq += 1;
      const id = seq;
      setItems((l) => [...l.slice(-4), { id, tone, title, body }]);
      window.setTimeout(() => dismiss(id), tone === 'crit' ? 12_000 : 6_000);
    },
    [dismiss],
  );
  const api = useMemo(() => ({ push }), [push]);
  return (
    <Ctx.Provider value={api}>
      {children}
      <div className="toasts" aria-live="polite" aria-atomic="false">
        <AnimatePresence>
          {items.map((t) => (
            <motion.div key={t.id} className={`toast ${t.tone}`} role={t.tone === 'crit' ? 'alert' : 'status'} initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: 24 }}>
              <div className="row between">
                <strong>{t.title}</strong>
                <button type="button" className="btn ghost sm" aria-label="Dispensar" onClick={() => dismiss(t.id)}>
                  ×
                </button>
              </div>
              {t.body && <div className="small muted">{t.body}</div>}
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </Ctx.Provider>
  );
}

export const useToast = (): ToastApi => useContext(Ctx);
