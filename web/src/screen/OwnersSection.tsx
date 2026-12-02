import { lazy, Suspense } from 'react';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { InfoIcon } from 'lucide-react';
import type { ChainRow, Memo, Owner } from '@/engine/types';
import { BASIS_BADGES } from '@/engine/verdicts';
import { band, formatCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import { graphMarks, listingText, strongestBasis } from './helpers';
const OwnershipGraph = lazy(() => import('./OwnershipGraph'));

const chainText = (chain: ChainRow) => chain.path.join(' \u2192 ');
const chainStakes = (chain: ChainRow) => chain.lo_stakes.map((lo, index) => band(lo, chain.hi_stakes[index] ?? lo)).join(' \u00d7 ');

const VERDICT_STYLE: Record<Owner['verdict'], string> = {
  confirmed: 'border-teal text-teal bg-accent',
  possible: 'border-review text-review bg-review-tint',
  'below 25%': 'border-rule text-ink-soft bg-muted',
};

function OwnerDetail({ owner }: { owner: Owner | undefined }) {
  if (!owner) {
    return <p className="text-sm text-ink-soft">Select an owner in the graph or the table to list the stakes that sum to its share.</p>;
  }
  const rawLo = owner.chains.reduce((sum, chain) => sum + chain.chain_lo, 0);
  const rawHi = owner.chains.reduce((sum, chain) => sum + chain.chain_hi, 0);
  const capped = rawLo > 100 || rawHi > 100;
  return (
    <div data-testid="owner-detail" className="rounded-md border border-rule bg-sheet p-4">
      <h4 className="font-heading text-lg">
        {owner.name}: <span className="num">{band(owner.lo, owner.hi)}</span>
      </h4>
      <p className="mt-1 text-sm text-ink-soft">
        Each chain multiplies the stakes along it; the chains add up{capped ? ' and are capped at 100%' : ''}. The answer rests on {owner.witnessK} of the {formatCount(owner.witnessN)} ownership links in this store; the witness statement under Cypher returns their ids.
      </p>
      <ol className="chains mt-3 space-y-2">
        {owner.chains.map((chain) => (
          <li key={chain.rel_ids.join()} className="border-l-2 border-teal-mid pl-3 text-sm">
            <div>{chainText(chain)}</div>
            <div className="num text-ink-soft">{chainStakes(chain)} = {band(chain.chain_lo, chain.chain_hi)}</div>
          </li>
        ))}
      </ol>
      <p className="num mt-3 border-t border-rule pt-2 text-sm font-semibold">Sum{capped ? ' (capped)' : ''}: {band(owner.lo, owner.hi)}</p>
      {owner.listings.length ? <p className="mt-2 text-sm text-ink-soft">On the OFAC SDN list: {owner.listings.map(listingText).join('; ')}.</p> : null}
      {owner.ukListings.length ? <p className="mt-2 text-sm text-ink-soft">On the UK sanctions list: {owner.ukListings.map(listingText).join('; ')}.</p> : null}
    </div>
  );
}

interface Props {
  memo: Memo;
  selectedId: string | null;
  onSelect: (ownerId: string | null) => void;
}

export function OwnersSection({ memo, selectedId, onSelect }: Props) {
  const selected = memo.owners.find((owner) => owner.ownerId === selectedId);
  const toggle = (ownerId: string) => onSelect(ownerId === selectedId ? null : ownerId);
  return (
    <>
      <section id="graph" aria-labelledby="graph-title" className="scroll-mt-20">
        <h3 id="graph-title" className="font-heading text-2xl">Ownership graph</h3>
        <p className="mt-1 max-w-prose text-sm text-ink-soft">
          Percentages are the stake along each link. Select an owner to trace the chains behind its share.
        </p>
        <div className="mt-4 space-y-4">
          {memo.edges.length ? (
            <Suspense fallback={<div className="h-[360px] rounded-md border border-rule bg-sheet" aria-hidden="true" />}>
              <OwnershipGraph memo={memo} selectedId={selectedId} onSelect={toggle} marks={graphMarks(memo)} />
            </Suspense>
          ) : null}
          <OwnerDetail owner={selected} />
        </div>
      </section>
      <section id="owners" aria-labelledby="owners-title" className="scroll-mt-20">
        <h3 id="owners-title" className="font-heading text-2xl">Owners now, at the 25% threshold</h3>
        {memo.owners.length ? (
          <div className="mt-4 overflow-hidden rounded-md border border-rule bg-sheet">
            <Table data-testid="owners-table">
              <TableHeader>
                <TableRow className="bg-muted/70 hover:bg-muted/70">
                  <TableHead className="px-3">Owner</TableHead>
                  <TableHead className="hidden sm:table-cell">Type</TableHead>
                  <TableHead className="text-right">Effective share</TableHead>
                  <TableHead>25% verdict</TableHead>
                  <TableHead className="hidden text-right md:table-cell">Chains</TableHead>
                  <TableHead className="hidden pr-3 text-right md:table-cell">Witness</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {memo.owners.map((owner) => {
                  const isSelected = owner.ownerId === selectedId;
                  return (
                    <TableRow
                      key={owner.ownerId}
                      tabIndex={0}
                      aria-selected={isSelected}
                      onClick={() => toggle(owner.ownerId)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          toggle(owner.ownerId);
                        }
                      }}
                      className={cn('cursor-pointer', isSelected && 'selected bg-accent hover:bg-accent')}
                    >
                      <TableCell className="px-3 whitespace-normal">
                        <span className="font-medium">{owner.name}</span>
                        <span className="mt-1 flex flex-wrap gap-1">
                          {owner.listings.length ? <Badge variant="outline" className="border-stamp text-stamp">SDN {BASIS_BADGES[strongestBasis(owner.listings)]}</Badge> : null}
                          {owner.ukListings.length ? <Badge variant="outline" className="border-stamp text-stamp">UK {BASIS_BADGES[strongestBasis(owner.ukListings)]}</Badge> : null}
                        </span>
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">{owner.type}</TableCell>
                      <TableCell className="num text-right">{band(owner.lo, owner.hi)}</TableCell>
                      <TableCell>
                        <span className={cn('pill inline-block border px-1.5 py-0.5 text-xs font-semibold', VERDICT_STYLE[owner.verdict])}>{owner.verdict}</span>
                      </TableCell>
                      <TableCell className="num hidden text-right md:table-cell">{owner.chainCount}</TableCell>
                      <TableCell className="num hidden pr-3 text-right md:table-cell">{owner.witnessK} of {formatCount(owner.witnessN)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : (
          <Alert className="mt-4">
            <InfoIcon />
            <AlertTitle>No owners recorded.</AlertTitle>
            <AlertDescription>
              The register lists no person or company with significant control for this company. That is not proof that nobody owns it: it may be exempt, may state it has no registrable person, or may not have filed. Check Register flags below.
            </AlertDescription>
          </Alert>
        )}
      </section>
    </>
  );
}
