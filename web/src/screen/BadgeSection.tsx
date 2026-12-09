import { useEffect, useMemo, useState } from 'react';
import { CopyIcon, DownloadIcon } from 'lucide-react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Button } from '@/components/ui/button';
import { badgeDataUrl, badgeSnippets, badgeSvg, type BadgeSegment } from '@/engine/badge';
import { incompleteCount } from '@/engine/incomplete';
import { loadStoreInfo } from '@/engine/markdown';
import type { Memo } from '@/engine/types';
import { MemoSection } from './MemoSection';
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
      { text: `OFAC ${rulings.ofac.short}`, tone: ruled(rulings.ofac.description.status) },
      { text: `UK ${rulings.uk.short}`, tone: ruled(rulings.uk.description.status) },
      { text: `EU ${rulings.eu.short}`, tone: rulings.eu.loaded ? ruled(rulings.eu.description.status) : 'label' },
      { text: `UN ${rulings.un.short}`, tone: 'label' },
      ...(incomplete ? [{ text: 'INCOMPLETE', tone: 'possible' } satisfies BadgeSegment] : []),
      { text: snapshot, tone: 'label' },
    ];
    const built = badgeSvg(memo.number, segments);
    const description = `LinkMap screening lead for company ${memo.number}: OFAC ${rulings.ofac.short}, UK ${rulings.uk.short}, EU ${rulings.eu.short}, UN ${rulings.un.short}${incomplete ? ', INCOMPLETE' : ''}, ${snapshot}`;
    return { svg: built, alt: description, snippets: badgeSnippets(memo.number, built, `${SITE}/screen/${encodeURIComponent(memo.number)}`, description) };
  }, [memo.number, rulings, incomplete, snapshot]);
  const copy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setStatus(`${label} copied`);
    } catch {
      setStatus('Copy failed. Select the snippet and copy it by hand.');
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
    <MemoSection
      id="badge"
      testId="badge"
      title="A badge with the answer, to embed"
      lede="Show this memo's four results in a README or a wiki page. The badge carries the register snapshot date and never updates."
    >
      <div tabIndex={0} role="region" aria-label="Badge preview" className="max-w-full overflow-x-auto focus-visible:outline-2 focus-visible:outline-foreground"><p className="inline-block border border-border px-4 py-3"><img src={badgeDataUrl(svg)} alt={alt} height={24} data-testid="badge-image" className="h-6 w-auto max-w-none" /></p></div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button type="button" variant="outline" className="gap-2" onClick={() => void copy('HTML snippet', snippets.html)}><CopyIcon />Copy HTML</Button>
        <Button type="button" variant="outline" className="gap-2" onClick={() => void copy('Markdown snippet', snippets.markdown)}><CopyIcon />Copy Markdown</Button>
        <Button type="button" variant="outline" className="gap-2" onClick={download}><DownloadIcon />Download SVG</Button>
      </div>
      <p role="status" className="mt-2 min-h-5 text-sm">{status}</p>
      <Accordion className="mt-2 max-w-prose">
        <AccordionItem value="notes" className="border-0">
          <AccordionTrigger className="min-h-11 py-2 font-sans text-sm">Limits of the badge</AccordionTrigger>
          <AccordionContent className="text-sm leading-relaxed text-muted-foreground">
            The badge does not change when a party is designated or the register changes later, so treat an old badge as stale. It links to /screen/{memo.number}. It is a screening lead, not legal advice. When the memo is INCOMPLETE, the badge shows its results in amber. GitHub strips inline data images from README files, so download the SVG and commit it there. The HTML snippet works on any page that shows inline images.
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </MemoSection>
  );
}
