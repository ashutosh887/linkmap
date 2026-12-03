import { Pill } from '@/components/Pill';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import type { Listing, Memo } from '@/engine/types';
import { EU_RULE, EU_RULE_URL, OFAC_RULE, OFAC_RULE_URL, UK_RULE, UK_RULE_URL, UN_RULE, UN_RULE_URL } from '@/engine/verdicts';
import { cn } from '@/lib/utils';
import { IncompleteNotice } from './IncompleteNotice';
import { MemoSection } from './MemoSection';
import { leadNotes, listingText } from './helpers';
import { type Ruling, type Rulings } from './rulingModel';

const STAMP = {
  blocked: 'border-danger text-danger',
  possible: 'border-caution text-caution',
  ok: 'border-success text-success',
} as const;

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
  return (
    <div
      data-verdict={!ruling.loaded ? 'not-loaded' : unfinished ? 'incomplete' : description.status}
      className="flex h-full flex-col gap-3 border-t border-foreground pt-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="text-base font-bold">{title}</h4>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
        {unfinished ? <Pill size="sm" tone="possible">INCOMPLETE</Pill> : !ruling.loaded ? <Pill size="sm">Not loaded</Pill> : null}
      </div>
      <div
        data-testid={`regime-${regime}`}
        data-values={JSON.stringify(description.values)}
        className="flex flex-1 flex-col gap-3"
      >
        <p
          data-testid={`ruling-${regime}`}
          className={cn(
            'ruling-word w-fit max-w-full rounded-[3px] border-2 px-2.5 py-1 text-xl leading-tight font-bold tracking-[-0.01em] text-balance sm:text-2xl',
            !ruling.loaded ? 'border-border-strong text-muted-foreground' : unfinished ? 'border-caution text-foreground' : STAMP[description.status],
          )}
        >
          {word}
        </p>
        <p className="text-base leading-relaxed">{description.headline}</p>
        {ruling.caveat ? <p className="text-sm font-semibold">{ruling.caveat}</p> : null}
        {directNote ? <p className="text-sm text-muted-foreground">{directNote}</p> : null}
        {description.blockers.length ? (
          <ul data-testid="blockers" className="blockers space-y-3 border-t border-border pt-3 text-sm">
            {description.blockers.map((blocker) => (
              <li key={blocker.line} data-values={JSON.stringify(blocker.values)}>
                {blocker.line}
                {blocker.paths.length ? (
                  <ul data-testid="paths" className="paths mt-1.5 space-y-1 border-l-[3px] border-marker pl-3 text-sm text-muted-foreground">
                    {blocker.paths.map((path) => <li key={path}>{path}</li>)}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {ruling.loaded ? (
          <a href="#cypher" className="link mt-auto inline-flex min-h-11 items-center pt-1 text-sm">Show the query</a>
        ) : null}
      </div>
      <Accordion>
        <AccordionItem value="rule" className="border-0 border-t border-border">
          <AccordionTrigger className="py-3 font-sans text-sm">The rule</AccordionTrigger>
          <AccordionContent className="text-sm leading-relaxed text-muted-foreground">
            <p>{rule}</p>
            <a href={ruleUrl} className="link mt-2 inline-flex min-h-11 items-center">Read the official text</a>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </div>
  );
}

const directNote = (listings: Listing[], prefix: string) =>
  listings.length ? `${prefix}: ${listings.map(listingText).join('; ')}.` : null;

export function RulingSection({ memo, rulings }: { memo: Memo; rulings: Rulings }) {
  const notes = leadNotes(memo);
  return (
    <MemoSection id="ruling" title="Ruling" divider={false}>
      <p className="max-w-[64ch] text-lg leading-snug font-semibold">{rulings.summary}</p>
      <p className="mt-2 max-w-[64ch] text-sm text-muted-foreground">
        The same ownership graph under the US, UK and EU tests. They can disagree, and each ruling lists its own paths.
      </p>
      <div className="mt-6 grid items-stretch gap-x-8 gap-y-8 md:grid-cols-2">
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
