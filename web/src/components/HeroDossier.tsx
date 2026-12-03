import { Link } from 'react-router-dom';
import { ArrowRightIcon } from 'lucide-react';
import { Stamp } from '@/components/Pill';
import { StakeBar, StakeScale } from '@/components/StakeBar';
import { heroChain } from '@/content/cases';
import { store } from '@/content/measured';
import { band } from '@/lib/format';
import { cn } from '@/lib/utils';

const STEP = 320;
const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const at = (ms: number) => ({ animationDelay: `${ms}ms` });

type Marker = 'person' | 'listed' | 'target' | 'company';

function Node({ delay, title, meta, marker, tag }: { delay: number; title: string; meta: string; marker: Marker; tag?: React.ReactNode }) {
  return (
    <div className="enter relative flex items-start gap-3" style={at(delay)}>
      <span
        aria-hidden="true"
        className={cn(
          'relative z-10 mt-[7px] size-[11px] shrink-0 border-[1.5px]',
          marker === 'person' ? 'rounded-full border-foreground bg-card' : 'rounded-[2px]',
          marker === 'listed' && 'border-danger bg-danger-soft',
          marker === 'target' && 'border-foreground bg-foreground',
          marker === 'company' && 'border-foreground bg-card',
        )}
      />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="font-semibold">{title}</span>
          {tag}
        </p>
        <p className="text-sm text-muted-foreground">{meta}</p>
      </div>
    </div>
  );
}

function Edge({ delay, lo, hi }: { delay: number; lo: number; hi: number }) {
  return (
    <div className="relative py-3 pl-[26px]">
      <span aria-hidden="true" className="absolute -top-[26px] -bottom-[7px] left-[5px] w-px bg-border" />
      <span aria-hidden="true" className="draw-y absolute -top-[26px] -bottom-[7px] left-[5px] w-px bg-foreground" style={at(delay)} />
      <div className="enter" style={at(delay + 160)}>
        <p className="num mb-1.5 text-sm text-muted-foreground">holds <span className="font-medium text-foreground">{band(lo, hi)}</span> of</p>
        <StakeBar low={lo} high={hi} size="sm" delay={delay + 220} />
      </div>
    </div>
  );
}

export function HeroDossier() {
  const [first, second] = heroChain.links;
  if (!first || !second) return null;
  const settle = STEP * 4;
  const owner = heroChain.owner;
  return (
    <figure className="relative">
      <div className="shadow-soft overflow-hidden rounded-lg border border-border bg-card">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-3">
          <p className="text-sm font-medium">Screening memo</p>
          <p className="num text-sm text-muted-foreground">Register of {store.snapshot}</p>
        </div>
        <div className="space-y-5 p-5">
          <div>
            <p className="font-heading text-xl font-semibold tracking-[-0.012em]">{heroChain.name}</p>
            <p className="num font-mono text-sm text-muted-foreground">Company {heroChain.number}</p>
          </div>
          <div aria-label={`Ownership chain: ${first.from} holds ${band(first.lo, first.hi)} of ${first.to}, which holds ${band(second.lo, second.hi)} of ${second.to}`} role="group">
            <Node delay={0} marker={first.fromKind === 'Person' ? 'person' : 'company'} title={first.from} meta={first.fromKind} />
            <Edge delay={STEP} lo={first.lo} hi={first.hi} />
            <Node delay={STEP * 2} marker="listed" title={first.to} meta={`Company ${first.toNumber}`} tag={<span className="text-xs font-semibold text-danger">OFAC listed</span>} />
            <Edge delay={STEP * 3} lo={second.lo} hi={second.hi} />
            <Node delay={settle} marker="target" title={second.to} meta="The company screened" />
          </div>
          <div className="enter rounded-md border border-border p-4" style={at(settle + 200)}>
            <StakeScale className="mb-1" />
            <StakeBar low={heroChain.effective.lo} high={heroChain.effective.hi} size="md" delay={settle + 260} />
            <p className="num mt-2 flex flex-wrap justify-between gap-x-3 text-sm">
              <span className="text-muted-foreground">{owner}'s share through the chain</span>
              <span className="font-semibold">{band(heroChain.effective.lo, heroChain.effective.hi)}</span>
            </p>
          </div>
          <dl className="enter grid gap-3 sm:grid-cols-2" style={at(settle + 360)}>
            <div className="space-y-1.5">
              <dt className="text-sm text-muted-foreground">United States, OFAC</dt>
              <dd><Stamp tone="blocked" size="lg">{capital(heroChain.ofac)}</Stamp></dd>
            </div>
            <div className="space-y-1.5">
              <dt className="text-sm text-muted-foreground">United Kingdom, OFSI</dt>
              <dd><Stamp tone="clear" size="lg">{capital(heroChain.uk)}</Stamp></dd>
            </div>
          </dl>
          <Link to={`/screen/${heroChain.number}`} className="group inline-flex min-h-11 items-center gap-1.5 text-sm font-medium">
            Open the full memo
            <ArrowRightIcon aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>
      <figcaption className="mt-4 text-sm text-muted-foreground">
        A real memo from the {store.snapshot} register. {first.to} holds {band(second.lo, second.hi)} of {second.to} and is on the OFAC list, so the 50% rule blocks {second.to}. No UK-designated party holds more than 50% of it or controls it.
      </figcaption>
    </figure>
  );
}
