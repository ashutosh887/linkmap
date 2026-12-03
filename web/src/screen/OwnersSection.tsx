import { Fragment, lazy, Suspense } from 'react';
import { ArrowRightIcon, ShieldAlertIcon } from 'lucide-react';
import { Stamp } from '@/components/Stamp';
import { formatCompanyName } from '@/lib/companyName';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Skeleton } from '@/components/ui/skeleton';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { InfoIcon } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { StakeBar } from '@/components/StakeBar';
import type { ChainRow, Memo, Owner } from '@/engine/types';
import { BASIS_BADGES } from '@/engine/verdicts';
import { band, formatCount } from '@/lib/format';
import { cn } from '@/lib/utils';
import { MemoSection } from './MemoSection';
import { graphMarks, listingText, strongestBasis } from './helpers';
const OwnershipGraph = lazy(() => import('./OwnershipGraph'));

const chainText = (chain: ChainRow) => chain.path.join(' \u2192 ');
const chainStakes = (chain: ChainRow) => chain.lo_stakes.map((lo, index) => band(lo, chain.hi_stakes[index] ?? lo)).join(' \u00d7 ');

const VERDICT_STYLE: Record<Owner['verdict'], string> = {
  confirmed: 'border-foreground/30 bg-muted font-semibold text-foreground',
  possible: 'border-caution/30 bg-caution-soft text-caution',
  'below 25%': 'border-border bg-muted text-muted-foreground',
};

function OwnerDetail({ owner }: { owner: Owner | undefined }) {
  if (!owner) {
    return <p className="text-sm text-muted-foreground">Select an owner in the graph or the table to list the stakes that sum to its share.</p>;
  }
  const rawLo = owner.chains.reduce((sum, chain) => sum + chain.chain_lo, 0);
  const rawHi = owner.chains.reduce((sum, chain) => sum + chain.chain_hi, 0);
  const capped = rawLo > 100 || rawHi > 100;
  return (
    <Card data-testid="owner-detail" className="gap-4 shadow-none">
      <CardHeader>
        <CardTitle className="text-lg">
          {formatCompanyName(owner.name)}: <span className="num">{band(owner.lo, owner.hi)}</span>
        </CardTitle>
        <CardDescription className="max-w-prose leading-relaxed">
          Each chain multiplies the stakes along it; the chains add up{capped ? ' and are capped at 100%' : ''}. The answer rests on {owner.witnessK} of the {formatCount(owner.witnessN)} ownership links in this store; the witness statement under Cypher returns their ids.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ol className="chains space-y-3">
          {owner.chains.map((chain) => (
            <li key={chain.rel_ids.join()} className="space-y-1.5 rounded-lg bg-muted/50 p-3 text-sm">
              <div aria-label={chainText(chain)} className="flex flex-wrap items-center gap-1.5">
                {chain.path.map((name, index) => (
                  <Fragment key={`${name}-${index}`}>
                    {index > 0 ? <ArrowRightIcon aria-hidden="true" className="size-3.5 text-muted-foreground" /> : null}
                    <span className="rounded-md border border-border bg-background px-2 py-0.5 font-medium">{formatCompanyName(name)}</span>
                  </Fragment>
                ))}
              </div>
              <div className="font-mono tabular-nums">{chainStakes(chain)} = <strong>{band(chain.chain_lo, chain.chain_hi)}</strong></div>
            </li>
          ))}
        </ol>
        <p className="mt-4 border-t border-border pt-3 font-mono text-sm font-semibold tabular-nums">Sum{capped ? ' (capped)' : ''}: {band(owner.lo, owner.hi)}</p>
        {owner.listings.length ? <p className="mt-2 text-sm text-muted-foreground">On the OFAC SDN list: {owner.listings.map(listingText).join('; ')}.</p> : null}
        {owner.ukListings.length ? <p className="mt-2 text-sm text-muted-foreground">On the UK sanctions list: {owner.ukListings.map(listingText).join('; ')}.</p> : null}
      </CardContent>
    </Card>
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
      <MemoSection id="graph" title="Ownership graph" lede="Percentages are the stake along each link. Select an owner to trace the chains behind its share.">
        <div className="space-y-6">
          {memo.edges.length ? (
            <Suspense fallback={<Skeleton className="h-[360px] rounded-xl" aria-hidden="true" />}>
              <OwnershipGraph memo={memo} selectedId={selectedId} onSelect={toggle} marks={graphMarks(memo)} />
            </Suspense>
          ) : null}
          <OwnerDetail owner={selected} />
        </div>
      </MemoSection>
      <MemoSection id="owners" title="Owners now, at the 25% threshold" lede="Each bar runs from 0 to 100% of the company. The shaded zone marks 50% or more.">
        {memo.owners.length ? (
          <Card className="gap-0 overflow-hidden py-0 shadow-none">
            <Table data-testid="owners-table">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-4 text-muted-foreground">Owner</TableHead>
                  <TableHead className="hidden text-muted-foreground sm:table-cell">Type</TableHead>
                  <TableHead className="text-muted-foreground">Effective share</TableHead>
                  <TableHead className="text-muted-foreground">25% verdict</TableHead>
                  <TableHead className="hidden text-right text-muted-foreground md:table-cell">Chains</TableHead>
                  <TableHead className="hidden text-right text-muted-foreground md:table-cell">Witness</TableHead>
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
                      className={cn('cursor-pointer', isSelected && 'selected bg-muted hover:bg-muted shadow-[inset_2px_0_0_var(--color-foreground)]')}
                    >
                      <TableCell className="whitespace-normal pl-4">
                        <span className="font-medium" title={owner.name}>{formatCompanyName(owner.name)}</span>
                        {owner.listings.length || owner.ukListings.length ? (
                          <Stamp tone="blocked" className="mt-1.5 flex h-auto w-fit max-w-full gap-1.5 py-0.5 whitespace-normal">
                            <ShieldAlertIcon aria-hidden="true" />
                            <span>
                              {owner.listings.length ? `SDN ${BASIS_BADGES[strongestBasis(owner.listings)]}` : ''}
                              {owner.listings.length && owner.ukListings.length ? ', ' : ''}
                              {owner.ukListings.length ? `UK ${BASIS_BADGES[strongestBasis(owner.ukListings)]}` : ''}
                            </span>
                          </Stamp>
                        ) : null}
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">{owner.type}</TableCell>
                      <TableCell className="min-w-36">
                        <span className="num block text-sm">{band(owner.lo, owner.hi)}</span>
                        <StakeBar low={owner.lo} high={owner.hi} size="sm" className="mt-1.5 max-w-48" />
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className={cn('pill', VERDICT_STYLE[owner.verdict])}>{owner.verdict}</Badge>
                      </TableCell>
                      <TableCell className="num hidden text-right md:table-cell">{owner.chainCount}</TableCell>
                      <TableCell className="num hidden text-right md:table-cell">{owner.witnessK} of {formatCount(owner.witnessN)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </Card>
        ) : (
          <Alert>
            <InfoIcon />
            <AlertTitle>No owners recorded.</AlertTitle>
            <AlertDescription>
              The register lists no person or company with significant control for this company. That is not proof that nobody owns it: it may be exempt, may state it has no registrable person, or may not have filed. Check Register flags below.
            </AlertDescription>
          </Alert>
        )}
      </MemoSection>
    </>
  );
}
