import { Badge } from '@/components/ui/badge';
import type { Memo } from '@/engine/types';
import { designationView, flagLine, flagValues } from '@/engine/verdicts';
import { band, keepDate } from '@/lib/format';
import { cn } from '@/lib/utils';

export function DesignationSection({ memo }: { memo: Memo }) {
  const parties = designationView(memo.onDesignationDate);
  if (!parties.length) return null;
  return (
    <section id="designation" aria-labelledby="on-date-title" className="scroll-mt-20">
      <h3 id="on-date-title" className="font-heading text-2xl">Owners on the designation date</h3>
      <p className="mt-1 max-w-prose text-sm text-ink-soft">
        For each UK-designated party in the ownership chain: who held a stake on the date the UK listed it. A stake that ended after that date is marked divestment to review. That is a lead about timing, not a finding of evasion.
      </p>
      <ul data-testid="designated" className="designated mt-4 space-y-4">
        {parties.map((party) => (
          <li
            key={`${party.party}-${party.designatedOn}`}
            className="rounded-md border border-rule bg-sheet p-4"
            data-values={JSON.stringify({
              party: party.party,
              designated_on: party.designatedOn,
              strength: party.strength,
              owners: party.owners.map((owner) => ({ name: owner.name, lo: owner.lo, hi: owner.hi, notified_on: owner.notifiedOn, ceased_on: owner.ceasedOn })),
            })}
          >
            <h4 className="font-heading text-lg">
              {party.party}
              <span className="block font-sans text-sm font-normal text-ink-soft">designated {keepDate(party.designatedOn)}, {party.strengthWords}</span>
            </h4>
            {party.owners.length ? (
              <ul className="holders mt-3 divide-y divide-rule text-sm">
                {party.owners.map((owner) => (
                  <li key={`${owner.name}-${owner.notifiedOn}`} className={cn('grid gap-x-4 gap-y-0.5 py-2 sm:grid-cols-[1fr_auto_auto]', owner.ceasedOn && 'ended')}>
                    <span className="font-medium">{owner.name}</span>
                    <span className="num">{owner.lo == null || owner.hi == null ? 'share not stated' : band(owner.lo, owner.hi)}</span>
                    <span className="text-ink-soft">
                      notified {keepDate(owner.notifiedOn ?? 'date not stated')}{owner.ceasedOn ? `, ceased ${keepDate(owner.ceasedOn)}` : ', still held'}
                    </span>
                    {owner.ceasedOn ? (
                      <Badge variant="outline" className="tag-review border-review text-review sm:col-span-3 sm:justify-self-start">divestment to review</Badge>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-ink-soft">No owner on record on that date.</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function FlagsSection({ memo }: { memo: Memo }) {
  return (
    <section id="flags" aria-labelledby="flags-title" className="scroll-mt-20">
      <h3 id="flags-title" className="font-heading text-2xl">Register flags</h3>
      <p className="mt-1 max-w-prose text-sm text-ink-soft">Current PSC statements, super-secure records and exemptions on the register for this company.</p>
      {memo.flags.length ? (
        <ul data-testid="flags" className="flags mt-3 space-y-2">
          {memo.flags.map((flag) => (
            <li key={`${flag.type}-${flag.since}`} data-values={JSON.stringify(flagValues(flag))} className="border-l-4 border-review bg-review-tint/60 px-3 py-2 text-sm">
              {flagLine(flag)}
            </li>
          ))}
        </ul>
      ) : <p className="mt-3 text-sm">None.</p>}
    </section>
  );
}

export function ControlsSection({ memo }: { memo: Memo }) {
  return (
    <section id="control" aria-labelledby="control-title" className="scroll-mt-20">
      <h3 id="control-title" className="font-heading text-2xl">Control without ownership</h3>
      {memo.controls.length ? (
        <ul data-testid="controls" className="controls mt-3 space-y-1.5 text-sm">
          {memo.controls.map((control) => {
            const flags: string[] = [];
            if (control.appoints) flags.push('appoints directors');
            if (control.influence) flags.push('significant influence');
            if (control.voting_lo != null && control.voting_hi != null) flags.push(`voting ${band(control.voting_lo, control.voting_hi)}`);
            return (
              <li key={control.rel_id} className="border-l-4 border-teal-mid bg-accent/50 px-3 py-2">
                {control.controller_name ?? control.controller_id}: {flags.join(', ') || 'control'}
              </li>
            );
          })}
        </ul>
      ) : <p className="mt-3 text-sm">None recorded. These paths are not multiplied and do not count toward a share.</p>}
    </section>
  );
}
