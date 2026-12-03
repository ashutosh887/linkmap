import { DEPTH } from '@/engine/memo';
import { MemoExport } from './MemoExport';
import type { Memo } from '@/engine/types';
import { incompleteCount } from '@/engine/incomplete';
import { formatCount } from '@/lib/format';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { formatCompanyName } from '@/lib/companyName';
import { Stamp } from '@/components/Pill';
import { Callout } from '@/components/Callout';
import { toneOf, type Ruling, type Rulings } from './rulingModel';

const REGISTER = 'https://find-and-update.company-information.service.gov.uk/company/';

function Figure({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="num font-heading text-lg font-semibold">{value}</dd>
    </div>
  );
}

const SOURCE: Record<string, string> = {
  OFAC: 'US Treasury SDN list',
  UK: 'UK sanctions list',
  EU: 'EU consolidated list',
  UN: 'UN Security Council list',
};

function StatusLine({ label, ruling }: { label: string; ruling: Ruling }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2.5" data-tone={ruling.description.status}>
      <dt className="min-w-0">
        <span className="block text-sm font-medium">{label}</span>
        <span className="block text-sm text-muted-foreground">{ruling.loaded ? SOURCE[label] : 'Not in the published store'}</span>
      </dt>
      <dd><Stamp tone={ruling.caveat || !ruling.loaded ? 'neutral' : toneOf(ruling.description.status)}>{ruling.caveat ? 'Incomplete' : ruling.short}</Stamp></dd>
    </div>
  );
}

export function SummaryPanel({ memo, rulings }: { memo: Memo; rulings: Rulings }) {
  const named = Boolean(memo.company?.name);
  const title = memo.company?.name ?? `Company ${memo.number}`;
  const confirmed = memo.owners.filter((owner) => owner.verdict === 'confirmed').length;
  const possible = memo.owners.filter((owner) => owner.verdict === 'possible').length;
  const listedOwners = memo.owners.filter((owner) => owner.listings.length || owner.ukListings.length).length;
  const companyStatus = memo.company?.status ? `${memo.company.status}. ` : '';
  const gaps = incompleteCount(memo.incomplete);
  return (
    <aside aria-label="Memo summary">
    <Card className="gap-5 shadow-none">
      <CardHeader>
        <CardTitle>
          <h2 data-testid="company-name" className="company text-2xl leading-tight font-semibold [overflow-wrap:anywhere]">
            <span title={title}>{formatCompanyName(title)}</span>
            <span data-testid="company-number" className="number num mt-2 block font-mono text-sm font-normal text-muted-foreground">{memo.number}</span>
          </h2>
        </CardTitle>
        {named ? null : (
          <CardDescription className="unnamed">
            Name not in the 1 Dec snapshot; <a href={`${REGISTER}${encodeURIComponent(memo.number)}`} className="link">see Companies House</a>.
          </CardDescription>
        )}
        <CardDescription className="status-line mt-1 leading-relaxed">
          Screening memo. {companyStatus}{confirmed} owner{confirmed === 1 ? '' : 's'} confirmed at 25% or more, {possible} possible. Computed in {memo.totalMs.toFixed(0)} ms, depth cap {DEPTH} hops.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="divide-y divide-border rounded-lg border border-border px-3">
          <StatusLine label="OFAC" ruling={rulings.ofac} />
          <StatusLine label="UK" ruling={rulings.uk} />
          <StatusLine label="EU" ruling={rulings.eu} />
          <StatusLine label="UN" ruling={rulings.un} />
        </dl>
        {rulings.finding.length ? (
          <Callout tone="caution" data-testid="designation-finding" className="mt-3">
            {rulings.finding.map((line) => <p key={line}>{line}</p>)}
          </Callout>
        ) : null}
        {gaps ? (
          <p data-testid="incomplete-summary" className="mt-3 text-sm font-medium">
            INCOMPLETE for {gaps} reason{gaps === 1 ? '' : 's'}: see the ruling section.
          </p>
        ) : null}
      </CardContent>
      <CardContent>
        <Separator />
        <dl className="mt-2">
          <Figure label="Owners at 25% or more" value={confirmed} />
          <Figure label="Possible owners" value={possible} />
          <Figure label="Owners on a list" value={listedOwners} />
          <Figure label="Links in this store" value={formatCount(memo.owners[0]?.witnessN ?? 0)} />
        </dl>
      </CardContent>
      <CardContent>
        <MemoExport memo={memo} rulings={rulings} />
      </CardContent>
    </Card>
    </aside>
  );
}
