import { ExternalLinkIcon } from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import type { Memo } from '@/engine/types';
import { OFAC_RULE, OFAC_RULE_URL, UK_RULE, UK_RULE_URL } from '@/engine/verdicts';
import { cn } from '@/lib/utils';
import { IncompleteNotice } from './IncompleteNotice';
import { leadNotes, listingText } from './helpers';
import { toneOf, type Ruling, type Rulings } from './rulingModel';
import type { Listing } from '@/engine/types';

const BORDER = { blocked: 'border-l-stamp', possible: 'border-l-review', ok: 'border-l-clear' } as const;
const WORD = { blocked: 'text-stamp', possible: 'text-review', ok: 'text-clear' } as const;

interface PanelProps {
  regime: 'ofac' | 'uk';
  title: string;
  subtitle: string;
  ruling: Ruling;
  rule: string;
  ruleUrl: string;
  directNote: string | null;
}

function RegimePanel({ regime, title, subtitle, ruling, rule, ruleUrl, directNote }: PanelProps) {
  const { description, word } = ruling;
  return (
    <div
      data-testid={`regime-${regime}`}
      data-values={JSON.stringify(description.values)}
      className={cn('flex flex-col gap-3 rounded-md border border-rule border-l-[6px] bg-sheet p-5', BORDER[description.status])}
    >
      <h4 className="font-heading text-lg leading-tight">
        {title}
        <span className="block font-sans text-sm font-normal text-ink-soft">{subtitle}</span>
      </h4>
      <p data-testid={`ruling-${regime}`} className={cn('ruling-word font-heading text-3xl leading-none font-semibold', WORD[description.status])}>{word}</p>
      <p className="text-[0.95rem] leading-relaxed">{description.headline}</p>
      {directNote ? <p className="text-sm text-ink-soft">{directNote}</p> : null}
      {description.blockers.length ? (
        <ul data-testid="blockers" className="blockers space-y-3 border-t border-rule pt-3 text-sm">
          {description.blockers.map((blocker) => (
            <li key={blocker.line} data-values={JSON.stringify(blocker.values)}>
              {blocker.line}
              {blocker.paths.length ? (
                <ul data-testid="paths" className="paths mt-1.5 space-y-1 border-l-2 border-rule pl-3 text-[0.82rem] text-ink-soft">
                  {blocker.paths.map((path) => <li key={path}>{path}</li>)}
                </ul>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      <Accordion className="mt-auto border-t border-rule pt-1">
        <AccordionItem value="rule" className="border-0">
          <AccordionTrigger className="py-2 text-sm text-teal">The rule</AccordionTrigger>
          <AccordionContent className="text-sm leading-relaxed text-ink-soft">
            <p>{rule}</p>
            <a href={ruleUrl} className="mt-2 inline-flex items-center gap-1 text-teal">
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
    <section aria-labelledby="ruling-title" id="ruling" className="scroll-mt-20">
      <h3 id="ruling-title" className="font-heading text-2xl">{rulings.summary}</h3>
      <p className="mt-1 max-w-prose text-sm text-ink-soft">
        The same ownership graph under the US and the UK test. They can disagree, and each ruling lists its own paths.
      </p>
      <div className="mt-4">
        <IncompleteNotice incomplete={memo.incomplete} />
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <RegimePanel regime="ofac" title="OFAC" subtitle="United States, 50 Percent Rule" ruling={rulings.ofac} rule={OFAC_RULE} ruleUrl={OFAC_RULE_URL} directNote={directNote(memo.directListings, 'Listed directly')} />
        <RegimePanel regime="uk" title="UK" subtitle="OFSI, owned or controlled" ruling={rulings.uk} rule={UK_RULE} ruleUrl={UK_RULE_URL} directNote={directNote(memo.directUkListings, 'Designated directly')} />
      </div>
      {notes.length ? <p className="mt-3 text-sm text-ink-soft">{notes.join(' ')}</p> : null}
    </section>
  );
}

export { toneOf };
