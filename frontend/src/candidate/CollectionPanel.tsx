import { useEffect, useState, type ReactNode } from 'react';
import type { CollectionName } from '../api/types';
import { useAuth } from '../auth/AuthContext';
import { Button, DataTable, Drawer, EmptyState, type Column } from '../design-system';
import { WRITE_PERM } from '../nav';
import { useCandidate } from './CandidateContext';
import { NeedCandidate } from './ConfigSelector';
import { DependencyDialog } from './DependencyDialog';
import { SortableList } from './SortableList';
import { useCandidateAction } from './useCandidateAction';

interface WithId {
  id: string;
  name?: string;
}

/**
 * Generic CANDIDATE collection editor. Every action writes only the candidate (optimistic lock),
 * deletions are guarded by the backend dependency graph (409 DEPENDENCY).
 */
export function CollectionPanel<T extends WithId>({
  collection, noun, columns, form, sortable = false, openNew = false, emptyHint, renderSortable,
}: {
  collection: CollectionName;
  noun: string;
  columns: Column<T>[];
  form: (initial: T | null, done: (payload: Record<string, unknown> | null) => void) => ReactNode;
  sortable?: boolean;
  openNew?: boolean;
  emptyHint?: ReactNode;
  renderSortable?: (item: T, index: number, handle: ReactNode) => ReactNode;
}) {
  const { doc, add, update, remove, reorder, configId } = useCandidate();
  const { can } = useAuth();
  const { run, deps, clearDeps } = useCandidateAction();
  const [editing, setEditing] = useState<T | null | 'new'>(null);
  useEffect(() => {
    if (openNew && configId) setEditing('new');
  }, [openNew, configId]);
  if (!configId || !doc) return <NeedCandidate />;
  const items = (doc[collection] as unknown as T[]) ?? [];
  const writable = can(WRITE_PERM[collection]);
  const why = `Requer ${WRITE_PERM[collection]}`;
  const done = async (payload: Record<string, unknown> | null) => {
    if (!payload) return setEditing(null);
    const ok =
      editing === 'new'
        ? await run(`Adicionar ${noun}`, () => add(collection, payload))
        : editing
          ? await run(`Editar ${noun}`, () => update(collection, editing.id, payload))
          : false;
    if (ok) setEditing(null);
    return undefined;
  };
  const actions: Column<T> = {
    key: '_actions',
    header: '',
    render: (r) => (
      <div className="row" style={{ gap: 4 }} onClick={(e) => e.stopPropagation()}>
        <Button size="sm" onClick={() => setEditing(r)} disabled={!writable} disabledReason={why}>Editar</Button>
        <Button size="sm" variant="ghost" disabled={!writable} disabledReason={why} onClick={() => void run(`Remover ${noun}`, () => remove(collection, r.id))}>
          Remover
        </Button>
      </div>
    ),
  };
  return (
    <div className="col">
      <div className="row between">
        <span className="small muted">{items.length} {noun}(s) no candidato</span>
        <Button variant="primary" size="sm" onClick={() => setEditing('new')} disabled={!writable} disabledReason={why}>
          + Adicionar {noun}
        </Button>
      </div>
      {items.length === 0 ? (
        <EmptyState title={`Nenhum(a) ${noun} no candidato.`} action={writable ? <Button onClick={() => setEditing('new')}>+ Adicionar {noun}</Button> : undefined}>
          {emptyHint}
        </EmptyState>
      ) : sortable && renderSortable ? (
        <SortableList
          items={items.map((x) => ({ ...x, name: x.name ?? x.id }))}
          disabled={!writable}
          disabledReason={why}
          onCommit={(ids) => run(`Reordenar ${noun}`, () => reorder(collection, ids))}
          render={(it, i, handle) => renderSortable(it as unknown as T, i, handle)}
        />
      ) : (
        <DataTable rows={items} columns={[...columns, actions]} rowKey={(r) => r.id} onRowClick={writable ? (r) => setEditing(r) : undefined} caption={noun} />
      )}
      <Drawer open={editing !== null} onClose={() => setEditing(null)} title={editing === 'new' ? `Novo(a) ${noun}` : `Editar ${noun}`}>
        {editing !== null && form(editing === 'new' ? null : editing, (p) => void done(p))}
      </Drawer>
      <DependencyDialog deps={deps} onClose={clearDeps} />
    </div>
  );
}
