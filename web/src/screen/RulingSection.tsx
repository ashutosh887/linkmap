import { Pill } from '@/components/Pill';
import { CircleCheckIcon, CircleDashedIcon, CodeIcon, ExternalLinkIcon, OctagonXIcon, TriangleAlertIcon } from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import type { Listing, Memo } from '@/engine/types';
import { EU_RULE, EU_RULE_URL, OFAC_RULE, OFAC_RULE_URL, UK_RULE, UK_RULE_URL, UN_RULE, UN_RULE_URL } from '@/engine/verdicts';
import { cn } from '@/lib/utils';
import { IncompleteNotice } from './IncompleteNotice';
import { MemoSection } from './MemoSection';
import { leadNotes, listingText } from './helpers';
import { type Ruling, type Rulings } from './rulingModel';

const TINT = {
  blocked: 'border-danger/40 bg-danger-soft/60',
  possible: 'border-caution/40 bg-caution-soft/60',
  ok: 'border-success/40 bg-success-soft/60',
} as const;
const WORD = { blocked: 'text-danger', possible: 'text-caution', ok: 'text-success' } as const;
const ICON = { blocked: OctagonXIcon, possible: TriangleAlertIcon, ok: CircleCheckIcon } as const;

interface CellProps {
  regime: 'ofac' | 'uk' | 'eu' | 'un';
  title: string;
  subtitle: string;
  ruling: Ruling;
  rule: string;
  ruleUrl: string;
  directNote: string | null;
}

function RegimeCell({ regime, title, subtitle, ruling, rule, ruleUrl, directNote }: CellProps) {
  const { description, word } = ruling;
  const unfinished = ruling.caveat !== null;
  const muted = unfinished || !ruling.loaded;
  const Icon = ruling.loaded ? ICON[description.status] : CircleDashedIcon;
  return (
    <Card
      data-verdict={!ruling.loaded ? 'not-loaded' : unfinished ? 'incomplete' : description.status}
      className={cn('h-full gap-4 rounded-lg border shadow-none', muted ? 'border-border bg-card' : TINT[description.status])}
    >
      <CardHeader>
        <CardTitle className="text-base">
          <h4>{title}</h4>
        </CardTitle>
        <CardDescription>{subtitle}</CardDescription>
        {unfinished ? <CardAction><Pill size="sm" tone="possible">INCOMPLETE</Pill></CardAction> : !ruling.loaded ? <CardAction><Pill size="sm">Not loaded</Pill></CardAction> : null}
      </CardHeader>
      <CardContent
        data-testid={`regime-${regime}`}
        data-values={JSON.stringify(description.values)}
        className="flex flex-1 flex-col gap-3"
      >
        <p
          data-testid={`ruling-${regime}`}
          className={cn(
            'ruling-word flex items-start gap-2 font-heading leading-tight font-semibold tracking-tight text-balance',
            'text-xl sm:text-2xl',
            !ruling.loaded ? 'text-muted-foreground' : unfinished ? 'text-foreground' : WORD[description.status],
          )}
        >
          <Icon aria-hidden="true" className="mt-1 size-[0.8em] shrink-0" />
          <span>{word}</span>
        </p>
        <p className="text-base leading-relaxed">{description.headline}</p>
        {ruling.caveat ? <p className="text-sm font-medium">{ruling.caveat}</p> : null}
        {directNote ? <p className="text-sm text-muted-foreground">{directNote}</p> : null}
        {description.blockers.length ? (
          <ul data-testid="blockers" className="blockers space-y-3 border-t border-border pt-4 text-sm">
            {description.blockers.map((blocker) => (
              <li key={blocker.line} data-values={JSON.stringify(blocker.values)}>
                {blocker.line}
                {blocker.paths.length ? (
                  <ul data-testid="paths" className="paths mt-1.5 space-y-1 border-l-2 border-border pl-3 text-sm text-muted-foreground">
                    {blocker.paths.map((path) => <li key={path}>{path}</li>)}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {ruling.loaded ? (
          <a href="#cypher" className="link mt-auto inline-flex min-h-11 items-center gap-1 pt-1 text-sm">
            <CodeIcon className="size-3.5" /> Show query
          </a>
        ) : null}
      </CardContent>
      <CardFooter className="flex-col items-stretch bg-transparent py-0">
        <Accordion>
          <AccordionItem value="rule" className="border-0">
            <AccordionTrigger className="py-3 font-sans text-sm">The rule</AccordionTrigger>
            <AccordionContent className="text-sm leading-relaxed text-muted-foreground">
              <p>{rule}</p>
              <a href={ruleUrl} className="link mt-2 inline-flex min-h-11 items-center gap-1">
                Official text <ExternalLinkIcon className="size-3.5" />
              </a>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </CardFooter>
    </Card>
  );
}

const directNote = (listings: Listing[], prefix: string) =>
  listings.length ? `${prefix}: ${listings.map(listingText).join('; ')}.` : null;

export function RulingSection({ memo, rulings }: { memo: Memo; rulings: Rulings }) {
  const notes = leadNotes(memo);
  return (
    <MemoSection id="ruling" title="Ruling" divider={false}>
      <p className="max-w-[64ch] font-heading text-lg leading-snug font-medium">{rulings.summary}</p>
      <p className="mt-2 max-w-[64ch] text-sm text-muted-foreground">
        The same ownership graph under the US, UK and EU tests. They can disagree, and each ruling lists its own paths.
      </p>
      <div className="mt-6 grid items-stretch gap-4 md:grid-cols-2 md:gap-5">
        <RegimeCell regime="ofac" title="OFAC" subtitle="United States, 50 Percent Rule" ruling={rulings.ofac} rule={OFAC_RULE} ruleUrl={OFAC_RULE_URL} directNote={directNote(memo.directListings, 'Listed directly')} />
        <RegimeCell regime="uk" title="UK" subtitle="OFSI, owned or controlled" ruling={rulings.uk} rule={UK_RULE} ruleUrl={UK_RULE_URL} directNote={directNote(memo.directUkListings, 'Designated directly')} />
        <RegimeCell regime="eu" title="EU" subtitle="Council, owned or controlled" ruling={rulings.eu} rule={EU_RULE} ruleUrl={EU_RULE_URL} directNote={null} />
        <RegimeCell regime="un" title="UN" subtitle="Security Council list" ruling={rulings.un} rule={UN_RULE} ruleUrl={UN_RULE_URL} directNote={null} />
      </div>
      <div className="mt-6">
        <IncompleteNotice incomplete={memo.incomplete} />
      </div>
      {notes.length ? <p className="mt-3 text-sm text-muted-foreground">{notes.join(' ')}</p> : null}
    </MemoSection>
  );
}
