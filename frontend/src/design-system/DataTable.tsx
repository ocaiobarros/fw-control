import { useRef, type CSSProperties, type ReactNode } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';

export interface Column<T> {
  key: string;
  header: string;
  render: (row: T) => ReactNode;
  width?: string;
}

/** Table that virtualizes rows above `virtualizeAbove` (sessions, logs, audit, rules) — never 100k DOM rows (§362). */
export function DataTable<T>({
  rows, columns, rowKey, onRowClick, selectedKey, empty = 'Nenhum registro.', height = 560, virtualizeAbove = 200, caption,
}: {
  rows: T[]; columns: Column<T>[]; rowKey: (r: T, i: number) => string; onRowClick?: (r: T) => void; selectedKey?: string | null;
  empty?: ReactNode; height?: number; virtualizeAbove?: number; caption?: string;
}) {
  const parent = useRef<HTMLDivElement>(null);
  const virtual = rows.length > virtualizeAbove;
  const v = useVirtualizer({ count: virtual ? rows.length : 0, getScrollElement: () => parent.current, estimateSize: () => 34, overscan: 12 });
  if (!rows.length) return <div className="empty">{empty}</div>;
  const head = (
    <thead>
      <tr>
        {columns.map((c) => (
          <th key={c.key} style={{ width: c.width }} scope="col">
            {c.header}
          </th>
        ))}
      </tr>
    </thead>
  );
  const renderRow = (r: T, i: number, style?: CSSProperties) => {
    const k = rowKey(r, i);
    return (
      <tr
        key={k}
        style={style}
        className={`${onRowClick ? 'clickable' : ''} ${selectedKey === k ? 'selected' : ''}`}
        onClick={onRowClick ? () => onRowClick(r) : undefined}
        onKeyDown={onRowClick ? (e) => (e.key === 'Enter' || e.key === ' ') && onRowClick(r) : undefined}
        tabIndex={onRowClick ? 0 : undefined}
      >
        {columns.map((c) => (
          <td key={c.key}>{c.render(r)}</td>
        ))}
      </tr>
    );
  };
  if (!virtual) {
    return (
      <div className="table-wrap">
        <table className="dt">
          {caption && <caption className="sr-only">{caption}</caption>}
          {head}
          <tbody>{rows.map((r, i) => renderRow(r, i))}</tbody>
        </table>
      </div>
    );
  }
  const items = v.getVirtualItems();
  const padTop = items.length ? items[0].start : 0;
  const padBottom = items.length ? v.getTotalSize() - items[items.length - 1].end : 0;
  return (
    <div className="table-wrap" ref={parent} style={{ maxHeight: height }}>
      <table className="dt">
        {caption && <caption className="sr-only">{caption}</caption>}
        {head}
        <tbody>
          {padTop > 0 && <tr style={{ height: padTop }} aria-hidden />}
          {items.map((it) => renderRow(rows[it.index], it.index))}
          {padBottom > 0 && <tr style={{ height: padBottom }} aria-hidden />}
        </tbody>
      </table>
    </div>
  );
}
