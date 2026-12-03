import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Stamp } from '@/components/Pill';
import { heroChain } from '@/content/cases';
import { store } from '@/content/measured';
import { band } from '@/lib/format';
import { cn } from '@/lib/utils';

const STEP = 260;
const MARK = STEP * 5;
const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const at = (ms: number) => ({ animationDelay: `${ms}ms` });

type Marker = 'person' | 'listed' | 'target';

function Band({ delay, className }: { delay: number; className: string }) {
  return <span aria-hidden="true" className={cn('marker-y absolute left-[3px] w-[13px] bg-marker', className)} style={at(delay)} />;
}

function Node({ delay, title, meta, marker, tag, marked, band: bandPiece }: { delay: number; title: string; meta: string; marker: Marker; tag?: ReactNode; marked?: number; band?: ReactNode }) {
  return (
    <div className="relative grid grid-cols-[20px_minmax(0,1fr)] gap-x-3">
      {bandPiece}
      <span
        aria-hidden="true"
        className={cn(
          'enter relative z-10 mt-[7px] ml-[4px] size-[12px] border-2',
          marker === 'person' ? 'rounded-full border-foreground bg-card' : 'rounded-[1px]',
          marker === 'listed' && 'border-danger bg-card',
          marker === 'target' && 'border-foreground bg-foreground',
        )}
        style={at(delay)}
      />
      <div className="enter min-w-0" style={at(delay)}>
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="font-bold">
            {marked === undefined ? title : <span className="marker-text marker-sweep" style={at(marked)}>{title}</span>}
          </span>
          {tag}
        </p>
        <p className="text-sm text-muted-foreground">{meta}</p>
      </div>
    </div>
  );
}

function Edge({ delay, lo, hi, band: bandPiece }: { delay: number; lo: number; hi: number; band?: ReactNode }) {
  return (
    <div className="relative grid grid-cols-[20px_minmax(0,1fr)] gap-x-3 py-2.5">
      {bandPiece}
      <span aria-hidden="true" className="draw-y absolute -top-[22px] -bottom-[8px] left-[9.5px] z-[5] w-px bg-foreground" style={at(delay)} />
      <span />
      <p className="enter num text-sm text-muted-foreground" style={at(delay + 120)}>holds <span className="font-semibold text-foreground">{band(lo, hi)}</span> of</p>
    </div>
  );
}

export function HeroDossier() {
  const [first, second] = heroChain.links;
  if (!first || !second) return null;
  const settle = MARK + 600;
  return (
    <figure className="relative" aria-label={`Screening memo for ${heroChain.name}`}>
      <div className="shadow-memo rounded-md border border-border bg-card">
        <div className="flex items-baseline justify-between gap-3 border-b border-foreground px-5 py-3">
          <p className="text-sm font-bold">Screening memo</p>
          <p className="num text-sm text-muted-foreground">Register of {store.snapshot}</p>
        </div>
        <div className="space-y-5 p-5">
          <div>
            <p className="text-xl font-bold tracking-[-0.01em]">{heroChain.name}</p>
            <p className="num text-sm text-muted-foreground">Company {heroChain.number}</p>
          </div>
          <div role="group" aria-label={`Ownership chain: ${first.from} holds ${band(first.lo, first.hi)} of ${first.to}, which holds ${band(second.lo, second.hi)} of ${second.to}. The path from ${first.to} is marked as the one that blocks the company.`}>
            <Node delay={0} marker="person" title={first.from} meta={first.fromKind} />
            <Edge delay={STEP} lo={first.lo} hi={first.hi} />
            <Node
              delay={STEP * 2}
              marker="listed"
              title={first.to}
              meta={`Company ${first.toNumber}`}
              tag={<span className="text-xs font-bold text-danger">OFAC listed</span>}
              marked={MARK + 420}
              band={<Band delay={MARK} className="top-[13px] bottom-0" />}
            />
            <Edge delay={STEP * 3} lo={second.lo} hi={second.hi} band={<Band delay={MARK + 120} className="inset-y-0" />} />
            <Node
              delay={STEP * 4}
              marker="target"
              title={second.to}
              meta="The company screened"
              marked={MARK + 600}
              band={<Band delay={MARK + 260} className="top-0 h-[13px]" />}
            />
          </div>
          <p className="enter num flex flex-wrap items-baseline justify-between gap-x-3 border-t border-border pt-3 text-sm" style={at(settle)}>
            <span className="text-muted-foreground">Held through the marked path</span>
            <span className="font-bold">{band(second.lo, second.hi)}</span>
          </p>
          <dl className="grid grid-cols-2 gap-3 [&>div]:min-w-0">
            <div className="space-y-1.5">
              <dt className="text-sm text-muted-foreground">United States, OFAC</dt>
              <dd><Stamp tone="blocked" size="lg" animate className="motion-safe:[animation-delay:1950ms]">{capital(heroChain.ofac)}</Stamp></dd>
            </div>
            <div className="space-y-1.5">
              <dt className="text-sm text-muted-foreground">United Kingdom, OFSI</dt>
              <dd><Stamp tone="clear" size="lg" animate className="motion-safe:[animation-delay:2050ms]">{capital(heroChain.uk)}</Stamp></dd>
            </div>
          </dl>
          <Link to={`/screen/${heroChain.number}`} className="link inline-flex min-h-11 items-center text-sm font-semibold">Open the memo</Link>
        </div>
      </div>
    </figure>
  );
}
