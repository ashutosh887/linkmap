import type { Memo } from '@/engine/types';
import { designationView, flagLine, flagValues } from '@/engine/verdicts';
import { band, keepDate } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { CircleCheckIcon } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { StakeBar } from '@/components/StakeBar';
import { cn } from '@/lib/utils';
import { formatCompanyName } from '@/lib/companyName';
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
              {formatCompanyName(party.party)}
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
  if (!memo.flags.length) return null;
  return (
    <MemoSection id="flags" title="Register flags" lede="Current PSC statements, super-secure records and exemptions on the register for this company.">
      <ul data-testid="flags" className="flags divide-y divide-border overflow-hidden rounded-xl ring-1 ring-foreground/10">
        {memo.flags.map((flag) => (
          <li key={`${flag.type}-${flag.since}`} data-values={JSON.stringify(flagValues(flag))} className="bg-card px-4 py-3 text-sm">
            {flagLine(flag)}
          </li>
        ))}
      </ul>
    </MemoSection>
  );
}

export function ControlsSection({ memo }: { memo: Memo }) {
  if (!memo.controls.length) return null;
  return (
    <MemoSection id="control" title="Control without ownership">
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
    </MemoSection>
  );
}

const GLEIF_RECORD = 'https://search.gleif.org/#/record/';

export function DeclaredParentsSection({ memo }: { memo: Memo }) {
  if (!memo.declaredParents.length) return null;
  return (
    <MemoSection
      id="parents"
      title="Declared parents"
      lede="The parents this company's LEI record names in GLEIF (accounting consolidation, CC0). A control path, not a share: no sanctions test uses it."
    >
      <ul data-testid="declared-parents" className="divide-y divide-border overflow-hidden rounded-xl text-sm ring-1 ring-foreground/10">
        {memo.declaredParents.map((parent) => {
          const absent = parent.in_psc_chain === 'absent';
          return (
            <li
              key={`${parent.kind}-${parent.parent_lei}`}
              data-values={JSON.stringify({ kind: parent.kind, parent_lei: parent.parent_lei, in_psc_chain: parent.in_psc_chain })}
              className="flex flex-col gap-1.5 bg-card px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
            >
              <div className="min-w-0">
                <p className="font-medium">
                  <span className="text-muted-foreground">{parent.kind === 'direct' ? 'Direct' : 'Ultimate'} parent: </span>
                  {formatCompanyName(parent.parent_name ?? parent.parent_lei)}
                </p>
                <p className="text-muted-foreground">
                  <a href={`${GLEIF_RECORD}${encodeURIComponent(parent.parent_lei)}`} className="link num font-mono text-[0.82rem]">LEI {parent.parent_lei}</a>
                  {parent.country ? `, ${parent.country}` : ''}
                  {parent.registration_authority ? `, ${parent.registration_authority} ${parent.registration_id ?? ''}` : ''}
                </p>
              </div>
              {absent
                ? <Badge variant="outline" className="shrink-0 border-caution/30 bg-caution-soft text-caution">not on the PSC register above this company</Badge>
                : <Badge variant="outline" className="shrink-0">also in the PSC chain, by {parent.in_psc_chain}</Badge>}
            </li>
          );
        })}
      </ul>
    </MemoSection>
  );
}

export function NothingFoundSection({ memo }: { memo: Memo }) {
  const rows = [
    { id: 'control', empty: !memo.controls.length, name: 'Control without ownership', note: 'None recorded. These paths are not multiplied and do not count toward a share.' },
    { id: 'parents', empty: !memo.declaredParents.length, name: 'Declared parents', note: 'None. This company has no LEI with a parent declared in GLEIF.' },
    { id: 'flags', empty: !memo.flags.length, name: 'Register flags', note: 'None.' },
    { id: 'loops', empty: !memo.loops.length, name: 'Ownership loops', note: 'None. No company that this one owns, directly or through one more company, owns it back.' },
  ].filter((row) => row.empty);
  if (!rows.length) return null;
  return (
    <section id="checked" aria-labelledby="checked-title" className="scroll-mt-36 lg:scroll-mt-24">
      <Separator className="mb-10" />
      <h3 id="checked-title" className="font-heading text-2xl font-semibold tracking-tight">Checked, nothing found</h3>
      <Card className="mt-6 gap-0 py-0 shadow-none">
        <ul className="divide-y divide-border">
          {rows.map((row) => (
            <li key={row.id} id={row.id} className="flex scroll-mt-36 items-start gap-3 px-4 py-3 lg:scroll-mt-24">
              <CircleCheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
              <div className="text-sm">
                <p className="font-medium">{row.name}</p>
                <p className="text-muted-foreground">{row.note}</p>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </section>
  );
}
