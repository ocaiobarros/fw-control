import { useEffect, useMemo, useState } from 'react';
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  useEdgesState,
  useNodesState,
  type Edge,
  type Node,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { Topology, TopologyEdge, TopologyNode } from '../api/types';
import { fmtBps, fmtNum, fmtPps, has } from '../format';
import { JsonBlock, KeyValue, StateBadge, Val } from './ui';

// Column order for automatic layout (the API gives no coordinates).
const TYPE_RANK: Record<string, number> = {
  internet: 0,
  upstream: 0,
  wan: 1,
  link: 1,
  vpn: 1,
  sdwan: 2,
  firewall: 2,
  host: 2,
  zone: 3,
  interface: 3,
  vlan: 4,
  lan: 4,
  network: 4,
  service: 5,
};

const HEALTH_COLORS: Record<string, { bg: string; border: string }> = {
  ok: { bg: 'var(--ok-bg)', border: 'var(--ok)' },
  warn: { bg: 'var(--warn-bg)', border: 'var(--warn)' },
  crit: { bg: 'var(--crit-bg)', border: 'var(--crit)' },
  neutral: { bg: 'var(--surface)', border: 'var(--border-strong)' },
};

function tone(h: unknown): keyof typeof HEALTH_COLORS {
  const s = String(h ?? '').toUpperCase();
  if (['OK', 'UP', 'HEALTHY', 'OPERATIONAL', 'NORMAL'].includes(s)) return 'ok';
  if (['DEGRADED', 'WARNING', 'WARN', 'ELEVATED'].includes(s)) return 'warn';
  if (['DOWN', 'CRITICAL', 'ERROR', 'FAILED', 'SATURATED'].includes(s)) return 'crit';
  return 'neutral';
}

export function edgeLabel(d: TopologyEdge['data']): string {
  if (!d) return 'sem dados';
  const parts = [
    has(d.bps) ? fmtBps(d.bps) : 'bps s/d',
    has(d.pps) ? fmtPps(d.pps) : 'pps s/d',
    has(d.sessions) ? `${fmtNum(d.sessions)} sess` : 'sess s/d',
    has(d.drops) ? `${fmtNum(d.drops)} drops` : 'drops s/d',
  ];
  return parts.join(' · ');
}

function layout(nodes: TopologyNode[]): Node[] {
  const cols = new Map<number, TopologyNode[]>();
  for (const n of nodes) {
    const r = TYPE_RANK[n.type?.toLowerCase()] ?? 6;
    cols.set(r, [...(cols.get(r) ?? []), n]);
  }
  const out: Node[] = [];
  for (const [rank, list] of cols) {
    list.forEach((n, i) => {
      const t = tone(n.data?.health ?? n.data?.state);
      const c = HEALTH_COLORS[t];
      out.push({
        id: n.id,
        position: { x: rank * 280, y: i * 120 - (list.length - 1) * 60 },
        data: { label: `${n.label}\n(${n.type})` },
        style: {
          background: c.bg,
          border: `2px solid ${c.border}`,
          borderRadius: 8,
          padding: 8,
          fontSize: 12,
          whiteSpace: 'pre-line',
          width: 170,
          color: 'var(--text)',
        },
        ariaLabel: `${n.type} ${n.label}, saúde ${String(n.data?.health ?? 'sem dados')}`,
      });
    });
  }
  return out;
}

function toEdges(edges: TopologyEdge[]): Edge[] {
  return edges.map((e) => {
    const t = tone(e.data?.health);
    const drops = e.data?.drops;
    return {
      id: e.id,
      source: e.source,
      target: e.target,
      label: edgeLabel(e.data),
      labelStyle: { fontSize: 10, fill: 'var(--text)' },
      labelBgStyle: { fill: 'var(--surface)', fillOpacity: 0.9 },
      labelBgPadding: [4, 2] as [number, number],
      animated: has(e.data?.bps) && (e.data?.bps ?? 0) > 0,
      style: {
        stroke: HEALTH_COLORS[t].border,
        strokeWidth: has(drops) && drops > 0 ? 3 : 2,
        strokeDasharray: e.data && has(e.data.bps) ? undefined : '6 4',
      },
      markerEnd: { type: MarkerType.ArrowClosed },
    };
  });
}

export function TopologyGraph({ topology, height = 560 }: { topology: Topology; height?: number }) {
  const initialNodes = useMemo(() => layout(topology.nodes), [topology.nodes]);
  const initialEdges = useMemo(() => toEdges(topology.edges), [topology.edges]);
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>(initialNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initialEdges);
  const [selected, setSelected] = useState<{ kind: 'node' | 'edge'; id: string } | null>(null);

  useEffect(() => setNodes(initialNodes), [initialNodes, setNodes]);
  useEffect(() => setEdges(initialEdges), [initialEdges, setEdges]);

  const selNode = selected?.kind === 'node' ? topology.nodes.find((n) => n.id === selected.id) : undefined;
  const selEdge = selected?.kind === 'edge' ? topology.edges.find((e) => e.id === selected.id) : undefined;

  return (
    <div className="topology">
      <div className="topology-canvas" style={{ height }}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeClick={(_, n) => setSelected({ kind: 'node', id: n.id })}
          onEdgeClick={(_, e) => setSelected({ kind: 'edge', id: e.id })}
          onPaneClick={() => setSelected(null)}
          nodesConnectable={false}
          edgesFocusable
          fitView
          minZoom={0.2}
        >
          <Background gap={24} />
          <Controls showInteractive={false} />
          <MiniMap pannable zoomable />
        </ReactFlow>
      </div>
      <aside className="topology-side" aria-live="polite">
        {selNode ? (
          <>
            <h3>{selNode.label}</h3>
            <KeyValue rows={[['Tipo', selNode.type], ['Saúde', <StateBadge key="h" state={String(selNode.data?.health ?? '') || null} />]]} />
            <JsonBlock value={selNode.data} />
          </>
        ) : selEdge ? (
          <>
            <h3>
              {selEdge.source} → {selEdge.target}
            </h3>
            <KeyValue
              rows={[
                ['Throughput', <Val key="b" text={fmtBps(selEdge.data?.bps)} />],
                ['Pacotes', <Val key="p" text={fmtPps(selEdge.data?.pps)} />],
                ['Sessões', <Val key="s" text={fmtNum(selEdge.data?.sessions)} />],
                ['Drops', <Val key="d" text={fmtNum(selEdge.data?.drops)} />],
                ['Saúde', <StateBadge key="h" state={selEdge.data?.health} />],
              ]}
            />
          </>
        ) : (
          <p className="muted">
            Selecione um nó ou enlace para ver detalhes. Cor = saúde (verde OK, âmbar degradado, vermelho crítico, cinza sem
            dados). Enlace tracejado = sem telemetria de throughput.
          </p>
        )}
      </aside>
    </div>
  );
}
