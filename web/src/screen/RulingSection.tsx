import { ExternalLinkIcon } from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import type { Listing, Memo } from '@/engine/types';
import { OFAC_RULE, OFAC_RULE_URL, UK_RULE, UK_RULE_URL } from '@/engine/verdicts';
import { cn } from '@/lib/utils';
import { IncompleteNotice } from './IncompleteNotice';
import { MemoSection } from './MemoSection';
import { leadNotes, listingText } from './helpers';
import { type Ruling, type Rulings } from './rulingModel';

const TINT = {
  blocked: 'bg-danger-soft/60 ring-danger/25',
  possible: 'bg-caution-soft/60 ring-caution/25',
  ok: 'bg-success-soft/60 ring-success/25',
} as const;
const WORD = { blocked: 'text-danger', possible: 'text-caution', ok: 'text-success' } as const;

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
    <Card className={cn('gap-4 shadow-none', TINT[description.status])}>
      <CardHeader>
        <CardTitle className="text-base">
          <h4>{title}</h4>
        </CardTitle>
        <CardDescription>{subtitle}</CardDescription>
      </CardHeader>
      <CardContent
        data-testid={`regime-${regime}`}
        data-values={JSON.stringify(description.values)}
        className="flex flex-1 flex-col gap-3"
      >
        <p data-testid={`ruling-${regime}`} className={cn('ruling-word font-heading text-3xl leading-tight font-semibold tracking-tight', WORD[description.status])}>{word}</p>
        <p className="text-[0.95rem] leading-relaxed">{description.headline}</p>
        {ruling.caveat ? <p className="text-sm font-medium text-caution">{ruling.caveat}</p> : null}
        {directNote ? <p className="text-sm text-muted-foreground">{directNote}</p> : null}
        {description.blockers.length ? (
          <ul data-testid="blockers" className="blockers space-y-3 border-t border-border/70 pt-3 text-sm">
            {description.blockers.map((blocker) => (
              <li key={blocker.line} data-values={JSON.stringify(blocker.values)}>
                {blocker.line}
                {blocker.paths.length ? (
                  <ul data-testid="paths" className="paths mt-1.5 space-y-1 border-l-2 border-border pl-3 text-[0.82rem] text-muted-foreground">
                    {blocker.paths.map((path) => <li key={path}>{path}</li>)}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
      </CardContent>
      <CardContent>
        <Separator className="bg-border/70" />
        <Accordion>
          <AccordionItem value="rule" className="border-0">
            <AccordionTrigger className="py-3 font-sans text-sm text-primary">The rule</AccordionTrigger>
            <AccordionContent className="text-sm leading-relaxed text-muted-foreground">
              <p>{rule}</p>
              <a href={ruleUrl} className="link mt-2 inline-flex min-h-11 items-center gap-1">
                Official text <ExternalLinkIcon className="size-3.5" />
              </a>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </CardContent>
    </Card>
  );
}

const directNote = (listings: Listing[], prefix: string) =>
  listings.length ? `${prefix}: ${listings.map(listingText).join('; ')}.` : null;

export function RulingSection({ memo, rulings }: { memo: Memo; rulings: Rulings }) {
  const notes = leadNotes(memo);
  return (
    <MemoSection id="ruling" title="Ruling" divider={false}>
      <p className="max-w-prose font-heading text-xl leading-snug font-medium">{rulings.summary}</p>
      <p className="mt-2 max-w-prose text-sm text-muted-foreground">
        The same ownership graph under the US and the UK test. They can disagree, and each ruling lists its own paths.
      </p>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        <RegimeCell regime="ofac" title="OFAC" subtitle="United States, 50 Percent Rule" ruling={rulings.ofac} rule={OFAC_RULE} ruleUrl={OFAC_RULE_URL} directNote={directNote(memo.directListings, 'Listed directly')} />
        <RegimeCell regime="uk" title="UK" subtitle="OFSI, owned or controlled" ruling={rulings.uk} rule={UK_RULE} ruleUrl={UK_RULE_URL} directNote={directNote(memo.directUkListings, 'Designated directly')} />
      </div>
      <div className="mt-6">
        <IncompleteNotice incomplete={memo.incomplete} />
      </div>
      {notes.length ? <p className="mt-3 text-sm text-muted-foreground">{notes.join(' ')}</p> : null}
    </MemoSection>
  );
}
