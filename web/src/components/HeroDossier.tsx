import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRightIcon } from 'lucide-react';
import { Stamp } from '@/components/Pill';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { heroChain } from '@/content/cases';
import { store } from '@/content/measured';
import { band } from '@/lib/format';
import { cn } from '@/lib/utils';

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const toneOf = (word: string) => (/^(blocked|owned or controlled)$/i.test(word) ? 'blocked' : 'clear');

type Marker = 'listed' | 'company' | 'target';

function Node({ title, meta, marker, last }: { title: string; meta: string; marker: Marker; last?: boolean }) {
  return (
    <li className="relative grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3">
      {last ? null : <span aria-hidden="true" className="absolute top-5 -bottom-1 left-[9.5px] w-px bg-danger/40" />}
      <span
        aria-hidden="true"
        className={cn(
          'relative z-10 mt-1 size-5 rounded-md border-2 bg-card',
          marker === 'listed' && 'rounded-full border-danger',
          marker === 'company' && 'border-danger/60',
          marker === 'target' && 'border-foreground bg-foreground',
        )}
      />
      <div className="min-w-0 pb-1">
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted-foreground">{meta}</p>
      </div>
    </li>
  );
}

function Hop({ lo, hi }: { lo: number; hi: number }) {
  return (
    <li className="relative grid grid-cols-[1.25rem_minmax(0,1fr)] gap-x-3 py-2">
      <span aria-hidden="true" className="absolute inset-y-0 left-[9.5px] w-px bg-danger/40" />
      <span />
      <p className="num text-sm text-muted-foreground">holds <span className="font-medium text-foreground">{band(lo, hi)}</span> of</p>
    </li>
  );
}

export function HeroDossier() {
  const { links } = heroChain;
  const [first] = links;
  if (!first) return null;
  const spoken = links.map((link, index) => `${index ? 'which holds' : `${link.from} holds`} ${band(link.lo, link.hi)} of ${link.to}`).join(', ');
  return (
    <figure aria-label={`Screening memo for ${heroChain.name}`} className="min-w-0">
      <Card className="gap-0 py-0 shadow-xl shadow-foreground/5">
        <CardHeader className="flex items-center justify-between gap-3 border-b py-4">
          <p className="text-sm font-medium">Screening memo</p>
          <p className="num text-sm text-muted-foreground">Register of {store.snapshot}</p>
        </CardHeader>
        <CardContent className="space-y-6 py-6">
          <div>
            <p className="text-xl font-semibold tracking-tight">{heroChain.name}</p>
            <p className="num text-sm text-muted-foreground">Company {heroChain.number}</p>
          </div>
          <ol aria-label={`Ownership chain: ${spoken}. ${first.from} matches an OFAC entry by ${heroChain.matchedBy}.`}>
            <Node marker="listed" title={first.from} meta={`${first.fromKind}, matches an OFAC entry by ${heroChain.matchedBy}`} />
            {links.map((link, index) => (
              <Fragment key={`${link.toNumber}-${index}`}>
                <Hop lo={link.lo} hi={link.hi} />
                {index < links.length - 1
                  ? <Node marker="company" title={link.to} meta={`Company ${link.toNumber}, on no list`} />
                  : <Node marker="target" title={link.to} meta="The company screened, on no list" last />}
              </Fragment>
            ))}
          </ol>
          <Separator />
          <p className="num flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
            <span className="text-muted-foreground">{heroChain.owner}'s share through the chain</span>
            <span className="font-semibold">{band(heroChain.effective.lo, heroChain.effective.hi)}</span>
          </p>
          <dl className="grid grid-cols-2 gap-4 [&>div]:min-w-0">
            <div className="space-y-2">
              <dt className="text-sm text-muted-foreground">United States, OFAC</dt>
              <dd><Stamp tone={toneOf(heroChain.ofac)} size="lg">{capital(heroChain.ofac)}</Stamp></dd>
            </div>
            <div className="space-y-2">
              <dt className="text-sm text-muted-foreground">United Kingdom, OFSI</dt>
              <dd><Stamp tone={toneOf(heroChain.uk)} size="lg">{capital(heroChain.uk)}</Stamp></dd>
            </div>
          </dl>
        </CardContent>
        <CardFooter className="py-1">
          <Link to={`/screen/${heroChain.number}`} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium hover:underline">
            Open the full memo
            <ArrowRightIcon aria-hidden="true" className="size-4" />
          </Link>
        </CardFooter>
      </Card>
    </figure>
  );
}
