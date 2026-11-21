import { useEffect, useMemo, useState } from 'react';
import { load } from './storage';

/** True when the OS asks for reduced motion OR the user disabled animations in Sistema → Preferências. */
export function useReducedMotionPref(): boolean {
  const query = useMemo(() => (typeof window !== 'undefined' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null), []);
  const [os, setOs] = useState<boolean>(query?.matches ?? false);
  useEffect(() => {
    if (!query) return undefined;
    const h = (e: MediaQueryListEvent) => setOs(e.matches);
    query.addEventListener('change', h);
    return () => query.removeEventListener('change', h);
  }, [query]);
  return os || load<boolean>('animations.off', false);
}
