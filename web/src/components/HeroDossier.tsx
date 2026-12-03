import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Stamp } from '@/components/Pill';
import { heroChain } from '@/content/cases';
import { store } from '@/content/measured';
import { band } from '@/lib/format';
import { cn } from '@/lib/utils';

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const still = { animationDelay: '0ms', animationDuration: '0ms' };

type Marker = 'person' | 'listed' | 'company' | 'target';
const toneOf = (word: string) => (/^(blocked|owned or controlled)$/i.test(word) ? 'blocked' : 'clear');

function Band({ className }: { className: string }) {
  return <span aria-hidden="true" className={cn('marker-y absolute left-[3px] w-[13px] bg-marker', className)} style={still} />;
}

function Node({ title, meta, marker, tag, marked, band: bandPiece }: { title: string; meta: string; marker: Marker; tag?: ReactNode; marked?: boolean; band?: ReactNode }) {
  return (
    <div className="relative grid grid-cols-[20px_minmax(0,1fr)] gap-x-3">
      {bandPiece}
      <span
        aria-hidden="true"
        className={cn(
          'enter relative z-10 mt-[7px] ml-[4px] size-[12px] border-2',
          marker === 'person' ? 'rounded-full border-foreground bg-card' : 'rounded-[1px]',
          marker === 'listed' && 'rounded-full border-danger bg-card',
          marker === 'company' && 'border-foreground bg-card',
          marker === 'target' && 'border-foreground bg-foreground',
        )}
        style={still}
      />
      <div className="enter min-w-0" style={still}>
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
          <span className="font-bold">
            {!marked ? title : <span className="marker-text marker-sweep" style={still}>{title}</span>}
          </span>
          {tag}
        </p>
        <p className="text-sm text-muted-foreground">{meta}</p>
      </div>
    </div>
  );
}

function Edge({ lo, hi, band: bandPiece }: { lo: number; hi: number; band?: ReactNode }) {
  return (
    <div className="relative grid grid-cols-[20px_minmax(0,1fr)] gap-x-3 py-2.5">
      {bandPiece}
      <span aria-hidden="true" className="draw-y absolute -top-[22px] -bottom-[8px] left-[9.5px] z-[5] w-px bg-foreground" style={still} />
      <span />
      <p className="enter num text-sm text-muted-foreground" style={still}>holds <span className="font-semibold text-foreground">{band(lo, hi)}</span> of</p>
    </div>
  );
}

export function HeroDossier() {
  const [first, second] = heroChain.links;
  if (!first || !second) return null;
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
          <div role="group" aria-label={`Ownership chain: ${first.from} holds ${band(first.lo, first.hi)} of ${first.to}, which holds ${band(second.lo, second.hi)} of ${second.to}. ${first.from} matches an OFAC entry by name and birth month and year, and the path from ${first.from} is marked as the one that blocks the company.`}>
            <Node
              marker="listed"
              title={first.from}
              meta={`${first.fromKind}, matches an OFAC entry by name and birth date`}
              tag={<span className="text-xs font-bold text-danger">OFAC match</span>} marked
              band={<Band className="top-[13px] bottom-0" />}
            />
            <Edge lo={first.lo} hi={first.hi} band={<Band className="inset-y-0" />} />
            <Node
              marker="company"
              title={first.to}
              meta={`Company ${first.toNumber}, on no list`} marked
              band={<Band className="inset-y-0" />}
            />
            <Edge lo={second.lo} hi={second.hi} band={<Band className="inset-y-0" />} />
            <Node
              marker="target"
              title={second.to}
              meta="The company screened" marked
              band={<Band className="top-0 h-[13px]" />}
            />
          </div>
          <p className="enter num flex flex-wrap items-baseline justify-between gap-x-3 border-t border-border pt-3 text-sm" style={still}>
            <span className="text-muted-foreground">{heroChain.owner}'s share through the chain</span>
            <span className="font-bold">{band(heroChain.effective.lo, heroChain.effective.hi)}</span>
          </p>
          <dl className="grid grid-cols-2 gap-3 [&>div]:min-w-0">
            <div className="space-y-1.5">
              <dt className="text-sm text-muted-foreground">United States, OFAC</dt>
              <dd><Stamp tone={toneOf(heroChain.ofac)} size="lg">{capital(heroChain.ofac)}</Stamp></dd>
            </div>
            <div className="space-y-1.5">
              <dt className="text-sm text-muted-foreground">United Kingdom, OFSI</dt>
              <dd><Stamp tone={toneOf(heroChain.uk)} size="lg">{capital(heroChain.uk)}</Stamp></dd>
            </div>
          </dl>
          <Link to={`/screen/${heroChain.number}`} className="link inline-flex min-h-11 items-center text-sm font-semibold">Open the memo</Link>
        </div>
      </div>
    </figure>
  );
}
