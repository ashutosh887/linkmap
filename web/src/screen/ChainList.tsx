import { useState } from 'react';
import { ChainSteps } from '@/components/ChainSteps';
import { StakeBar, StakeScale } from '@/components/StakeBar';
import type { ChainRow, Memo, Owner } from '@/engine/types';
import { formatCompanyName } from '@/lib/companyName';
import { band } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Marks } from './OwnershipGraph';

const OWNERS_SHOWN = 5;
const CHAINS_SHOWN = 3;

interface Props {
  memo: Memo;
  selectedId: string | null;
  onSelect: (ownerId: string) => void;
  marks: Marks;
}

function Chain({ chain, owner, target, marks }: { chain: ChainRow; owner: Owner; target: string; marks: Marks }) {
  const last = chain.path[chain.path.length - 1];
  return (
    <li>
      <ChainSteps
        path={chain.path}
        lo={chain.lo_stakes}
        hi={chain.hi_stakes}
        tagsOf={(name) => marks.get(name) ?? []}
        firstIsPerson={owner.type === 'Person'}
        lastLabel={last === target ? 'this company' : undefined}
        product={{ lo: chain.chain_lo, hi: chain.chain_hi }}
      />
    </li>
  );
}

function OwnerChains({ owner, memo, selected, onSelect, marks }: { owner: Owner; memo: Memo; selected: boolean; onSelect: () => void; marks: Marks }) {
  const [allChains, setAllChains] = useState(false);
  const chains = allChains ? owner.chains : owner.chains.slice(0, CHAINS_SHOWN);
  const listed = (marks.get(owner.name) ?? []).length > 0;
  const target = memo.company?.name ?? '';
  return (
    <li className={cn('px-1 py-4 sm:p-5', selected && 'shadow-[inset_2px_0_0_var(--color-foreground)]')}>
      <button
        type="button"
        data-testid="graph-owner"
        aria-pressed={selected}
        onClick={onSelect}
        className="-m-2 flex min-h-11 w-[calc(100%+1rem)] items-start justify-between gap-4 rounded-md p-2 text-left transition-colors hover:bg-subtle focus-visible:outline-2 focus-visible:outline-foreground"
      >
        <span className="min-w-0">
          <span className="block font-semibold break-words">{formatCompanyName(owner.name)}</span>
          <span className="block text-sm text-muted-foreground">
            {owner.type}, {owner.chainCount === 1 ? '1 chain' : `${owner.chainCount} chains`}{listed ? ', on a list' : ''}
          </span>
        </span>
        <span className="num shrink-0 text-right font-semibold">{band(owner.lo, owner.hi)}</span>
      </button>
      <div className="mt-3">
        <StakeScale />
        <StakeBar low={owner.lo} high={owner.hi} size="sm" className="mt-1" />
      </div>
      <ul className="mt-4 space-y-4">
        {chains.map((chain) => (
          <Chain key={chain.rel_ids.join()} chain={chain} owner={owner} target={target} marks={marks} />
        ))}
      </ul>
      {owner.chains.length > CHAINS_SHOWN ? (
        <button type="button" onClick={() => setAllChains((value) => !value)} className="link mt-3 inline-flex min-h-11 items-center text-sm">
          {allChains ? 'Show fewer chains' : `Show all ${owner.chains.length} chains`}
        </button>
      ) : null}
    </li>
  );
}

export function ChainList({ memo, selectedId, onSelect, marks }: Props) {
  const [allOwners, setAllOwners] = useState(false);
  const owners = memo.owners.filter((owner) => owner.chains.length);
  if (!owners.length) return null;
  const shown = allOwners ? owners : owners.slice(0, OWNERS_SHOWN);
  return (
    <div data-testid="graph" className="overflow-hidden border-y border-foreground bg-card">
      <ul className="divide-y divide-border">
        {shown.map((owner) => (
          <OwnerChains key={owner.ownerId} owner={owner} memo={memo} marks={marks} selected={owner.ownerId === selectedId} onSelect={() => onSelect(owner.ownerId)} />
        ))}
      </ul>
      {owners.length > OWNERS_SHOWN ? (
        <div className="border-t border-border bg-subtle px-4 py-1">
          <button type="button" onClick={() => setAllOwners((value) => !value)} className="link inline-flex min-h-11 items-center text-sm">
            {allOwners ? 'Show fewer owners' : `Show all ${owners.length} owners`}
          </button>
        </div>
      ) : null}
    </div>
  );
}
