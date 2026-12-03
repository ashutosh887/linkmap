import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { MaximizeIcon, MinusIcon, PlusIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import type { Memo } from '@/engine/types';
import { band } from '@/lib/format';
import { cn } from '@/lib/utils';
import { layoutGraph, NODE_HEIGHT, NODE_WIDTH, type PlacedEdge } from './graphLayout';

const relKey = (id: string | number) => String(id).match(/(\d+)$/)?.[1] ?? String(id);
const MIN_SCALE = 0.3;
const MAX_SCALE = 2.2;
const READABLE_SCALE = 0.55;
const NARROW_FRAME = 520;
const NARROW_READABLE_SCALE = 0.74;

export type Marks = Map<string, ('OFAC' | 'UK')[]>;

interface View {
  x: number;
  y: number;
  k: number;
}

interface Props {
  memo: Memo;
  selectedId: string | null;
  onSelect: (ownerId: string) => void;
  marks: Marks;
}

const curve = (edge: PlacedEdge) => {
  const middle = (edge.x1 + edge.x2) / 2;
  return `M${edge.x1},${edge.y1} C${middle},${edge.y1} ${middle},${edge.y2} ${edge.x2},${edge.y2}`;
};

export default function OwnershipGraph({ memo, selectedId, onSelect, marks }: Props) {
  const layout = useMemo(() => layoutGraph(memo.edges, memo.number), [memo.edges, memo.number]);
  const owners = useMemo(() => new Map(memo.owners.map((owner) => [owner.ownerId, owner])), [memo.owners]);
  const hot = useMemo(() => {
    const selected = selectedId ? owners.get(selectedId) : undefined;
    return new Set(selected?.chains.flatMap((chain) => chain.rel_ids.map(relKey)) ?? []);
  }, [owners, selectedId]);
  const dimmed = selectedId != null;

  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ pointer: number; x: number; y: number; origin: View } | null>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const [dragging, setDragging] = useState(false);
  const [narrow, setNarrow] = useState(false);

  const fit = useCallback((readable: boolean) => {
    const box = frame.current?.getBoundingClientRect();
    if (!box) return;
    const whole = Math.min(box.width / layout.width, box.height / layout.height);
    setNarrow(box.width < NARROW_FRAME);
    const floor = box.width < NARROW_FRAME ? NARROW_READABLE_SCALE : READABLE_SCALE;
    const k = Math.min(1, readable ? Math.max(whole, floor) : whole);
    const target = layout.target;
    const anchorRight = readable && whole < floor && target;
    const leftmost = Math.min(...layout.nodes.map((node) => node.x));
    const x = anchorRight ? (box.width < NARROW_FRAME ? 10 - leftmost * k : box.width - (target.x + NODE_WIDTH + 24) * k) : (box.width - layout.width * k) / 2;
    const y = (box.height - layout.height * k) / 2;
    setView({ x, y: Math.max(y, 0), k });
  }, [layout]);

  useEffect(() => {
    fit(true);
    const observer = new ResizeObserver(() => fit(true));
    if (frame.current) observer.observe(frame.current);
    return () => observer.disconnect();
  }, [fit]);

  const zoomAt = useCallback((factor: number, cx: number, cy: number) => {
    setView((current) => {
      const k = Math.min(MAX_SCALE, Math.max(MIN_SCALE, current.k * factor));
      const ratio = k / current.k;
      return { k, x: cx - (cx - current.x) * ratio, y: cy - (cy - current.y) * ratio };
    });
  }, []);

  const zoomCentre = (factor: number) => {
    const box = frame.current?.getBoundingClientRect();
    if (box) zoomAt(factor, box.width / 2, box.height / 2);
  };

  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const box = node.getBoundingClientRect();
      zoomAt(Math.exp(-event.deltaY * 0.01), event.clientX - box.left, event.clientY - box.top);
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [zoomAt]);

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target instanceof Element && event.target.closest('[data-node]'))) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, origin: view };
    setDragging(true);
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state || state.pointer !== event.pointerId) return;
    setView({ ...state.origin, x: state.origin.x + event.clientX - state.x, y: state.origin.y + event.clientY - state.y });
  };
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current?.pointer === event.pointerId) {
      drag.current = null;
      setDragging(false);
    }
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = 48;
    if (event.target !== event.currentTarget) return;
    if (event.key === 'ArrowLeft') setView((v) => ({ ...v, x: v.x + step }));
    else if (event.key === 'ArrowRight') setView((v) => ({ ...v, x: v.x - step }));
    else if (event.key === 'ArrowUp') setView((v) => ({ ...v, y: v.y + step }));
    else if (event.key === 'ArrowDown') setView((v) => ({ ...v, y: v.y - step }));
    else if (event.key === '+' || event.key === '=') zoomCentre(1.2);
    else if (event.key === '-') zoomCentre(1 / 1.2);
    else if (event.key === '0') fit(false);
    else return;
    event.preventDefault();
  };

  if (!memo.edges.length) return null;

  const height = narrow ? Math.min(Math.max(layout.height * NARROW_READABLE_SCALE + 24, 230), 440) : Math.min(Math.max(layout.height * 0.9, 300), 560);
  const edges = [...layout.edges].sort((a, b) => Number(hot.has(relKey(a.rel_id))) - Number(hot.has(relKey(b.rel_id))));

  return (
    <TooltipProvider>
    <div className="relative overflow-hidden rounded-lg border border-border bg-card" data-testid="graph">
      <div
        ref={frame}
        role="group"
        aria-label="Ownership graph. Arrow keys pan, plus and minus zoom, zero fits."
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        style={{ height }}
        className={cn('w-full select-none touch-pan-y', dragging ? 'cursor-grabbing' : 'cursor-grab')}
      >
        <svg width="100%" height="100%" className="block">
          <defs>
            <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M0,0 L10,5 L0,10 z" className="fill-muted-foreground/60" />
            </marker>
            <marker id="arrow-hot" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
              <path d="M0,0 L10,5 L0,10 z" className="fill-primary" />
            </marker>
          </defs>
          <g transform={`translate(${view.x},${view.y}) scale(${view.k})`}>
            {edges.map((edge) => {
              const isHot = hot.has(relKey(edge.rel_id));
              const faded = dimmed && !isHot;
              const labelX = (edge.x1 + edge.x2) / 2;
              const labelY = (edge.y1 + edge.y2) / 2;
              const text = band(edge.shares_lo, edge.shares_hi);
              return (
                <g key={String(edge.rel_id)}>
                  <path
                    d={curve(edge)}
                    data-rel-id={String(edge.rel_id)}
                    markerEnd={isHot ? 'url(#arrow-hot)' : 'url(#arrow)'}
                    fill="none"
                    className={cn('edge', isHot ? 'hot stroke-primary' : 'stroke-muted-foreground/55', faded && 'opacity-30')}
                    strokeWidth={isHot ? 3 : 1.5}
                  />
                  <g className={cn(faded && 'opacity-40')} transform={`translate(${labelX},${labelY})`}>
                    <rect x={-(text.length * 4 + 8)} y={-11} width={text.length * 8 + 16} height={22} rx={3} className={cn('stroke-1', isHot ? 'fill-primary stroke-primary' : 'fill-card stroke-border')} />
                    <text textAnchor="middle" dy="0.34em" className={cn('num text-[13px] font-semibold', isHot ? 'fill-white' : 'fill-foreground')}>
                      {text}
                    </text>
                  </g>
                </g>
              );
            })}
            {layout.nodes.map((node) => {
              const owner = owners.get(node.id);
              const isTarget = node.id === memo.number;
              const selected = selectedId === node.id;
              const tags = marks.get(node.name) ?? [];
              const listed = tags.length > 0;
              const sub = owner ? band(owner.lo, owner.hi) : isTarget ? 'This company' : node.type === 'Person' ? 'Person' : 'Company';
              const nameY = node.lines.length === 2 ? 27 : 33;
              const subY = node.lines.length === 2 ? 63 : 58;
              const inRelevantChain = !dimmed || selected || isTarget || layout.edges.some((edge) => hot.has(relKey(edge.rel_id)) && (edge.from_id === node.id || edge.to_id === node.id));
              const interactive = Boolean(owner);
              const body = (
                <g
                  data-node
                  data-testid={interactive ? 'graph-owner' : undefined}
                  transform={`translate(${node.x},${node.y})`}
                  tabIndex={interactive ? 0 : undefined}
                  role={interactive ? 'button' : undefined}
                  aria-pressed={interactive ? selected : undefined}
                  aria-label={owner ? `${node.name}, ${band(owner.lo, owner.hi)}${listed ? ` ${tags.join(' ')}, listed` : ''}` : undefined}
                  onClick={interactive ? () => onSelect(node.id) : undefined}
                  onKeyDown={interactive ? (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(node.id); } } : undefined}
                  className={cn('outline-none', interactive && 'cursor-pointer', !inRelevantChain && 'opacity-45', 'focus-visible:[&>rect]:stroke-primary focus-visible:[&>rect]:stroke-[3px]')}
                >
                  <rect
                    width={NODE_WIDTH}
                    height={NODE_HEIGHT}
                    rx={node.type === 'Person' ? 37 : 2}
                    strokeWidth={selected || isTarget ? 3 : listed ? 2.5 : 1.5}
                    className={cn(
                      isTarget ? 'fill-card stroke-foreground' : listed ? 'fill-danger-soft stroke-danger' : selected ? 'fill-accent stroke-primary' : 'fill-card stroke-muted-foreground',
                    )}
                  />
                  <text className="text-[15px] font-semibold fill-foreground">
                    {node.lines.map((line, index) => (
                      <tspan key={line} x={node.type === 'Person' ? 20 : 12} y={nameY + index * 19}>{index > 0 ? ' ' : ''}{line}</tspan>
                    ))}
                  </text>
                  <text x={node.type === 'Person' ? 20 : 12} y={subY} className={cn('num text-[13.5px]', 'fill-muted-foreground')}>
                    {' '}{sub}
                  </text>
                  {tags.map((tag, index) => (
                    <text key={tag} x={NODE_WIDTH - (node.type === 'Person' ? 20 : 12) - index * 40} y={subY} textAnchor="end" className="fill-danger text-[13px] font-bold">
                      {' '}{tag}
                    </text>
                  ))}
                  {interactive ? null : <title>{`${node.name} (${node.type})`}</title>}
                </g>
              );
              return <g key={node.id}>{body}</g>;
            })}
          </g>
        </svg>
      </div>
      <div className={narrow ? 'flex justify-end gap-2 border-t border-border bg-card px-3 py-2' : 'absolute top-2 right-2 flex flex-col gap-1'}>
        <GraphButton label="Zoom in" onClick={() => zoomCentre(1.25)}><PlusIcon /></GraphButton>
        <GraphButton label="Zoom out" onClick={() => zoomCentre(1 / 1.25)}><MinusIcon /></GraphButton>
        <GraphButton label="Fit the whole graph" onClick={() => fit(false)}><MaximizeIcon /></GraphButton>
      </div>
      <p className="border-t border-border bg-subtle px-3 py-2 text-sm text-muted-foreground">
        Drag to pan, buttons or Ctrl and scroll to zoom. Select an owner to trace its chains.
      </p>
    </div>
    </TooltipProvider>
  );
}

function GraphButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button type="button" variant="outline" size="icon-sm" aria-label={label} onClick={onClick} className="bg-card" />}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="left">{label}</TooltipContent>
    </Tooltip>
  );
}
