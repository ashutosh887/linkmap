import { useState } from 'react';
import { DownloadIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Stamp } from '@/components/Stamp';
import { DEPTH } from '@/engine/memo';
import { buildMarkdown, loadStoreInfo } from '@/engine/markdown';
import type { Memo } from '@/engine/types';
import { incompleteCount } from '@/engine/incomplete';
import { formatCount } from '@/lib/format';
import { toneOf, type Rulings } from './rulingModel';

const REGISTER = 'https://find-and-update.company-information.service.gov.uk/company/';

const SECTIONS = [
  { id: 'ruling', label: 'Ruling' },
  { id: 'graph', label: 'Ownership graph' },
  { id: 'owners', label: 'Owners at 25%' },
  { id: 'one-away', label: 'One designation away' },
  { id: 'designation', label: 'Owners on designation date' },
  { id: 'loops', label: 'Ownership loops' },
  { id: 'flags', label: 'Register flags' },
  { id: 'control', label: 'Control paths' },
  { id: 'badge', label: 'Embed badge' },
  { id: 'cypher', label: 'Cypher' },
] as const;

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
      <Button id="download-memo" data-testid="download-memo" type="button" size="lg" className="h-10 w-full gap-2" onClick={() => void download()}>
        <DownloadIcon />
        Download screening memo
      </Button>
      <p className="mt-2 text-xs leading-relaxed text-ink-soft">
        Markdown with every statement and parameter, the store sha256, the snapshot date and the one command that reruns it.
      </p>
      <p role="status" className="mt-1 text-xs font-medium text-teal">{status}</p>
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <dt className="text-sm text-ink-soft">{label}</dt>
      <dd className="num font-heading text-xl font-semibold">{value}</dd>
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
  return (
    <aside aria-label="Memo summary" className="lg:sticky lg:top-20 lg:self-start">
      <div className="overflow-hidden rounded-md border border-rule bg-sheet">
        <div className="space-y-2 p-5">
          <p className="text-sm font-medium text-teal">Screening memo</p>
          <h2 data-testid="company-name" className="company font-heading text-[1.75rem] leading-[1.1] font-semibold [overflow-wrap:anywhere]">
            {title}
            <span data-testid="company-number" className="number num mt-1.5 block font-sans text-base font-normal text-ink-soft">{memo.number}</span>
          </h2>
          {named ? null : (
            <p className="unnamed text-sm text-ink-soft">
              Name not in the 1 Dec snapshot; <a href={`${REGISTER}${encodeURIComponent(memo.number)}`} className="text-teal underline underline-offset-2">see Companies House</a>.
            </p>
          )}
          <p className="status-line text-sm text-ink-soft">
            Screening memo. {companyStatus}{confirmed} owner{confirmed === 1 ? '' : 's'} confirmed at 25% or more, {possible} possible. Computed in {memo.totalMs.toFixed(0)} ms, depth cap {DEPTH} hops.
          </p>
        </div>
        {rulings.finding.length ? (
          <div data-testid="designation-finding" className="border-y border-review bg-review-tint px-5 py-3 text-sm font-medium text-ink">
            {rulings.finding.map((line) => <p key={line}>{line}</p>)}
          </div>
        ) : <Separator />}
        <div className="space-y-4 p-5">
          <div>
            <p className="mb-2 text-sm text-ink-soft">United States, OFAC 50 Percent Rule</p>
            <Stamp tone={toneOf(rulings.ofac.description.status)} size="lg" animate>{rulings.ofac.word}</Stamp>
          </div>
          <div>
            <p className="mb-2 text-sm text-ink-soft">United Kingdom, OFSI owned or controlled</p>
            <Stamp tone={toneOf(rulings.uk.description.status)} size="lg" animate>{rulings.uk.word}</Stamp>
          </div>
          <p className="text-sm font-medium">{rulings.summary}.</p>
          {incompleteCount(memo.incomplete) ? (
            <p data-testid="incomplete-summary" className="text-sm font-semibold text-review">
              INCOMPLETE for {incompleteCount(memo.incomplete)} reason{incompleteCount(memo.incomplete) === 1 ? '' : 's'}: see the ruling section.
            </p>
          ) : null}
        </div>
        <Separator />
        <dl className="divide-y divide-rule px-5 py-2">
          <Figure label="Owners at 25% or more" value={confirmed} />
          <Figure label="Possible owners" value={possible} />
          <Figure label="Owners on a list" value={listedOwners} />
          <Figure label="Links in this store" value={formatCount(memo.owners[0]?.witnessN ?? 0)} />
        </dl>
        <Separator />
        <div className="p-5">
          <DownloadButton number={memo.number} />
        </div>
        <Separator className="hidden lg:block" />
        <nav aria-label="Memo sections" className="hidden p-5 lg:block">
          <p className="mb-2 text-sm font-medium">On this page</p>
          <ul className="space-y-1 text-sm">
            {SECTIONS.map((section) => (
              <li key={section.id}>
                <a href={`#${section.id}`} className="text-ink-soft hover:text-teal hover:underline">{section.label}</a>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </aside>
  );
}
