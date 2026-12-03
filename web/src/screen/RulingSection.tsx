import { ExternalLinkIcon } from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import type { Listing, Memo } from '@/engine/types';
import { OFAC_RULE, OFAC_RULE_URL, UK_RULE, UK_RULE_URL } from '@/engine/verdicts';
import { cn } from '@/lib/utils';
import { IncompleteNotice } from './IncompleteNotice';
import { MemoSection } from './MemoSection';
import { leadNotes, listingText } from './helpers';
import type { Ruling, Rulings } from './rulingModel';

const BAR = { blocked: 'border-t-stamp', possible: 'border-t-review', ok: 'border-t-clear' } as const;
const WORD = { blocked: 'text-stamp', possible: 'text-review', ok: 'text-clear' } as const;

interface CellProps {
  regime: 'ofac' | 'uk';
  title: string;
  subtitle: string;
  ruling: Ruling;
  rule: string;
  ruleUrl: string;
  directNote: string | null;
}

function RegimeCell({ regime, title, subtitle, ruling, rule, ruleUrl, directNote }: CellProps) {
  const { description, word } = ruling;
  return (
    <div
      data-testid={`regime-${regime}`}
      data-values={JSON.stringify(description.values)}
      className={cn('flex flex-col gap-3 border-t-[3px] py-5 md:px-6 md:first:pl-0 md:last:pr-0', BAR[description.status])}
    >
      <h4 className="text-sm text-ink-soft">
        <span className="font-medium text-ink">{title}</span>, {subtitle}
      </h4>
      <p data-testid={`ruling-${regime}`} className={cn('ruling-word font-heading text-2xl leading-tight font-medium sm:text-3xl', WORD[description.status])}>{word}</p>
      <p className="text-[0.95rem] leading-relaxed">{description.headline}</p>
      {ruling.caveat ? <p className="text-sm font-medium text-review">{ruling.caveat}</p> : null}
      {directNote ? <p className="text-sm text-ink-soft">{directNote}</p> : null}
      {description.blockers.length ? (
        <ul data-testid="blockers" className="blockers space-y-3 border-t border-rule pt-3 text-sm">
          {description.blockers.map((blocker) => (
            <li key={blocker.line} data-values={JSON.stringify(blocker.values)}>
              {blocker.line}
              {blocker.paths.length ? (
                <ul data-testid="paths" className="paths mt-1.5 space-y-1 border-l border-rule pl-3 text-[0.82rem] text-ink-soft">
                  {blocker.paths.map((path) => <li key={path}>{path}</li>)}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <Accordion className="mt-auto border-t border-rule">
        <AccordionItem value="rule" className="border-0">
          <AccordionTrigger className="py-3 font-sans text-sm text-teal">The rule</AccordionTrigger>
          <AccordionContent className="text-sm leading-relaxed text-ink-soft">
            <p>{rule}</p>
            <a href={ruleUrl} className="link mt-2 inline-flex min-h-11 items-center gap-1">
              Official text <ExternalLinkIcon className="size-3.5" />
            </a>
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
    <MemoSection id="ruling" title="Ruling">
      <p className="max-w-prose font-heading text-xl leading-snug">{rulings.summary}</p>
      <p className="mt-2 max-w-prose text-sm text-ink-soft">
        The same ownership graph under the US and the UK test. They can disagree, and each ruling lists its own paths.
      </p>
      <div className="mt-4 grid divide-rule md:grid-cols-2 md:divide-x">
        <RegimeCell regime="ofac" title="OFAC" subtitle="United States, 50 Percent Rule" ruling={rulings.ofac} rule={OFAC_RULE} ruleUrl={OFAC_RULE_URL} directNote={directNote(memo.directListings, 'Listed directly')} />
        <RegimeCell regime="uk" title="UK" subtitle="OFSI, owned or controlled" ruling={rulings.uk} rule={UK_RULE} ruleUrl={UK_RULE_URL} directNote={directNote(memo.directUkListings, 'Designated directly')} />
      </div>
      <div className="mt-5">
        <IncompleteNotice incomplete={memo.incomplete} />
      </div>
      {notes.length ? <p className="mt-3 text-sm text-ink-soft">{notes.join(' ')}</p> : null}
    </MemoSection>
  );
}
