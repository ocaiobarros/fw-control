import { useCallback, useEffect, useMemo, useState } from 'react';
import { Background, Controls, MarkerType, MiniMap, ReactFlow, useEdgesState, useNodesState, type Edge, type OnNodeDrag } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Button } from '../design-system';
import { bits, rate } from '../lib/format';
import { load, save } from '../lib/storage';
import { useReducedMotionPref } from '../lib/useReducedMotion';
import { TopologyNodeView, type TopoData, type TopoNode } from './TopologyNode';

export interface TopoInputNode {
  id: string;
  kind: string;
  label: string;
  health: string;
  sub?: string;
  column?: number;
}
export interface TopoInputEdge {
  id: string;
  source: string;
  target: string;
  bps: number | null;
  pps: number | null;
  drops: number | null;
  health: string;
}

const COL: Record<string, number> = { internet: 0, wan: 1, vpn: 1, sdwan: 2, firewall: 3, zone: 4, interface: 4, vlan: 5, lan: 5, service: 6 };
const nodeTypes = { topo: TopologyNodeView };

function autoLayout(nodes: TopoInputNode[]): Record<string, { x: number; y: number }> {
  const cols: Record<number, number> = {};
  const pos: Record<string, { x: number; y: number }> = {};
  for (const n of nodes) {
    const c = n.column ?? COL[n.kind] ?? 4;
    cols[c] = (cols[c] ?? 0) + 1;
    pos[n.id] = { x: c * 220, y: (cols[c] - 1) * 110 };
  }
  return pos;
}

/**
 * Operational topology (§350-354, §424). Moving a node changes ONLY the visual layout (saved per user);
 * it never changes the network. Connecting nodes is disabled: topology changes go through wizards (§425).
 * Edge width ~ BPS, animation ~ traffic; animations degrade above 60 edges or with reduced motion.
 */
export function TopologyCanvas({ id, nodes, edges, height = 520, onSelect }: {
  id: string; nodes: TopoInputNode[]; edges: TopoInputEdge[]; height?: number; onSelect?: (nodeId: string) => void;
}) {
  const reduced = useReducedMotionPref();
  const [saved, setSaved] = useState<Record<string, { x: number; y: number }>>(() => load(`topo.${id}`, {}));
  const layout = useMemo(() => ({ ...autoLayout(nodes), ...saved }), [nodes, saved]);
  const animate = !reduced && edges.length <= 60;
  const rfNodes = useMemo<TopoNode[]>(
    () => nodes.map((n) => ({ id: n.id, type: 'topo', position: layout[n.id] ?? { x: 0, y: 0 }, data: { label: n.label, kind: n.kind, health: n.health, sub: n.sub } as TopoData })),
    [nodes, layout],
  );
  const rfEdges = useMemo<Edge[]>(
    () =>
      edges.map((e) => {
        const bad = /DOWN|CRIT/i.test(e.health);
        const w = e.bps === null ? 1.5 : Math.min(8, 1.5 + Math.log10(Math.max(1, e.bps)) / 1.5);
        return {
          id: e.id, source: e.source, target: e.target, animated: animate && !!e.pps && e.pps > 0,
          label: e.bps === null ? undefined : `${bits(e.bps)} · ${rate(e.pps)}${e.drops ? ` · ${e.drops} drops` : ''}`,
          style: { stroke: bad ? 'var(--crit)' : e.health === 'UNKNOWN' ? 'var(--unknown)' : 'var(--chart-1)', strokeWidth: w, strokeDasharray: e.bps === null ? '4 4' : undefined },
          labelStyle: { fill: 'var(--fg-secondary)', fontSize: 10, fontFamily: 'var(--font-mono)' },
          markerEnd: { type: MarkerType.ArrowClosed },
        };
      }),
    [edges, animate],
  );
  const [rn, setRn, onNodesChange] = useNodesState<TopoNode>(rfNodes);
  const [re, setRe, onEdgesChange] = useEdgesState<Edge>(rfEdges);
  useEffect(() => setRn(rfNodes), [rfNodes, setRn]);
  useEffect(() => setRe(rfEdges), [rfEdges, setRe]);
  const onDragStop: OnNodeDrag<TopoNode> = useCallback(
    (_e, node) => {
      const next = { ...saved, [node.id]: node.position };
      setSaved(next);
      save(`topo.${id}`, next);
    },
    [saved, id],
  );
  return (
    <div className="card" style={{ height, padding: 0, position: 'relative' }}>
      <div style={{ position: 'absolute', zIndex: 5, right: 8, top: 8 }} className="row">
        <Button size="sm" onClick={() => { setSaved({}); save(`topo.${id}`, {}); }}>Auto layout</Button>
      </div>
      <ReactFlow
        nodes={rn}
        edges={re}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onNodeDragStop={onDragStop}
        onNodeClick={(_e, n) => onSelect?.(n.id)}
        nodesConnectable={false}
        edgesFocusable={false}
        fitView
        proOptions={{ hideAttribution: false }}
        aria-label="Topologia de rede"
      >
        <Background />
        <Controls showInteractive={false} />
        {nodes.length > 30 && <MiniMap pannable zoomable />}
      </ReactFlow>
    </div>
  );
}
