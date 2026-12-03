import { useState } from 'react';
import { DownloadIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DEPTH } from '@/engine/memo';
import { buildMarkdown, loadStoreInfo } from '@/engine/markdown';
import type { Memo } from '@/engine/types';
import { incompleteCount } from '@/engine/incomplete';
import { formatCount } from '@/lib/format';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Stamp } from '@/components/Stamp';
import { toneOf, type Ruling, type Rulings } from './rulingModel';

const REGISTER = 'https://find-and-update.company-information.service.gov.uk/company/';

function DownloadButton({ number }: { number: string }) {
  const [status, setStatus] = useState('');
  const download = async () => {
    try {
      const markdown = buildMarkdown(number, await loadStoreInfo());
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([markdown], { type: 'text/markdown' }));
      link.download = `linkmap-memo-${number}.md`;
      document.body.append(link);
      link.click();
      link.remove();
      window.__linkmap.lastMarkdown = markdown;
      setStatus(`Saved linkmap-memo-${number}.md`);
    } catch (error) {
      setStatus(`Download failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  return (
    <div>
      <Button id="download-memo" data-testid="download-memo" type="button" className="h-11 w-full gap-2" onClick={() => void download()}>
        <DownloadIcon />
        Download screening memo
      </Button>
      <p className="mt-2 hidden text-xs leading-relaxed text-muted-foreground lg:block">
        Markdown with every statement and parameter, the store sha256, the snapshot date and the one command that reruns it.
      </p>
      <p role="status" className="mt-1 text-sm text-primary">{status}</p>
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="num font-heading text-lg font-semibold">{value}</dd>
    </div>
  );
}

function RulingRow({ label, ruling }: { label: string; ruling: Ruling }) {
  return (
    <div className="flex flex-col items-start gap-1.5 py-2">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd data-tone={ruling.description.status}>
        <Stamp tone={toneOf(ruling.description.status)} size="lg">{ruling.short}</Stamp>
        {ruling.caveat ? <span className="mt-1 block text-xs text-caution">{ruling.word}</span> : null}
      </dd>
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
            {title}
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
        <dl className="divide-y divide-border rounded-lg bg-muted/60 px-3">
          <RulingRow label="United States, OFAC 50 Percent Rule" ruling={rulings.ofac} />
          <RulingRow label="United Kingdom, OFSI owned or controlled" ruling={rulings.uk} />
        </dl>
        {rulings.finding.length ? (
          <div data-testid="designation-finding" className="mt-3 space-y-1 rounded-lg bg-caution-soft px-3 py-2 text-sm text-foreground">
            {rulings.finding.map((line) => <p key={line}>{line}</p>)}
          </div>
        ) : null}
        {gaps ? (
          <p data-testid="incomplete-summary" className="mt-3 text-sm font-medium text-caution">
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
        <DownloadButton number={memo.number} />
      </CardContent>
    </Card>
    </aside>
  );
}
