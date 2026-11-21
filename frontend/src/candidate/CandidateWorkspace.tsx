import { useCallback, useMemo, useState, type ReactNode } from 'react';
import type { ConfigDetail, ConfigDocument, Finding, ValidationResult } from '../api/types';
import { useApi } from '../hooks/useApi';
import { ErrorBox, Loading, Notice, SourceBadge } from '../components/ui';
import { useCandidate } from './CandidateContext';
import { ConfigActions } from './ConfigActions';
import { ConfigSelector } from './ConfigSelector';
import { refOptions, type RefOptions } from './refs';

export interface WorkspaceCtx {
  configId: string;
  doc: ConfigDocument | undefined;
  refs: RefOptions;
  findings: Finding[] | undefined;
  /** Call after any mutation so reference lists refresh. */
  changed: () => void;
  refreshKey: number;
}

/** CANDIDATO tab shell: config selector + editors (children) + actions panel. */
export function CandidateWorkspace({
  children,
  network,
  hideActions,
}: {
  children: (ctx: WorkspaceCtx) => ReactNode;
  /** Use /configs/{id}/network/validate for the Validar button. */
  network?: boolean;
  hideActions?: boolean;
}) {
  const { configId } = useCandidate();
  const detail = useApi<ConfigDetail>(configId ? `/configs/${encodeURIComponent(configId)}` : null);
  const [validation, setValidation] = useState<{ id: string; r: ValidationResult } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const { reload } = detail;

  const changed = useCallback(() => {
    reload();
    setRefreshKey((k) => k + 1);
  }, [reload]);

  const doc = detail.data?.document;
  const refs = useMemo(() => refOptions(doc), [doc]);
  const nameOf = useCallback(
    (id: string): string | undefined => {
      if (!doc) return undefined;
      const colls = [doc.zones, doc.address_objects, doc.address_groups, doc.services, doc.service_groups, doc.policies, doc.nat];
      for (const c of colls) {
        const hit = (c as { id: string; name: string }[] | undefined)?.find((x) => x.id === id);
        if (hit) return hit.name;
      }
      return undefined;
    },
    [doc],
  );

  const currentValidation = validation && validation.id === configId ? validation.r : null;

  return (
    <div className="workspace">
      <div className="row">
        <SourceBadge source="CANDIDATE" />
        <span className="muted">Edições ficam na versão candidata (control.db). Nada é aplicado ao firewall de produção.</span>
      </div>
      <ConfigSelector />
      {!configId ? (
        <Notice tone="info">Selecione ou crie uma versão de configuração candidata para editar.</Notice>
      ) : detail.error && !detail.data ? (
        <ErrorBox error={detail.error} onRetry={reload} />
      ) : !detail.data ? (
        <Loading />
      ) : (
        <>
          {children({
            configId,
            doc,
            refs,
            findings: currentValidation?.findings,
            changed,
            refreshKey,
          })}
          {!hideActions && (
            <ConfigActions
              configId={configId}
              validation={currentValidation}
              onValidation={(r) => setValidation(r ? { id: configId, r } : null)}
              validatePath={network ? `/configs/${encodeURIComponent(configId)}/network/validate` : undefined}
              nameOf={nameOf}
            />
          )}
        </>
      )}
    </div>
  );
}
