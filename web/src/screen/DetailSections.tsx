import type { Memo } from '@/engine/types';
import { designationView, flagLine, flagValues } from '@/engine/verdicts';
import { band, keepDate } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { StakeBar } from '@/components/StakeBar';
import { cn } from '@/lib/utils';
import { MemoSection } from './MemoSection';

export function DesignationSection({ memo }: { memo: Memo }) {
  const parties = designationView(memo.onDesignationDate);
  if (!parties.length) return null;
  return (
    <MemoSection
      id="designation"
      title="Owners on the designation date"
      lede={<>
        For each UK-designated party in the ownership chain: who held a stake on the date the UK listed it. A stake that ended after that date is marked divestment to review. That is a lead about timing, not a finding of evasion.
      </>}
    >
      <ul data-testid="designated" className="designated space-y-8">
        {parties.map((party) => (
          <li
            key={`${party.party}-${party.designatedOn}`}
            data-values={JSON.stringify({
              party: party.party,
              designated_on: party.designatedOn,
              strength: party.strength,
              owners: party.owners.map((owner) => ({ name: owner.name, lo: owner.lo, hi: owner.hi, notified_on: owner.notifiedOn, ceased_on: owner.ceasedOn })),
            })}
          >
            <h4 className="font-heading text-xl font-semibold">
              {party.party}
              <span className="block font-sans text-sm font-normal text-muted-foreground">designated {keepDate(party.designatedOn)}, {party.strengthWords}</span>
            </h4>
            {party.owners.length ? (
              <Card className="holders mt-3 gap-0 overflow-hidden py-0 shadow-none">
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="pl-4 text-muted-foreground">Holder</TableHead>
                      <TableHead className="text-muted-foreground">Stake</TableHead>
                      <TableHead className="text-muted-foreground">Held</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {party.owners.map((owner) => (
                      <TableRow key={`${owner.name}-${owner.notifiedOn}`} className={cn(owner.ceasedOn && 'ended')}>
                        <TableCell className="pl-4 font-medium whitespace-normal">{owner.name}</TableCell>
                        <TableCell className="min-w-36">
                          {owner.lo == null || owner.hi == null ? <span className="num">share not stated</span> : (
                            <>
                              <span className="num block">{band(owner.lo, owner.hi)}</span>
                              <StakeBar low={owner.lo} high={owner.hi} size="sm" className="mt-1.5 max-w-48" />
                            </>
                          )}
                        </TableCell>
                        <TableCell className="whitespace-normal text-muted-foreground">
                          notified {keepDate(owner.notifiedOn ?? 'date not stated')}{owner.ceasedOn ? `, ceased ${keepDate(owner.ceasedOn)}` : ', still held'}
                          {owner.ceasedOn ? <Badge variant="outline" className="tag-review mt-1 flex border-caution/30 bg-caution-soft text-caution">divestment to review</Badge> : null}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            ) : <p className="mt-2 text-sm text-muted-foreground">No owner on record on that date.</p>}
          </li>
        ))}
      </ul>
    </MemoSection>
  );
}

export function FlagsSection({ memo }: { memo: Memo }) {
  return (
    <MemoSection id="flags" title="Register flags" lede="Current PSC statements, super-secure records and exemptions on the register for this company.">
      {memo.flags.length ? (
        <ul data-testid="flags" className="flags divide-y divide-border overflow-hidden rounded-xl ring-1 ring-foreground/10">
          {memo.flags.map((flag) => (
            <li key={`${flag.type}-${flag.since}`} data-values={JSON.stringify(flagValues(flag))} className="bg-card px-4 py-3 text-sm">
              {flagLine(flag)}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm">None.</p>}
    </MemoSection>
  );
}

export function ControlsSection({ memo }: { memo: Memo }) {
  return (
    <MemoSection id="control" title="Control without ownership">
      {memo.controls.length ? (
        <ul data-testid="controls" className="controls divide-y divide-border overflow-hidden rounded-xl text-sm ring-1 ring-foreground/10">
          {memo.controls.map((control) => {
            const flags: string[] = [];
            if (control.appoints) flags.push('appoints directors');
            if (control.influence) flags.push('significant influence');
            if (control.voting_lo != null && control.voting_hi != null) flags.push(`voting ${band(control.voting_lo, control.voting_hi)}`);
            return (
              <li key={control.rel_id} className="bg-card px-4 py-3">
                {control.controller_name ?? control.controller_id}: {flags.join(', ') || 'control'}
              </li>
            );
          })}
        </ul>
      ) : <p className="text-sm">None recorded. These paths are not multiplied and do not count toward a share.</p>}
    </MemoSection>
  );
}
