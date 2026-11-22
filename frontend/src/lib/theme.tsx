import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

const darkQuery = (): MediaQueryList => window.matchMedia('(prefers-color-scheme: dark)');
import { load, save } from './storage';

export type ThemeMode = 'LIGHT' | 'DARK' | 'SYSTEM';
interface ThemeCtx {
  mode: ThemeMode;
  resolved: 'light' | 'dark';
  setMode: (m: ThemeMode) => void;
}
const Ctx = createContext<ThemeCtx | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(() => load<ThemeMode>('theme', 'DARK'));
  const mq = useMemo(darkQuery, []);
  const [sysDark, setSysDark] = useState(mq.matches);
  useEffect(() => {
    const h = (e: MediaQueryListEvent) => setSysDark(e.matches);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, [mq]);
  const resolved: 'light' | 'dark' = mode === 'SYSTEM' ? (sysDark ? 'dark' : 'light') : mode === 'DARK' ? 'dark' : 'light';
  useEffect(() => {
    document.documentElement.dataset.theme = resolved;
  }, [resolved]);
  const value = useMemo(
    () => ({
      mode,
      resolved,
      setMode: (m: ThemeMode) => {
        setModeState(m);
        save('theme', m);
      },
    }),
    [mode, resolved],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useTheme(): ThemeCtx {
  const c = useContext(Ctx);
  if (!c) throw new Error('ThemeProvider ausente');
  return c;
}

/** Densidade (Compact = padrão enterprise). Persistida; aplicada em <html data-density>. */
export type Density = 'compact' | 'comfortable';
export function getDensity(): Density {
  return load<Density>('density', 'compact');
}
export function applyDensity(d: Density) {
  document.documentElement.dataset.density = d;
  save('density', d);
}
