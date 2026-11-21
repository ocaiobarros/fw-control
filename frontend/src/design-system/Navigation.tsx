import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';

export function Breadcrumb({ items }: { items: { label: string; to?: string }[] }) {
  return (
    <nav aria-label="Trilha">
      <ol className="breadcrumb">
        {items.map((it, i) => (
          <li key={`${it.label}-${i}`}>{it.to ? <Link to={it.to}>{it.label}</Link> : <span aria-current="page">{it.label}</span>}</li>
        ))}
      </ol>
    </nav>
  );
}

export function Stepper({ steps, current, onStep }: { steps: string[]; current: number; onStep?: (i: number) => void }) {
  return (
    <ol className="stepper" aria-label="Etapas">
      {steps.map((s, i) => (
        <li key={s} className={i < current ? 'done' : i === current ? 'current' : ''} aria-current={i === current ? 'step' : undefined}>
          <button type="button" className="btn ghost sm" style={{ padding: 0 }} disabled={!onStep || i > current} onClick={() => onStep?.(i)}>
            <span className="dot">{i < current ? '✓' : i + 1}</span>
          </button>
          {s}
        </li>
      ))}
    </ol>
  );
}

export interface TimelineEntry {
  id: string;
  when: string;
  title: ReactNode;
  detail?: ReactNode;
  tone?: 'ok' | 'warn' | 'crit' | 'info';
}
export function Timeline({ entries, empty = 'Sem eventos.' }: { entries: TimelineEntry[]; empty?: string }) {
  if (!entries.length) return <div className="empty">{empty}</div>;
  return (
    <ol className="timeline">
      {entries.map((e) => (
        <li key={e.id} className={e.tone ?? ''}>
          <div className="small subtle">{e.when}</div>
          <div>{e.title}</div>
          {e.detail && <div className="small muted">{e.detail}</div>}
        </li>
      ))}
    </ol>
  );
}

export interface TreeNode {
  id: string;
  label: ReactNode;
  children?: TreeNode[];
}
export function TreeView({ nodes }: { nodes: TreeNode[] }) {
  return (
    <div className="tree" role="tree">
      <ul>{nodes.map((n) => <TreeItem key={n.id} node={n} />)}</ul>
    </div>
  );
}
function TreeItem({ node }: { node: TreeNode }) {
  const [open, setOpen] = useState(true);
  const has = !!node.children?.length;
  return (
    <li role="treeitem" aria-expanded={has ? open : undefined}>
      {has ? (
        <button type="button" onClick={() => setOpen((o) => !o)} aria-label={open ? 'Recolher' : 'Expandir'}>
          {open ? '▾' : '▸'}
        </button>
      ) : (
        <span style={{ display: 'inline-block', width: 18 }} />
      )}
      {node.label}
      {has && open && <ul role="group">{node.children!.map((c) => <TreeItem key={c.id} node={c} />)}</ul>}
    </li>
  );
}
