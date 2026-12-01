import { svg, band } from './dom.js';

const COLUMN_WIDTH = 340;
const ROW_HEIGHT = 84;
const NODE_WIDTH = 214;
const NODE_HEIGHT = 58;
const PADDING = 24;
const LINE_LENGTH = 25;
const MIN_SCALE = 0.8;

const relKey = (id) => String(id).match(/(\d+)$/)?.[1] ?? String(id);

const clip = (text, length) => (text.length > length ? `${text.slice(0, length - 1)}…` : text);

function wrapName(text) {
  const words = text.split(/\s+/);
  const lines = [''];
  for (const word of words) {
    const current = lines.at(-1);
    if (!current || `${current} ${word}`.length <= LINE_LENGTH) lines[lines.length - 1] = current ? `${current} ${word}` : word;
    else lines.push(word);
  }
  const kept = lines.slice(0, 2);
  if (lines.length > 2) kept[1] = clip(`${kept[1]} ${lines.slice(2).join(' ')}`, LINE_LENGTH);
  return kept.map((line) => clip(line, LINE_LENGTH));
}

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

export function drawGraph(container, memo, selection, onSelect, marks = new Map()) {
  container.replaceChildren();
  if (!memo.edges.length) return;
  const targetId = memo.number;
  const { nodes, width, height } = layout(memo.edges, targetId);
  const owners = new Map(memo.owners.map((owner) => [owner.ownerId, owner]));
  const highlighted = new Set(selection ? owners.get(selection)?.chains.flatMap((chain) => chain.rel_ids.map(relKey)) : []);
  const dimmed = selection != null;
  const canvas = svg('svg', { viewBox: `0 0 ${width} ${height}`, width, height, role: 'img', 'aria-label': 'Ownership graph', style: `min-width:${Math.round(width * MIN_SCALE)}px;max-width:${Math.round(width * 1.35)}px` });
  canvas.append(
    svg('defs', {},
      svg('marker', { id: 'arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
        svg('path', { d: 'M0,0 L10,5 L0,10 z', class: 'arrow' })),
      svg('marker', { id: 'arrow-hot', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' },
        svg('path', { d: 'M0,0 L10,5 L0,10 z', class: 'arrow-hot' }))));
  const sorted = [...memo.edges].sort((a, b) => Number(highlighted.has(relKey(a.rel_id))) - Number(highlighted.has(relKey(b.rel_id))));
  for (const edge of sorted) {
    const from = nodes.get(edge.from_id);
    const to = nodes.get(edge.to_id);
    const hot = highlighted.has(relKey(edge.rel_id));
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
      svg('text', { x: midX, y: (y1 + y2) / 2 - 8, class: `edge-label${hot ? ' hot' : ''}${dimmed && !hot ? ' dim' : ''}`, 'text-anchor': 'middle' },
        band(edge.shares_lo, edge.shares_hi)));
  }
  for (const node of nodes.values()) {
    const owner = owners.get(node.id);
    const isTarget = node.id === targetId;
    const selected = selection === node.id;
    const tags = marks.get(node.name) ?? [];
    const classes = ['node', node.type.toLowerCase(), isTarget ? 'target' : '', owner ? 'owner' : '', selected ? 'selected' : '',
      tags.includes('OFAC') ? 'listed-ofac' : tags.includes('UK') ? 'listed-uk' : ''].filter(Boolean).join(' ');
    const nameLines = wrapName(node.name);
    const subY = nameLines.length === 2 ? 49 : 38;
    const group = svg('g', {
      class: classes,
      transform: `translate(${node.x},${node.y})`,
      tabindex: owner ? 0 : null,
      role: owner ? 'button' : null,
      'aria-label': owner ? `${node.name}, ${band(owner.lo, owner.hi)}${tags.length ? `, listed ${tags.join(' and ')}` : ''}` : null,
      'aria-pressed': owner ? String(selected) : null,
      onclick: owner ? () => onSelect(node.id) : null,
      onkeydown: owner ? (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(node.id); } } : null,
    },
    svg('title', {}, `${node.name} (${node.type})`),
    svg('rect', { width: NODE_WIDTH, height: NODE_HEIGHT, rx: node.type === 'Person' ? 18 : 3 }),
    nameLines.map((line, index) => svg('text', { x: 12, y: (nameLines.length === 2 ? 18 : 24) + index * 15, class: 'node-name' }, line)),
    svg('text', { x: 12, y: subY, class: 'node-sub' }, owner ? band(owner.lo, owner.hi) : isTarget ? 'This company' : node.type),
    tags.map((tag, index) => svg('text', { x: NODE_WIDTH - 12 - index * 44, y: subY, class: `node-tag ${tag === 'UK' ? 'uk' : 'ofac'}`, 'text-anchor': 'end' }, tag)));
    canvas.append(group);
  }
  container.append(canvas);
}
