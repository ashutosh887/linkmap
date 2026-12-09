import { useState } from 'react';
import { ClipboardCopyIcon, DownloadIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { buildMarkdown, loadStoreInfo } from '@/engine/markdown';
import type { Memo } from '@/engine/types';
import { site } from '@/content';
import { buildFilingNote } from './filingNote';
import { buildMemoJson } from './memoJson';
import type { Rulings } from './rulingModel';
import './memoPrint.css';

const save = (text: string, type: string, name: string) => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([text], { type }));
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
};

export const memoPermalink = (number: string) => `${site.liveUrl}/screen/${encodeURIComponent(number)}`;

export function MemoExport({ memo, rulings }: { memo: Memo; rulings: Rulings }) {
  const [status, setStatus] = useState('');
  const [copied, setCopied] = useState(false);
  const { number } = memo;

  const attempt = async (action: () => Promise<string>) => {
    try {
      setStatus(await action());
    } catch (error) {
      setStatus(`Export failed: ${error instanceof Error ? error.message : String(error)}`);
    }
  };

  const markdown = () => attempt(async () => {
    const text = buildMarkdown(number, await loadStoreInfo());
    save(text, 'text/markdown', `linkmap-memo-${number}.md`);
    window.__linkmap.lastMarkdown = text;
    return `Saved linkmap-memo-${number}.md`;
  });

  const json = () => attempt(async () => {
    const text = buildMemoJson(memo, rulings, await loadStoreInfo(), memoPermalink(number));
    save(text, 'application/json', `linkmap-memo-${number}.json`);
    window.__linkmap.lastJson = text;
    return `Saved linkmap-memo-${number}.json`;
  });

  const filingNote = () => attempt(async () => {
    const text = buildFilingNote(memo, rulings, await loadStoreInfo(), memoPermalink(number));
    window.__linkmap.lastFilingNote = text;
    await navigator.clipboard.writeText(text);
    return 'Filing note copied as plain text';
  });

  const copyLink = () => attempt(async () => {
    await navigator.clipboard.writeText(memoPermalink(number));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
    return 'Link to this memo copied';
  });

  return (
    <>
    <p data-print="only" data-testid="print-footer" className="text-sm">{site.disclaimer} Rerun or share: {memoPermalink(number)}</p>
    <div data-print="hide">
      <Button id="download-memo" data-testid="download-memo" type="button" className="h-11 w-full gap-2" onClick={() => void markdown()}>
        <DownloadIcon />
        Download screening memo
      </Button>
      <div className="mt-2 grid grid-cols-3 gap-2">
        <Button type="button" variant="outline" data-testid="export-json" className="h-11 gap-1.5 px-2" onClick={() => void json()}>
          JSON
        </Button>
        <Button type="button" variant="outline" data-testid="export-print" className="h-11 gap-1.5 px-2" onClick={() => window.print()}>
          PDF
        </Button>
        <Button type="button" variant="outline" data-testid="export-link" className="h-11 gap-1.5 px-2" onClick={() => void copyLink()}>
          {copied ? 'Copied' : 'Link'}
        </Button>
      </div>
      <Button type="button" variant="outline" data-testid="export-filing-note" className="mt-2 h-11 w-full gap-2" onClick={() => void filingNote()}>
        <ClipboardCopyIcon />
        Copy as filing note
      </Button>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        The filing note is plain text with the result under each regime, the ownership chain, the register pages and the Cypher statements it cites. The Markdown and JSON files add every statement, the sha256 of the database file and the command that reruns the memo.
      </p>
      <p role="status" data-testid="export-status" className="mt-1 min-h-5 text-sm">{status}</p>
    </div>
    </>
  );
}
