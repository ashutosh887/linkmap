import { svg, band } from './dom.js';

const COLUMN_WIDTH = 260;
const ROW_HEIGHT = 58;
const NODE_WIDTH = 190;
const NODE_HEIGHT = 34;
const PADDING = 20;

const clip = (text, length) => (text.length > length ? `${text.slice(0, length - 1)}…` : text);

function layout(edges, targetId) {
  const nodes = new Map();
  for (const edge of edges) {
    nodes.set(edge.from_id, { id: edge.from_id, name: edge.from_name, type: edge.from_type });
    nodes.set(edge.to_id, { id: edge.to_id, name: edge.to_name, type: edge.to_type });
  }
  const distance = new Map([[targetId, 0]]);
  const incoming = new Map();
  for (const edge of edges) {
    if (!incoming.has(edge.to_id)) incoming.set(edge.to_id, []);
    incoming.get(edge.to_id).push(edge.from_id);
  }
  const queue = [targetId];
  while (queue.length) {
    const current = queue.shift();
    for (const parent of incoming.get(current) ?? []) {
      const next = distance.get(current) + 1;
      if (!distance.has(parent) || distance.get(parent) < next) {
        distance.set(parent, next);
        queue.push(parent);
      }
    }
  }
  const columns = new Map();
  for (const node of nodes.values()) {
    const level = distance.get(node.id) ?? 0;
    if (!columns.has(level)) columns.set(level, []);
    columns.get(level).push(node);
  }
  const maxLevel = Math.max(...columns.keys());
  const tallest = Math.max(...[...columns.values()].map((column) => column.length));
  const height = tallest * ROW_HEIGHT + PADDING * 2;
  for (const [level, column] of columns) {
    column.sort((a, b) => a.name.localeCompare(b.name));
    const offset = (height - column.length * ROW_HEIGHT) / 2;
    column.forEach((node, index) => {
      node.x = PADDING + (maxLevel - level) * COLUMN_WIDTH;
      node.y = offset + index * ROW_HEIGHT + (ROW_HEIGHT - NODE_HEIGHT) / 2;
    });
  }
  return { nodes, width: PADDING * 2 + maxLevel * COLUMN_WIDTH + NODE_WIDTH, height };
}

export function drawGraph(container, memo, selection, onSelect) {
  container.replaceChildren();
  if (!memo.edges.length) return;
  const targetId = memo.number;
  const { nodes, width, height } = layout(memo.edges, targetId);
  const owners = new Map(memo.owners.map((owner) => [owner.ownerId, owner]));
  const highlighted = new Set(selection ? owners.get(selection)?.chains.flatMap((chain) => chain.rel_ids) : []);
  const dimmed = selection != null;
  const canvas = svg('svg', { viewBox: `0 0 ${width} ${height}`, width, height, role: 'img', 'aria-label': 'Ownership graph' });
  canvas.append(
    svg('defs', {},
      svg('marker', { id: 'arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
        svg('path', { d: 'M0,0 L10,5 L0,10 z', class: 'arrow' })),
      svg('marker', { id: 'arrow-hot', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
        svg('path', { d: 'M0,0 L10,5 L0,10 z', class: 'arrow-hot' }))));
  const sorted = [...memo.edges].sort((a, b) => Number(highlighted.has(a.rel_id)) - Number(highlighted.has(b.rel_id)));
  for (const edge of sorted) {
    const from = nodes.get(edge.from_id);
    const to = nodes.get(edge.to_id);
    const hot = highlighted.has(edge.rel_id);
    const x1 = from.x + NODE_WIDTH;
    const y1 = from.y + NODE_HEIGHT / 2;
    const x2 = to.x;
    const y2 = to.y + NODE_HEIGHT / 2;
    const midX = (x1 + x2) / 2;
    canvas.append(
      svg('path', {
        d: `M${x1},${y1} C${midX},${y1} ${midX},${y2} ${x2},${y2}`,
        class: `edge${hot ? ' hot' : ''}${dimmed && !hot ? ' dim' : ''}`,
        'marker-end': hot ? 'url(#arrow-hot)' : 'url(#arrow)',
        'data-rel-id': edge.rel_id,
      }),
      svg('text', { x: x1 + 8, y: y1 - 5, class: `edge-label${hot ? ' hot' : ''}${dimmed && !hot ? ' dim' : ''}`, 'text-anchor': 'start' },
        band(edge.shares_lo, edge.shares_hi)));
  }
  for (const node of nodes.values()) {
    const owner = owners.get(node.id);
    const isTarget = node.id === targetId;
    const selected = selection === node.id;
    const listed = owner?.listings.length > 0;
    const classes = ['node', node.type.toLowerCase(), isTarget ? 'target' : '', owner ? 'owner' : '', selected ? 'selected' : '', listed ? 'listed' : '']
      .filter(Boolean).join(' ');
    const group = svg('g', {
      class: classes,
      transform: `translate(${node.x},${node.y})`,
      tabindex: owner ? 0 : null,
      role: owner ? 'button' : null,
      onclick: owner ? () => onSelect(node.id) : null,
      onkeydown: owner ? (event) => { if (event.key === 'Enter' || event.key === ' ') onSelect(node.id); } : null,
    },
    svg('title', {}, `${node.name} (${node.type})`),
    svg('rect', { width: NODE_WIDTH, height: NODE_HEIGHT, rx: 6 }),
    svg('text', { x: 10, y: 15, class: 'node-name' }, clip(node.name, 25)),
    svg('text', { x: 10, y: 28, class: 'node-sub' }, owner ? band(owner.lo, owner.hi) : isTarget ? 'target' : node.type));
    canvas.append(group);
  }
  container.append(canvas);
}
