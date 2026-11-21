import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';

export interface TopoData extends Record<string, unknown> {
  label: string;
  kind: string;
  health: string;
  sub?: string;
}
export type TopoNode = Node<TopoData, 'topo'>;

const ICON: Record<string, string> = { internet: '☁', firewall: '▣', interface: '⇄', wan: '⇄', vpn: '⛨', vlan: '▤', lan: '▦', sdwan: '⑂', service: '◆', zone: '◎' };

/** Status shown by icon + text, not only color (§336). */
export function TopologyNodeView({ data, selected }: NodeProps<TopoNode>) {
  const bad = /DOWN|CRIT/i.test(data.health);
  const warn = /DEGRADED|UNKNOWN/i.test(data.health);
  return (
    <div
      role="group"
      aria-label={`${data.kind} ${data.label}: ${data.health}`}
      style={{
        padding: '8px 12px', borderRadius: 10, minWidth: 130, background: 'var(--bg-elev)', color: 'var(--fg)', fontSize: 12,
        border: `2px solid ${bad ? 'var(--crit)' : warn ? 'var(--warn)' : selected ? 'var(--brand)' : 'var(--border-strong)'}`,
        boxShadow: selected ? 'var(--shadow-2)' : 'var(--shadow-1)',
      }}
    >
      <Handle type="target" position={Position.Left} />
      <div style={{ fontWeight: 600 }}>
        <span aria-hidden>{ICON[data.kind] ?? '•'} </span>
        {data.label}
      </div>
      <div style={{ color: bad ? 'var(--crit)' : warn ? 'var(--warn)' : 'var(--ok)' }}>
        {bad ? '× ' : warn ? '! ' : '✓ '}
        {data.health}
      </div>
      {data.sub && <div style={{ color: 'var(--fg-muted)' }}>{data.sub}</div>}
      <Handle type="source" position={Position.Right} />
    </div>
  );
}
