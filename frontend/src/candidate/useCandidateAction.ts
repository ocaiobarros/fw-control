import { useState } from 'react';
import { useToast } from '../design-system';
import { isApiError } from '../lib/api';

export interface DependencyBlock {
  title: string;
  dependents: string[];
}

/** Wraps a candidate mutation with toasts and 409 DEPENDENCY handling (§428-429). */
export function useCandidateAction() {
  const toast = useToast();
  const [deps, setDeps] = useState<DependencyBlock | null>(null);
  const run = async (label: string, fn: () => Promise<unknown>): Promise<boolean> => {
    try {
      await fn();
      toast.push('ok', `${label}: alteração gravada no CANDIDATO`, 'Nada foi aplicado ao host.');
      return true;
    } catch (e) {
      if (isApiError(e) && e.code === 'DEPENDENCY') {
        setDeps({ title: label, dependents: (e.problem.dependents as string[] | undefined) ?? [] });
      } else if (isApiError(e) && e.code === 'CONFLICT') {
        /* ConflictDialog handles it */
      } else if (isApiError(e) && e.code === 'VALIDATION') {
        const errs = (e.problem.errors as { loc: (string | number)[]; msg: string }[] | undefined) ?? [];
        toast.push('crit', `${label}: dados inválidos`, errs.map((x) => `${x.loc.join('.')}: ${x.msg}`).join('\n') || e.detail);
      } else toast.push('crit', `${label}: falhou`, isApiError(e) ? `${e.code} — ${e.detail || e.title}` : String(e));
      return false;
    }
  };
  return { run, deps, clearDeps: () => setDeps(null) };
}
