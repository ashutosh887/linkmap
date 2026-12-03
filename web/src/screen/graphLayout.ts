import type { GraphEdgeRow } from '@/engine/types';

export const NODE_WIDTH = 224;
export const NODE_HEIGHT = 74;
const COLUMN_GAP = 76;
const ROW_GAP = 24;
const PADDING = 20;
const NAME_LINE = 23;
const MAX_LEVEL = 12;
const STEP = NODE_HEIGHT + ROW_GAP;
const SKIP_CLEARANCE = 22;

export interface GraphNode {
  id: string;
  name: string;
  type: 'Person' | 'Company';
  level: number;
  x: number;
  y: number;
  lines: string[];
}

export type PlacedEdge = GraphEdgeRow & { x1: number; y1: number; x2: number; y2: number; over: number | null };

export interface GraphLayout {
  nodes: GraphNode[];
  edges: PlacedEdge[];
  width: number;
  height: number;
  target: GraphNode | undefined;
}

const clip = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1)}\u2026` : text);

export function wrapName(text: string): string[] {
  const lines = [''];
  for (const word of text.split(/\s+/)) {
    const current = lines.at(-1) ?? '';
    if (!current || `${current} ${word}`.length <= NAME_LINE) lines[lines.length - 1] = current ? `${current} ${word}` : word;
    else lines.push(word);
  }
  const kept = lines.slice(0, 2);
  if (lines.length > 2) kept[1] = `${kept[1] ?? ''} ${lines.slice(2).join(' ')}`;
  return kept.map((line) => clip(line, NAME_LINE + 1));
}

const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

function spread(column: GraphNode[], wanted: Map<string, number>) {
  const want = (node: GraphNode) => wanted.get(node.id) ?? node.y;
  const sorted = [...column].sort((a, b) => want(a) - want(b) || a.name.localeCompare(b.name));
  const ys = sorted.map(want);
  for (let index = 1; index < ys.length; index += 1) {
    const previous = ys[index - 1] ?? 0;
    if ((ys[index] ?? 0) < previous + STEP) ys[index] = previous + STEP;
  }
  const drift = mean(ys.map((y, index) => y - want(sorted[index] as GraphNode)));
  sorted.forEach((node, index) => {
    node.y = (ys[index] ?? 0) - drift;
  });
}

export function layoutGraph(edges: GraphEdgeRow[], targetId: string): GraphLayout {
  const nodes = new Map<string, GraphNode>();
  const successors = new Map<string, string[]>();
  const predecessors = new Map<string, string[]>();
  const ensure = (id: string, name: string, type: 'Person' | 'Company') => {
    if (!nodes.has(id)) nodes.set(id, { id, name, type, level: 0, x: 0, y: 0, lines: wrapName(name) });
  };
  for (const edge of edges) {
    ensure(edge.from_id, edge.from_name, edge.from_type);
    ensure(edge.to_id, edge.to_name, edge.to_type);
    successors.set(edge.from_id, [...(successors.get(edge.from_id) ?? []), edge.to_id]);
    predecessors.set(edge.to_id, [...(predecessors.get(edge.to_id) ?? []), edge.from_id]);
  }
  const level = new Map<string, number>([[targetId, 0]]);
  const queue = [targetId];
  for (let current = queue.shift(); current !== undefined; current = queue.shift()) {
    const next = (level.get(current) ?? 0) + 1;
    for (const parent of predecessors.get(current) ?? []) {
      if ((level.get(parent) ?? -1) < next && next <= MAX_LEVEL) {
        level.set(parent, next);
        queue.push(parent);
      }
    }
  }
  const columns = new Map<number, GraphNode[]>();
  for (const node of nodes.values()) {
    node.level = level.get(node.id) ?? 0;
    columns.set(node.level, [...(columns.get(node.level) ?? []), node]);
  }
  const maxLevel = Math.max(0, ...columns.keys());
  for (const column of columns.values()) {
    column.sort((a, b) => a.name.localeCompare(b.name));
    column.forEach((node, index) => {
      node.y = index * STEP;
    });
  }
  const around = (links: Map<string, string[]>) => (column: GraphNode[]) =>
    new Map(column.map((node) => {
      const ys = (links.get(node.id) ?? []).map((other) => nodes.get(other)?.y).filter((value): value is number => value != null);
      return [node.id, ys.length ? mean(ys) : node.y] as const;
    }));
  const towardsTarget = around(successors);
  const awayFromTarget = around(predecessors);
  const sweepOut = () => {
    for (let lvl = 1; lvl <= maxLevel; lvl += 1) {
      const column = columns.get(lvl) ?? [];
      spread(column, towardsTarget(column));
    }
  };
  for (let pass = 0; pass < 4; pass += 1) {
    sweepOut();
    for (let lvl = maxLevel - 1; lvl >= 0; lvl -= 1) {
      const column = columns.get(lvl) ?? [];
      spread(column, awayFromTarget(column));
    }
  }
  sweepOut();
  const all = [...nodes.values()];
  const skipping = edges.some((edge) => (level.get(edge.from_id) ?? 0) - (level.get(edge.to_id) ?? 0) > 1);
  const minY = Math.min(...all.map((node) => node.y)) - (skipping ? SKIP_CLEARANCE + 12 : 0);
  const maxY = Math.max(...all.map((node) => node.y));
  for (const node of all) {
    node.y = node.y - minY + PADDING;
    node.x = PADDING + (maxLevel - node.level) * (NODE_WIDTH + COLUMN_GAP);
  }
  const placed = edges.map((edge) => {
    const from = nodes.get(edge.from_id) as GraphNode;
    const to = nodes.get(edge.to_id) as GraphNode;
    const skips = from.level - to.level > 1;
    return { ...edge, x1: from.x + NODE_WIDTH, y1: from.y + NODE_HEIGHT / 2, x2: to.x, y2: to.y + NODE_HEIGHT / 2, over: skips ? Math.min(from.y, to.y) - SKIP_CLEARANCE : null };
  });
  return {
    nodes: all,
    edges: placed,
    width: PADDING * 2 + maxLevel * (NODE_WIDTH + COLUMN_GAP) + NODE_WIDTH,
    height: maxY - minY + NODE_HEIGHT + PADDING * 2,
    target: nodes.get(targetId),
  };
}
