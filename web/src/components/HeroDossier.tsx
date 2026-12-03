import { Link } from 'react-router-dom';
import { ArrowRightIcon } from 'lucide-react';
import { Pill } from '@/components/Pill';
import { Stamp } from '@/components/Stamp';
import { StakeBar, StakeScale } from '@/components/StakeBar';
import { heroCase } from '@/content/hero-case';

function parseBand(stake: string) {
  const [low = 0, high = 100] = stake.replace('%', '').split('–').map(Number);
  return { low, high };
}

const STEP = 420;

function Node({ index, title, meta, tag }: { index: number; title: string; meta: string; tag?: React.ReactNode }) {
  return (
    <div className="enter relative flex items-start gap-3" style={{ animationDelay: `${index * STEP}ms` }}>
      <span aria-hidden="true" className="relative z-10 mt-1.5 size-3 shrink-0 rounded-[3px] border-2 border-foreground bg-card" />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold">{title}</span>
          {tag}
        </p>
        <p className="text-sm text-muted-foreground">{meta}</p>
      </div>
    </div>
  );
}

function Edge({ index, stake }: { index: number; stake: string }) {
  const band = parseBand(stake);
  return (
    <div className="relative ml-1.5 border-l-0 py-3 pl-6">
      <svg aria-hidden="true" className="absolute top-0 left-0 h-full w-3 overflow-visible" preserveAspectRatio="none" viewBox="0 0 2 100">
        <path d="M1 0 V100" pathLength={1} className="draw" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" style={{ animationDelay: `${index * STEP + 200}ms` }} />
      </svg>
      <div className="enter" style={{ animationDelay: `${index * STEP + 260}ms` }}>
        <p className="num mb-1 text-sm text-muted-foreground">holds <span className="font-medium text-foreground">{stake}</span></p>
        <StakeBar low={band.low} high={band.high} size="sm" delay={index * STEP + 320} />
      </div>
    </div>
  );
}

export function HeroDossier() {
  const effective = parseBand(heroCase.effective);
  const [person, listed] = heroCase.chain;
  const settle = STEP * 3;
  return (
    <figure className="relative">
      <div className="shadow-float overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex items-center justify-between gap-3 border-b border-border bg-muted/50 px-5 py-3">
          <p className="text-sm font-medium">Screening memo</p>
          <Pill tone="brand" dot className="h-6 px-2.5 text-xs">Register of 1 Dec 2026</Pill>
        </div>
        <div className="space-y-5 p-5">
          <div>
            <p className="font-heading text-xl font-semibold">{heroCase.name}</p>
            <p className="num font-mono text-sm text-muted-foreground">Company {heroCase.number}</p>
          </div>
          {person && listed ? (
            <div aria-label="Ownership chain, owner first" role="group">
              <Node index={0} title={person.name} meta={person.note} tag={<Pill className="h-6 px-2.5 text-xs">{person.kind}</Pill>} />
              <Edge index={0} stake={person.stake} />
              <Node index={1} title={listed.name} meta="Company" tag={<Pill tone="blocked" className="h-6 px-2.5 text-xs">On the OFAC list</Pill>} />
              <Edge index={1} stake={listed.stake} />
              <Node index={2} title={heroCase.name} meta="The company screened" />
            </div>
          ) : null}
          <div className="enter rounded-xl border border-border p-4" style={{ animationDelay: `${settle - 200}ms` }}>
            <StakeScale className="mb-1" />
            <StakeBar low={effective.low} high={effective.high} size="md" delay={settle - 100} />
            <p className="num mt-2 flex flex-wrap justify-between gap-x-3 text-sm">
              <span className="text-muted-foreground">Mr Said's share through the chain</span>
              <span className="font-semibold">{heroCase.effective}</span>
            </p>
          </div>
          <dl className="grid gap-3 sm:grid-cols-2">
            <div className="enter space-y-1.5" style={{ animationDelay: `${settle + 200}ms` }}>
              <dt className="text-sm text-muted-foreground">United States, OFAC</dt>
              <dd><Stamp tone="blocked" size="lg">{heroCase.ofac.word}</Stamp></dd>
            </div>
            <div className="enter space-y-1.5" style={{ animationDelay: `${settle + 380}ms` }}>
              <dt className="text-sm text-muted-foreground">United Kingdom, OFSI</dt>
              <dd><Stamp tone="clear" size="lg">{heroCase.uk.word}</Stamp></dd>
            </div>
          </dl>
          <Link to={`/screen/${heroCase.number}`} className="group inline-flex min-h-11 items-center gap-1.5 text-sm font-medium">
            Open the full memo
            <ArrowRightIcon aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </div>
      </div>
      <figcaption className="mt-4 text-sm text-muted-foreground">A real memo from the 1 December 2026 register. The Willett Hotel holds 75–100% of Robinbest and is on the OFAC list, so the 50% rule blocks Robinbest. No single UK-designated person holds more than 50% or controls it.</figcaption>
    </figure>
  );
}
