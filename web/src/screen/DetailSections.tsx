import type { Memo } from '@/engine/types';
import { designationView, flagLine, flagValues } from '@/engine/verdicts';
import { band, keepDate } from '@/lib/format';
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
      lede="Who held a stake in each UK-designated party on the day the UK listed it. A stake that ended later is a timing lead to review, not a finding of evasion. LinkMap shows a party that only shares a name with a list entry as a lead."
    >
      <ul data-testid="designated" className="designated space-y-10">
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
            <h3 className="text-lg font-semibold">
              {formatCompanyName(party.party)}
              {party.lead
                ? <span data-testid="designation-lead" className="block text-sm font-normal text-muted-foreground">shares a name with the UK list entry {party.designation}, designated {keepDate(party.designatedOn)}, {party.strengthWords}. It is a lead, not a designated person.</span>
                : <span className="block text-sm font-normal text-muted-foreground">designated {keepDate(party.designatedOn)}, {party.strengthWords}</span>}
            </h3>
            {party.owners.length ? (
              <Table className="holders mt-3">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="text-muted-foreground">Holder</TableHead>
                    <TableHead className="text-muted-foreground">Stake</TableHead>
                    <TableHead className="text-muted-foreground">Held</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {party.owners.map((owner) => (
                    <TableRow key={`${owner.name}-${owner.notifiedOn}`} className={cn('align-top hover:bg-transparent', owner.ceasedOn && 'ended')}>
                      <TableCell className="font-medium whitespace-normal break-words">{formatCompanyName(owner.name)}</TableCell>
                      <TableCell className="min-w-28">
                        {owner.lo == null || owner.hi == null ? <span className="num">share not stated</span> : (
                          <>
                            <span className="num block whitespace-nowrap">{band(owner.lo, owner.hi)}</span>
                            <StakeBar low={owner.lo} high={owner.hi} size="sm" className="mt-1.5 max-w-48" />
                          </>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-normal text-muted-foreground">
                        <span className="num">notified {keepDate(owner.notifiedOn ?? 'date not stated')}{owner.ceasedOn ? `, ceased ${keepDate(owner.ceasedOn)}` : ', still held'}</span>
                        {owner.ceasedOn ? <span className="tag-review mt-1 block font-semibold text-foreground">Divestment to review</span> : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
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
    <MemoSection id="flags" title="Register flags" lede="What the register currently records about this company's owners: statements about persons with significant control (PSC), super-secure records and exemptions.">
      <ul data-testid="flags" className="flags divide-y divide-border">
        {memo.flags.map((flag) => (
          <li key={`${flag.type}-${flag.since}`} data-values={JSON.stringify(flagValues(flag))} className="py-3 text-sm">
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
      <ul data-testid="controls" className="controls divide-y divide-border text-sm">
        {memo.controls.map((control) => {
          const flags: string[] = [];
          if (control.appoints) flags.push('appoints directors');
          if (control.influence) flags.push('significant influence');
          if (control.voting_lo != null && control.voting_hi != null) flags.push(`voting ${band(control.voting_lo, control.voting_hi)}`);
          return (
            <li key={control.rel_id} className="py-3">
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
      lede="The parents this company names in its LEI record at GLEIF, by accounting consolidation (CC0 data). They show control, not a share, so no sanctions test here uses them."
    >
      <ul data-testid="declared-parents" className="divide-y divide-border text-sm">
        {memo.declaredParents.map((parent) => {
          const absent = parent.in_psc_chain === 'absent';
          return (
            <li
              key={`${parent.kind}-${parent.parent_lei}`}
              data-values={JSON.stringify({ kind: parent.kind, parent_lei: parent.parent_lei, in_psc_chain: parent.in_psc_chain })}
              className="flex flex-col gap-1.5 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
            >
              <div className="min-w-0">
                <p className="font-medium">
                  <span className="text-muted-foreground">{parent.kind === 'direct' ? 'Direct' : 'Ultimate'} parent: </span>
                  {formatCompanyName(parent.parent_name ?? parent.parent_lei)}
                </p>
                <p className="text-muted-foreground">
                  <a href={`${GLEIF_RECORD}${encodeURIComponent(parent.parent_lei)}`} className="link num text-sm">LEI {parent.parent_lei}</a>
                  {parent.country ? `, ${parent.country}` : ''}
                  {parent.registration_authority ? `, ${parent.registration_authority} ${parent.registration_id ?? ''}` : ''}
                </p>
              </div>
              {absent
                ? <span className="shrink-0 font-semibold">Not on the PSC register above this company</span>
                : <span className="shrink-0 text-muted-foreground">Also in the PSC chain, by {parent.in_psc_chain}</span>}
            </li>
          );
        })}
      </ul>
    </MemoSection>
  );
}

export function NothingFoundSection({ memo }: { memo: Memo }) {
  const rows = [
    { id: 'control', empty: !memo.controls.length, name: 'Control without ownership', note: 'None recorded. LinkMap never multiplies a control record along a chain or counts it toward a share.' },
    { id: 'parents', empty: !memo.declaredParents.length, name: 'Declared parents', note: 'None. This company has no LEI with a parent declared in GLEIF.' },
    { id: 'flags', empty: !memo.flags.length, name: 'Register flags', note: 'None.' },
    { id: 'loops', empty: !memo.loops.length, name: 'Ownership loops', note: 'None. No company that this one owns, directly or through one more company, owns it back.' },
  ].filter((row) => row.empty);
  if (!rows.length) return null;
  return (
    <MemoSection id="checked" title="Checked, nothing found">
      <ul className="divide-y divide-border">
        {rows.map((row) => (
          <li key={row.id} id={row.id} className="grid scroll-mt-20 gap-x-10 gap-y-1 py-3 text-sm md:grid-cols-[13rem_minmax(0,1fr)]">
            <p className="font-semibold">{row.name}</p>
            <p className="text-muted-foreground">{row.note}</p>
          </li>
        ))}
      </ul>
    </MemoSection>
  );
}
