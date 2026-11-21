import type { ReactNode } from 'react';
import { useAuth } from '../auth/AuthContext';
import { EmptyState } from '../design-system';

/** UX guard (hiding is not authorization; the backend always re-checks RBAC, §445). */
export function RequirePerm({ perm, children }: { perm: string; children: ReactNode }) {
  const { can } = useAuth();
  if (!can(perm)) return <EmptyState title="Sem permissão">Esta área requer a permissão <code>{perm}</code>.</EmptyState>;
  return <>{children}</>;
}
