import { schemaCounts } from '@/content';
import { formatCount } from '@/lib/format';

const countOf = (name: string) => {
  const entry = schemaCounts.find((item) => item.name === name);
  return entry ? formatCount(entry.count) : '';
};

type NodeProps = { x: number; y: number; w: number; h: number; name: string; tone: 'person' | 'company' | 'listed' | 'flag' | 'names' };

const TONES: Record<NodeProps['tone'], { box: string; text: string; sub: string }> = {
  person: { box: 'fill-card stroke-border-strong', text: 'fill-foreground', sub: 'fill-muted-foreground' },
  company: { box: 'fill-primary/5 stroke-primary', text: 'fill-foreground', sub: 'fill-muted-foreground' },
  listed: { box: 'fill-danger-soft stroke-danger/60', text: 'fill-danger', sub: 'fill-danger' },
  flag: { box: 'fill-caution-soft stroke-caution/60', text: 'fill-caution', sub: 'fill-caution' },
  names: { box: 'fill-card stroke-border-strong', text: 'fill-foreground', sub: 'fill-muted-foreground' },
};

function Node({ x, y, w, h, name, tone }: NodeProps) {
  const style = TONES[tone];
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={10} strokeWidth={1.25} strokeDasharray={tone === 'names' ? '5 4' : undefined} className={style.box} />
      <text x={x + w / 2} y={y + h / 2 - 3} textAnchor="middle" className={`${style.text} font-heading`} fontSize={17} fontWeight={600}>{name}</text>
      <text x={x + w / 2} y={y + h / 2 + 16} textAnchor="middle" className={`${style.sub} num`} fontSize={14}>{countOf(name)}</text>
    </g>
  );
}

const Label = ({ x, y, children, anchor = 'middle' }: { x: number; y: number; children: string; anchor?: 'start' | 'middle' | 'end' }) => (
  <text x={x} y={y} textAnchor={anchor} fontSize={12.5} className="fill-muted-foreground font-mono" stroke="var(--card)" strokeWidth={4} paintOrder="stroke">{children}</text>
);

export function SchemaDiagram() {
  return (
    <figure className="min-w-0">
      <div role="region" aria-label="Graph schema diagram, scrolls sideways on small screens" tabIndex={0} className="overflow-x-auto rounded-xl border bg-[radial-gradient(var(--border)_1px,transparent_1px)] [background-size:16px_16px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        <svg viewBox="0 0 760 410" role="img" aria-labelledby="schema-diagram-title schema-diagram-desc" className="mx-auto block h-auto w-full min-w-[640px] max-w-[860px] text-foreground">
          <title id="schema-diagram-title">Graph schema of the LinkMap store</title>
          <desc id="schema-diagram-desc">A Person points to a Company with OWNS, CONTROLS and OWNED relationships. A Company points to another Company with OWNS. A Company points to a Flag with HAS_FLAG, to a Sanctioned entry with LISTED_AS and to a UKDesignated entry with UK_LISTED_AS. A Person can carry the same two listing relationships. ListedName nodes hold name vectors for search and have no relationship.</desc>
          <defs>
            <marker id="schema-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
              <path d="M0 0 L10 5 L0 10 z" fill="currentColor" />
            </marker>
          </defs>
          <g stroke="currentColor" strokeWidth={1.25} fill="none" markerEnd="url(#schema-arrow)" className="text-muted-foreground">
            <line x1={130} y1={166} x2={278} y2={166} />
            <line x1={130} y1={188} x2={278} y2={188} />
            <line x1={130} y1={210} x2={278} y2={210} strokeDasharray="5 4" />
            <path d="M 330 140 C 330 84, 410 84, 410 138" />
            <line x1={360} y1={232} x2={360} y2={318} />
            <line x1={440} y1={158} x2={598} y2={84} className="text-danger" />
            <line x1={440} y1={188} x2={598} y2={188} className="text-danger" />
          </g>
          <Label x={204} y={160}>OWNS</Label>
          <Label x={204} y={182}>CONTROLS</Label>
          <Label x={204} y={204}>OWNED (ceased)</Label>
          <Label x={370} y={74}>OWNS</Label>
          <Label x={370} y={282} anchor="start">HAS_FLAG</Label>
          <Label x={520} y={112}>LISTED_AS</Label>
          <Label x={520} y={178}>UK_LISTED_AS</Label>
          <Node x={10} y={150} w={120} h={70} name="Person" tone="person" />
          <Node x={280} y={140} w={160} h={92} name="Company" tone="company" />
          <Node x={280} y={320} w={160} h={64} name="Flag" tone="flag" />
          <Node x={600} y={40} w={150} h={64} name="Sanctioned" tone="listed" />
          <Node x={600} y={156} w={150} h={64} name="UKDesignated" tone="listed" />
          <Node x={600} y={310} w={150} h={64} name="ListedName" tone="names" />
        </svg>
      </div>
      <figcaption className="mt-2 max-w-3xl text-sm text-muted-foreground">
        Node counts come from the store itself. A Person can also carry LISTED_AS and UK_LISTED_AS. ListedName holds a 128-dimension vector per listed name for vector SEARCH, and has no edge.
      </figcaption>
    </figure>
  );
}
