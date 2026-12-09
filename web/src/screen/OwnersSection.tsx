import { Fragment, lazy, Suspense, useState } from 'react';
import { ArrowRightIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatCompanyName } from '@/lib/companyName';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Callout } from '@/components/Callout';
import { StakeBar } from '@/components/StakeBar';
import type { ChainRow, Memo, Owner } from '@/engine/types';
import { isStrongListing } from '@/engine/verdicts';
import { band, formatCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import { MemoSection } from './MemoSection';
import { graphMarks, listingBadge, listingText } from './helpers';
import { ChainList } from './ChainList';
const OwnershipGraph = lazy(() => import('./OwnershipGraph'));

type GraphView = 'list' | 'graph';
const WIDE_QUERY = '(min-width: 768px)';
const initialView = (): GraphView => (typeof window !== 'undefined' && window.matchMedia?.(WIDE_QUERY).matches ? 'graph' : 'list');

function ViewSwitch({ view, onChange }: { view: GraphView; onChange: (view: GraphView) => void }) {
  return (
    <div role="group" aria-label="Show the owners as" className="inline-flex gap-1 rounded-lg bg-muted p-1">
      {(['list', 'graph'] as const).map((option) => (
        <Button
          key={option}
          type="button"
          variant="ghost"
          aria-pressed={view === option}
          data-testid={`view-${option}`}
          onClick={() => onChange(option)}
          className={cn('min-h-11 px-4', view === option ? 'bg-background shadow-sm hover:bg-background' : 'text-muted-foreground')}
        >
          {option === 'list' ? 'Chains' : 'Graph'}
        </Button>
      ))}
    </div>
  );
}

const chainText = (chain: ChainRow) => chain.path.join(' \u2192 ');
const chainStakes = (chain: ChainRow) => chain.lo_stakes.map((lo, index) => band(lo, chain.hi_stakes[index] ?? lo)).join(' \u00d7 ');

const VERDICT_STYLE: Record<Owner['verdict'], string> = {
  confirmed: 'font-semibold text-foreground',
  possible: 'text-foreground',
  'below 25%': 'text-muted-foreground',
};

function OwnerDetail({ owner }: { owner: Owner | undefined }) {
  if (!owner) {
    return <p className="text-sm text-muted-foreground">Select an owner in the graph or the table to list the stakes that sum to its share.</p>;
  }
  const rawLo = owner.chains.reduce((sum, chain) => sum + chain.chain_lo, 0);
  const rawHi = owner.chains.reduce((sum, chain) => sum + chain.chain_hi, 0);
  const capped = rawLo > 100 || rawHi > 100;
  return (
    <div data-testid="owner-detail" className="border-t pt-6">
      <div>
        <h3 className="text-base font-semibold">
          {formatCompanyName(owner.name)}: <span className="num">{band(owner.lo, owner.hi)}</span>
        </h3>
        <p className="mt-1 max-w-prose text-sm leading-relaxed text-muted-foreground">
          Each chain multiplies the stakes along it, and the chains add up{capped ? ' to at most 100%' : ''}. {owner.witnessK} of the store's {formatCount(owner.witnessN)} ownership and control relationships carry this answer, its edge count. The witness query in the Cypher section lists their ids.
        </p>
      </div>
      <div className="mt-4">
        <ol className="chains space-y-3">
          {owner.chains.map((chain) => (
            <li key={chain.rel_ids.join()} className="space-y-1.5 rounded-lg border bg-muted/30 px-4 py-3 text-sm">
              <div aria-label={chainText(chain)} className="flex flex-wrap items-center gap-1.5">
                {chain.path.map((name, index) => (
                  <Fragment key={`${name}-${index}`}>
                    {index > 0 ? <ArrowRightIcon aria-hidden="true" className="size-3.5 text-muted-foreground" /> : null}
                    <span className="font-medium">{formatCompanyName(name)}</span>
                  </Fragment>
                ))}
              </div>
              <div className="num">{chainStakes(chain)} = <strong>{band(chain.chain_lo, chain.chain_hi)}</strong></div>
            </li>
          ))}
        </ol>
        <p className="mt-4 border-t pt-3 text-sm font-semibold num">Sum{capped ? ' (capped)' : ''}: {band(owner.lo, owner.hi)}</p>
        {owner.listings.length ? <p className="mt-2 text-sm text-muted-foreground">{owner.listings.some(isStrongListing) ? 'On the OFAC SDN list' : 'Shares a name with an OFAC SDN entry'}: {owner.listings.map(listingText).join('; ')}.</p> : null}
        {owner.ukListings.length ? <p className="mt-2 text-sm text-muted-foreground">{owner.ukListings.some(isStrongListing) ? 'On the UK sanctions list' : 'Shares a name with a UK sanctions list entry'}: {owner.ukListings.map(listingText).join('; ')}.</p> : null}
      </div>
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
  const [view, setView] = useState<GraphView>(initialView);
  const marks = graphMarks(memo);
  return (
    <>
      <MemoSection id="graph" title="Who owns it" lede="Every chain of stakes from an owner down to this company. LinkMap marks any chain that blocks it.">
        <div className="space-y-6">
          {memo.edges.length ? (
            <>
              <ViewSwitch view={view} onChange={setView} />
              {view === 'list' ? (
                <ChainList memo={memo} selectedId={selectedId} onSelect={toggle} marks={marks} />
              ) : (
                <Suspense fallback={<Skeleton className="h-[240px] rounded-lg" aria-hidden="true" />}>
                  <OwnershipGraph memo={memo} selectedId={selectedId} onSelect={toggle} marks={marks} />
                </Suspense>
              )}
            </>
          ) : null}
          {view === 'graph' || !memo.edges.length ? <OwnerDetail owner={selected} /> : null}
        </div>
      </MemoSection>
      <MemoSection id="owners" title="Owners and their stakes" lede="Each owner's effective stake. LinkMap multiplies the stakes along each chain and adds the chains together. Each bar runs from 0 to 100% of the company, and the shaded zone marks 50% or more.">
        {memo.owners.length ? (
          <div>
            <Table data-testid="owners-table">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-4 text-muted-foreground">Owner</TableHead>
                  <TableHead className="hidden text-muted-foreground sm:table-cell">Type</TableHead>
                  <TableHead className="text-muted-foreground">Effective stake</TableHead>
                  <TableHead className="text-muted-foreground">Holds 25% or more</TableHead>
                  <TableHead className="hidden text-right text-muted-foreground md:table-cell">Chains</TableHead>
                  <TableHead className="hidden text-right text-muted-foreground md:table-cell">Edge count</TableHead>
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
                      className={cn('cursor-pointer', isSelected && 'selected bg-muted hover:bg-muted shadow-[inset_2px_0_0_var(--color-primary)]')}
                    >
                      <TableCell className="whitespace-normal pl-4">
                        <span className="font-medium" title={owner.name}>{formatCompanyName(owner.name)}</span>
                        {owner.listings.length || owner.ukListings.length ? (
                          <span className={cn('mt-1 block text-sm font-medium', [...owner.listings, ...owner.ukListings].some(isStrongListing) ? 'text-danger' : 'text-caution')}>
                            {owner.listings.length ? listingBadge('SDN', owner.listings) : ''}
                            {owner.listings.length && owner.ukListings.length ? '; ' : ''}
                            {owner.ukListings.length ? listingBadge('UK', owner.ukListings) : ''}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">{owner.type}</TableCell>
                      <TableCell className="min-w-24 sm:min-w-36">
                        <span className="num block text-sm whitespace-nowrap">{band(owner.lo, owner.hi)}</span>
                        <StakeBar low={owner.lo} high={owner.hi} size="md" className="mt-2 max-w-56" />
                      </TableCell>
                      <TableCell>
                        <span className={cn('pill text-sm', VERDICT_STYLE[owner.verdict])}>{owner.verdict}</span>
                      </TableCell>
                      <TableCell className="num hidden text-right md:table-cell">{owner.chainCount}</TableCell>
                      <TableCell className="num hidden text-right md:table-cell">{owner.witnessK} of {formatCount(owner.witnessN)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <p data-testid="edge-count-note" className="mt-3 hidden max-w-prose text-sm text-muted-foreground md:block">
              In the Edge count column, k of N means k of the store&apos;s {formatCount(memo.owners[0]?.witnessN ?? 0)} ownership and control relationships carry that owner&apos;s stake. The witness query in the Cypher section lists them.
            </p>
          </div>
        ) : (
          <Callout title="No owners recorded">
            The register lists no person or company with significant control for this company. That does not prove nobody owns it. The company may be exempt, may state it has no registrable person, or may not have filed. See Register flags below.
          </Callout>
        )}
      </MemoSection>
    </>
  );
}
