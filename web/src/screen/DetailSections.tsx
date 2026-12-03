import type { Memo } from '@/engine/types';
import { designationView, flagLine, flagValues } from '@/engine/verdicts';
import { band, keepDate } from '@/lib/format';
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
      <ul data-testid="designated" className="designated space-y-6">
        {parties.map((party) => (
          <li
            key={`${party.party}-${party.designatedOn}`}
            className="border-t border-rule pt-4"
            data-values={JSON.stringify({
              party: party.party,
              designated_on: party.designatedOn,
              strength: party.strength,
              owners: party.owners.map((owner) => ({ name: owner.name, lo: owner.lo, hi: owner.hi, notified_on: owner.notifiedOn, ceased_on: owner.ceasedOn })),
            })}
          >
            <h4 className="font-heading text-xl font-medium">
              {party.party}
              <span className="block font-sans text-sm font-normal text-ink-soft">designated {keepDate(party.designatedOn)}, {party.strengthWords}</span>
            </h4>
            {party.owners.length ? (
              <ul className="holders mt-3 divide-y divide-rule text-sm">
                {party.owners.map((owner) => (
                  <li key={`${owner.name}-${owner.notifiedOn}`} className={cn('grid gap-x-4 gap-y-0.5 py-3 sm:grid-cols-[1fr_auto_auto]', owner.ceasedOn && 'ended')}>
                    <span className="font-medium">{owner.name}</span>
                    <span className="num">{owner.lo == null || owner.hi == null ? 'share not stated' : band(owner.lo, owner.hi)}</span>
                    <span className="text-ink-soft">
                      notified {keepDate(owner.notifiedOn ?? 'date not stated')}{owner.ceasedOn ? `, ceased ${keepDate(owner.ceasedOn)}` : ', still held'}
                    </span>
                    {owner.ceasedOn ? (
                      <span className="tag-review font-medium text-review sm:col-span-3">divestment to review</span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-ink-soft">No owner on record on that date.</p>}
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
        <ul data-testid="flags" className="flags divide-y divide-rule border-y border-rule">
          {memo.flags.map((flag) => (
            <li key={`${flag.type}-${flag.since}`} data-values={JSON.stringify(flagValues(flag))} className="py-3 text-sm">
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
        <ul data-testid="controls" className="controls divide-y divide-rule border-y border-rule text-sm">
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
      ) : <p className="text-sm">None recorded. These paths are not multiplied and do not count toward a share.</p>}
    </MemoSection>
  );
}
