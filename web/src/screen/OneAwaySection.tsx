import { Link } from 'react-router-dom';
import type { Memo } from '@/engine/types';
import { oneAwayOpen } from '@/engine/oneAway';
import { MemoSection } from './MemoSection';
import { pct } from '@/lib/format';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';

export function OneAwaySection({ memo }: { memo: Memo }) {
  const [top] = memo.oneAway;
  if (!top) return null;
  const open = oneAwayOpen(memo.oneAway, memo.ofac);
  const count = `${memo.oneAway.length} ${memo.oneAway.length === 1 ? 'party' : 'parties'}`;
  return (
    <MemoSection id="one-away" testId="one-away" title="One designation away">
      <Accordion defaultValue={open ? ["one-away"] : []} className="rounded-lg border px-4">
        <AccordionItem value="one-away" className="border-b-0">
          <AccordionTrigger data-testid="one-away-toggle" className="items-center py-3 text-sm">
            <span>
              {memo.oneAway.length === 1 ? '1 party' : `${count}`}{memo.oneAway.length === 1 ? ' could' : ' could each'} put this company at a confirmed 50% or more with one designation. The largest lower bound is {pct(top.lo_pct)}%, through {(top.party_name ?? top.party_id).replace(/\.$/, '')}
              {open ? '. Open because OFAC rates this company possibly blocked, and one designation can settle it.' : '. None of them changes the current OFAC result on its own.'}
            </span>
          </AccordionTrigger>
          <AccordionContent keepMounted>
            <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
              These are leads to review, not findings, and each share is a lower bound. The list stops at 5 parties and skips ownership links that publish no percentage band.
              It does not add the new party's stake to stakes listed parties already hold, and it multiplies stakes along the chain, which is not OFAC's link-by-link test. A party missing from this list could still reach this company with one designation. The{' '}
              <Link to="/what-if" className="link">what-if page</Link> shows how LinkMap runs the check inside a transaction it then rolls back.
            </p>
            <ul className="mt-4 divide-y divide-border text-sm">
              {memo.oneAway.map((party) => (
                <li key={party.party_id} data-testid="one-away-party" className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
                  <span>
                    <span className="font-medium">{party.party_name ?? party.party_id}</span>
                    <span className="ml-2 text-muted-foreground">{party.party_kind}</span>
                  </span>
                  <span className="num text-muted-foreground">
                    {pct(party.lo_pct)}% lower bound
                    {party.what_if_rank ? <Link to="/what-if" className="link ml-3">rank {party.what_if_rank} on what-if</Link> : null}
                  </span>
                </li>
              ))}
            </ul>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </MemoSection>
  );
}
