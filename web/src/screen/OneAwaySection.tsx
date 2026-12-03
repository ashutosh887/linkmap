import { Link } from 'react-router-dom';
import type { Memo } from '@/engine/types';
import { MemoSection } from './MemoSection';
import { pct } from '@/lib/format';
import { Badge } from '@/components/ui/badge';

export function OneAwaySection({ memo }: { memo: Memo }) {
  if (!memo.oneAway.length) return null;
  return (
    <MemoSection
      id="one-away"
      testId="one-away"
      title="One designation away"
      lede={<>
        Leads to review, not findings. A single new designation of one of these parties could put this company at a confirmed 50% or more under the OFAC rule. The{' '}
        <Link to="/what-if" className="link">what-if page</Link> shows how the check is run in a rolled-back transaction.
      </>}
    >
      <p className="max-w-prose text-sm text-muted-foreground">
        This is a lower bound. It lists at most 5 parties, skips ownership links that publish no percentage band, does not add the new party's stake to stakes already held by listed parties,
        and multiplies stakes along the chain, which is not OFAC's link-by-link test. Not being listed here does not mean no single designation could reach this company.
      </p>
      <ul className="mt-6 divide-y divide-border overflow-hidden rounded-xl text-sm ring-1 ring-foreground/10">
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
    </MemoSection>
  );
}
