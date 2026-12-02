import { Link } from 'react-router-dom';
import type { Memo } from '@/engine/types';
import { pct } from '@/lib/format';

export function OneAwaySection({ memo }: { memo: Memo }) {
  if (!memo.oneAway.length) return null;
  return (
    <section id="one-away" aria-labelledby="one-away-title" data-testid="one-away" className="scroll-mt-20">
      <h3 id="one-away-title" className="font-heading text-2xl">One designation away</h3>
      <p className="mt-1 max-w-prose text-sm text-ink-soft">
        Leads to review, not findings. A single new designation of one of these parties could put this company at a confirmed 50% or more under the OFAC rule. The{' '}
        <Link to="/what-if" className="text-teal underline underline-offset-2">what-if page</Link> shows how the check is run in a rolled-back transaction.
      </p>
      <p className="mt-2 max-w-prose text-sm text-ink-soft">
        This is a lower bound. It lists at most 5 parties, skips ownership links that publish no percentage band, does not add the new party's stake to stakes already held by listed parties,
        and multiplies stakes along the chain, which is not OFAC's link-by-link test. Not being listed here does not mean no single designation could reach this company.
      </p>
      <ul className="mt-3 divide-y divide-rule rounded-md border border-rule bg-sheet text-sm">
        {memo.oneAway.map((party) => (
          <li key={party.party_id} data-testid="one-away-party" className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-4 py-3">
            <span>
              <span className="font-medium">{party.party_name ?? party.party_id}</span>
              <span className="ml-2 text-ink-soft">{party.party_kind}</span>
            </span>
            <span className="num text-ink-soft">
              {pct(party.lo_pct)}% lower bound
              {party.what_if_rank ? <> · <Link to="/what-if" className="text-teal underline underline-offset-2">rank {party.what_if_rank} on what-if</Link></> : null}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
