import { Link } from 'react-router-dom';
import type { Memo } from '@/engine/types';
import { oneAwayOpen } from '@/engine/oneAway';
import { MemoSection } from './MemoSection';
import { pct } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';

export function OneAwaySection({ memo }: { memo: Memo }) {
  const [top] = memo.oneAway;
  if (!top) return null;
  const open = oneAwayOpen(memo.oneAway, memo.ofac);
  const count = `${memo.oneAway.length} ${memo.oneAway.length === 1 ? 'party' : 'parties'}`;
  return (
    <MemoSection id="one-away" testId="one-away" title="One designation away">
      <Accordion defaultValue={open ? ['one-away'] : []} className="rounded-xl bg-card px-4 ring-1 ring-foreground/10">
        <AccordionItem value="one-away" className="border-b-0">
          <AccordionTrigger data-testid="one-away-toggle" className="items-center py-3 text-sm">
            <span>
              {memo.oneAway.length === 1 ? '1 party' : `${count}`}{memo.oneAway.length === 1 ? ' could' : ' could each'} put this company at a confirmed 50% or more with one designation. Largest lower bound {pct(top.lo_pct)}%, via {top.party_name ?? top.party_id}
              {open ? '. Open because the OFAC verdict is possibly blocked and one designation can settle it.' : '. Not decisive for the current ruling.'}
            </span>
          </AccordionTrigger>
          <AccordionContent keepMounted>
            <p className="max-w-prose text-sm leading-relaxed text-muted-foreground">
              Leads to review, not findings. This is a lower bound. It lists at most 5 parties, skips ownership links that publish no percentage band, does not add the new party's stake to stakes already held by listed parties,
              and multiplies stakes along the chain, which is not OFAC's link-by-link test. Not being listed here does not mean no single designation could reach this company. The{' '}
              <Link to="/what-if" className="link">what-if page</Link> shows how the check is run in a rolled-back transaction.
            </p>
            <ul className="mt-4 divide-y divide-border overflow-hidden rounded-xl text-sm ring-1 ring-foreground/10">
              {memo.oneAway.map((party) => (
                <li key={party.party_id} data-testid="one-away-party" className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 bg-card px-4 py-3">
                  <span>
                    <span className="font-medium">{party.party_name ?? party.party_id}</span>
                    <Badge variant="secondary" className="ml-2">{party.party_kind}</Badge>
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
