import dagre from '@dagrejs/dagre';
import type { Edge, Node } from '@xyflow/react';

const W = 200;
const H = 70;

/** Layout em árvore (top → bottom) com dagre. */
export function layoutTree<N extends Node>(nodes: N[], edges: Edge[], direction: 'TB' | 'LR' = 'TB'): N[] {
  const g = new dagre.graphlib.Graph();
  g.setGraph({ rankdir: direction, nodesep: 40, ranksep: 70 });
  g.setDefaultEdgeLabel(() => ({}));
  for (const n of nodes) g.setNode(n.id, { width: n.measured?.width ?? W, height: n.measured?.height ?? H });
  for (const e of edges) g.setEdge(e.source, e.target);
  dagre.layout(g);
  return nodes.map((n) => {
    const p = g.node(n.id);
    const w = n.measured?.width ?? W;
    const h = n.measured?.height ?? H;
    return { ...n, position: { x: p.x - w / 2, y: p.y - h / 2 } };
  });
}
