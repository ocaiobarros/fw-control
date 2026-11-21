import { useEffect, useState, type ReactNode } from 'react';
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Button, Modal } from '../design-system';
import { t } from '../i18n';

interface Item {
  id: string;
  name: string;
}

/**
 * Drag-and-drop ordering (pointer + keyboard). A drop NEVER touches the kernel: it proposes a
 * CANDIDATE order change shown as OLD vs NEW before it is saved (§343-345).
 */
export function SortableList<T extends Item>({ items, render, onCommit, disabled, disabledReason, mode = 'candidate' }: {
  items: T[]; render: (item: T, index: number, handle: ReactNode) => ReactNode; onCommit: (ids: string[]) => Promise<unknown>;
  disabled?: boolean; disabledReason?: string;
  /** 'candidate' asks for confirmation showing OLD vs NEW; 'layout' (UI-only ordering) commits directly. */
  mode?: 'candidate' | 'layout';
}) {
  const [order, setOrder] = useState(items);
  const [proposal, setProposal] = useState<T[] | null>(null);
  useEffect(() => setOrder(items), [items]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const onEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = order.findIndex((x) => x.id === e.active.id);
    const to = order.findIndex((x) => x.id === e.over!.id);
    const next = arrayMove(order, from, to);
    setOrder(next);
    if (mode === 'layout') void onCommit(next.map((x) => x.id));
    else setProposal(next);
  };
  return (
    <>
      <p className="small muted">{disabled ? disabledReason : mode === 'layout' ? 'Arraste para reordenar (teclado: espaço + setas).' : t.dndHint}</p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onEnd}>
        <SortableContext items={order.map((x) => x.id)} strategy={verticalListSortingStrategy}>
          <ol style={{ listStyle: 'none', padding: 0, margin: 0 }} className="col">
            {order.map((it, i) => (
              <Row key={it.id} id={it.id} disabled={disabled}>
                {(handle) => render(it, i, handle)}
              </Row>
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      <Modal
        open={!!proposal}
        onClose={() => {
          setOrder(items);
          setProposal(null);
        }}
        title="Alteração de ordem (CANDIDATO)"
        footer={
          <>
            <Button onClick={() => { setOrder(items); setProposal(null); }}>Desfazer</Button>
            <Button
              variant="primary"
              onClick={async () => {
                if (proposal) await onCommit(proposal.map((x) => x.id)).catch(() => setOrder(items));
                setProposal(null);
              }}
            >
              Gravar no candidato
            </Button>
          </>
        }
      >
        <div className="grid cols-2">
          <div>
            <h3>Antes</h3>
            <ol>{items.map((x) => <li key={x.id}>{x.name}</li>)}</ol>
          </div>
          <div>
            <h3>Depois</h3>
            <ol>
              {(proposal ?? []).map((x, i) => (
                <li key={x.id} style={{ fontWeight: items[i]?.id !== x.id ? 600 : undefined }}>
                  {x.name}
                </li>
              ))}
            </ol>
          </div>
        </div>
        <p className="small muted">Isto gera uma CANDIDATE ORDER CHANGE. Para ter efeito real seria preciso Revisar → Simular → Aplicar (bloqueado: ADOPTION_NOT_AUTHORIZED).</p>
      </Modal>
    </>
  );
}

function Row({ id, disabled, children }: { id: string; disabled?: boolean; children: (handle: ReactNode) => ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  const handle = (
    <button type="button" className="drag-handle" aria-label="Arrastar para reordenar" disabled={disabled} {...attributes} {...listeners}>
      ⠿
    </button>
  );
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={isDragging ? 'dragging' : undefined}>
      {children(handle)}
    </li>
  );
}
