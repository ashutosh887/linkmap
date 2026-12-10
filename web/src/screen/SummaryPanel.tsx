import { DEPTH } from '@/engine/memo';
import { regimeHopsPhrase } from '@/engine/depth';
import { useDesignationDayAnswer, type DesignationDayAnswer } from './AsOfSection';
import { MemoExport } from './MemoExport';
import { ProofLines } from './ProofLines';
import type { Memo } from '@/engine/types';
import { formatCompanyName } from '@/lib/companyName';
import { Stamp } from '@/components/Pill';
import { Callout } from '@/components/Callout';
import { CONTAINER } from '@/components/Section';
import { cn } from '@/lib/utils';
import { incompleteReason, toneOf, type Ruling, type Rulings } from './rulingModel';

const REGISTER = 'https://find-and-update.company-information.service.gov.uk/company/';

function Verdict({ label, ruling }: { label: string; ruling: Ruling }) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-2 rounded-lg border bg-card p-3" data-tone={ruling.description.status}>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="min-w-0"><Stamp tone={!ruling.loaded ? 'neutral' : ruling.caveat ? 'possible' : toneOf(ruling.description.status)}>{ruling.caveat ? 'Incomplete' : ruling.short}</Stamp></dd>
    </div>
  );
}

const longDate = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

const joinNames = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

function DesignationDayLine({ answer }: { answer: DesignationDayAnswer }) {
  return (
    <p data-testid="as-of-headline" data-day={answer.asof} className="mt-4 max-w-[64ch] text-sm leading-relaxed">
      <span className="font-medium">On {longDate(answer.asof)}, the day the UK designated the list entry matched to {joinNames(answer.parties)}: owned or controlled, {answer.holdings.join('; ')}.</span>{' '}
      <a href="#as-of" className="link whitespace-nowrap">Replay any date</a>
    </p>
  );
}

export function SummaryPanel({ memo, rulings }: { memo: Memo; rulings: Rulings }) {
  const named = Boolean(memo.company?.name);
  const title = memo.company?.name ?? `Company ${memo.number}`;
  const confirmed = memo.owners.filter((owner) => owner.verdict === 'confirmed').length;
  const possible = memo.owners.filter((owner) => owner.verdict === 'possible').length;
  const companyStatus = memo.company?.status ? `${memo.company.status}. ` : '';
  const reason = incompleteReason(memo.incomplete);
  const designationDay = useDesignationDayAnswer(memo);
  return (
    <aside aria-label="Memo summary" className={cn(CONTAINER, 'pt-8 pb-6 sm:pt-10')}>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-12">
        <div className="min-w-0">
          <h2 data-testid="company-name" className="company display text-3xl [overflow-wrap:anywhere] sm:text-5xl">
            <span title={title}>{formatCompanyName(title)}</span>
            <span data-testid="company-number" className="number num mt-3 block font-mono text-sm font-normal tracking-normal text-muted-foreground">{memo.number}</span>
          </h2>
          {named ? null : (
            <p className="unnamed mt-2 text-sm text-muted-foreground">
              Name not in the register snapshot; <a href={`${REGISTER}${encodeURIComponent(memo.number)}`} className="link">see Companies House</a>.
            </p>
          )}
          <p className="status-line mt-3 max-w-[64ch] text-sm leading-relaxed text-muted-foreground">
            Screening memo. {companyStatus}{confirmed} owner{confirmed === 1 ? '' : 's'} confirmed at 25% or more, {possible} possible. Relate answered in {memo.totalMs.toFixed(0)} ms in this tab. Owners are listed through chains of up to {DEPTH} hops, and {regimeHopsPhrase}.
          </p>
          <p className="mt-8 text-lg font-semibold">{rulings.summary}.</p>
          <dl className="mt-4 grid max-w-3xl grid-cols-2 gap-3 md:grid-cols-4">
            <Verdict label="OFAC" ruling={rulings.ofac} />
            <Verdict label="UK" ruling={rulings.uk} />
            <Verdict label="EU" ruling={rulings.eu} />
            <Verdict label="UN" ruling={rulings.un} />
          </dl>
          {reason ? (
            <p data-testid="incomplete-summary" className="mt-3 max-w-[64ch] text-sm font-medium text-caution">
              {reason}
            </p>
          ) : null}
          {designationDay ? <DesignationDayLine answer={designationDay} /> : null}
          {rulings.finding.length ? (
            <Callout data-testid="designation-finding" className="mt-4 max-w-[64ch]">
              {rulings.finding.map((line) => <p key={line}>{line}</p>)}
            </Callout>
          ) : null}
          <ProofLines number={memo.number} />
        </div>
        <div className="lg:pt-2">
          <MemoExport memo={memo} rulings={rulings} />
        </div>
      </div>
    </aside>
  );
}
