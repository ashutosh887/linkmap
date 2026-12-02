import { useEffect, useMemo, useState } from 'react';
import { CopyIcon, DownloadIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { badgeDataUrl, badgeSnippets, badgeSvg, type BadgeSegment } from '@/engine/badge';
import { incompleteCount } from '@/engine/incomplete';
import { loadStoreInfo } from '@/engine/markdown';
import type { Memo } from '@/engine/types';
import type { Rulings } from './rulingModel';

const TONE = { blocked: 'blocked', possible: 'possible', ok: 'clear' } as const;
const SITE = 'https://trylinkmap.vercel.app';

export function BadgeSection({ memo, rulings }: { memo: Memo; rulings: Rulings }) {
  const [status, setStatus] = useState('');
  const [snapshot, setSnapshot] = useState('snapshot date unavailable');
  useEffect(() => {
    let current = true;
    loadStoreInfo().then((info) => current && setSnapshot(`snapshot ${info.snapshot_date}`)).catch(() => undefined);
    return () => { current = false; };
  }, []);
  const incomplete = incompleteCount(memo.incomplete) > 0;
  const { svg, alt, snippets } = useMemo(() => {
    const ruled = (status: keyof typeof TONE) => (incomplete && status === 'ok' ? 'possible' : TONE[status]);
    const segments: BadgeSegment[] = [
      { text: `LinkMap ${memo.number}`, tone: 'label' },
      { text: `OFAC ${rulings.ofac.word}`, tone: ruled(rulings.ofac.description.status) },
      { text: `UK ${rulings.uk.word}`, tone: ruled(rulings.uk.description.status) },
      ...(incomplete ? [{ text: 'INCOMPLETE', tone: 'possible' } satisfies BadgeSegment] : []),
      { text: snapshot, tone: 'label' },
    ];
    const built = badgeSvg(memo.number, segments);
    const description = `LinkMap screening lead for company ${memo.number}: OFAC ${rulings.ofac.word}, UK ${rulings.uk.word}${incomplete ? ', INCOMPLETE' : ''}, ${snapshot}`;
    return { svg: built, alt: description, snippets: badgeSnippets(memo.number, built, `${SITE}/screen/${memo.number}`, description) };
  }, [memo.number, rulings, incomplete, snapshot]);
  const copy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(`${label} copied`);
    } catch {
      setStatus('Copy failed: select the snippet and copy it by hand');
    }
  };
  const download = () => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
    link.download = `linkmap-badge-${memo.number}.svg`;
    document.body.append(link);
    link.click();
    link.remove();
    setStatus(`Saved linkmap-badge-${memo.number}.svg`);
  };
  return (
    <section id="badge" aria-labelledby="badge-title" data-testid="badge" className="scroll-mt-20">
      <h3 id="badge-title" className="font-heading text-2xl">Embed this verdict</h3>
      <p className="mt-1 max-w-prose text-sm text-ink-soft">
        A small badge of this memo's two results as of the register snapshot date printed on it, drawn in your browser. It never updates: a later designation or register change is not reflected, so treat an old badge as stale. It links to /screen/{memo.number}. A screening lead, not legal advice.
        When the memo is INCOMPLETE, the badge shows the results in amber, because the screen did not reach every owner.
        GitHub strips inline data images from README files: download the SVG and commit it there. The HTML snippet works wherever inline images are allowed.
      </p>
      <p className="mt-3"><img src={badgeDataUrl(svg)} alt={alt} height={24} data-testid="badge-image" /></p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="gap-2" onClick={() => void copy('HTML snippet', snippets.html)}><CopyIcon />Copy HTML</Button>
        <Button type="button" variant="outline" className="gap-2" onClick={() => void copy('Markdown snippet', snippets.markdown)}><CopyIcon />Copy Markdown</Button>
        <Button type="button" variant="outline" className="gap-2" onClick={download}><DownloadIcon />Download SVG</Button>
      </div>
      <p role="status" className="mt-2 text-xs font-medium text-teal">{status}</p>
    </section>
  );
}
