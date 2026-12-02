import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownIcon, ArrowUpIcon, DownloadIcon, FileUpIcon, LockIcon } from 'lucide-react';
import { Seo } from '@/components/Seo';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ROUTES } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { loadStoreInfo } from '@/engine/markdown';
import { ensureEngine, useEngine } from '@/engine/store';
import { portfolioSamples } from '@/content/portfolio';
import { PORTFOLIO_LIMIT, parseCompanyList, screenPortfolio, type PortfolioProgress, type PortfolioRow } from '@/portfolio/screenPortfolio';
import { RISK_ORDER, RISK_WORDS, buildPortfolioCsv, buildPortfolioMarkdown, download, ofacText, riskOf, ukText, type RiskLevel } from '@/portfolio/report';

type SortKey = 'number' | 'name' | 'risk' | 'ofac' | 'uk' | 'flags' | 'loops';
type Filter = RiskLevel | 'all';

const OFAC_RANK = { blocked: 0, 'possibly blocked': 1, none: 2 } as const;
const UK_RANK = { 'owned or controlled': 0, 'possibly owned': 1, none: 2 } as const;

const compare: Record<SortKey, (a: PortfolioRow, b: PortfolioRow) => number> = {
  number: (a, b) => (a.number < b.number ? -1 : a.number > b.number ? 1 : 0),
  name: (a, b) => (a.name ?? '').localeCompare(b.name ?? ''),
  risk: (a, b) => RISK_ORDER.indexOf(riskOf(a)) - RISK_ORDER.indexOf(riskOf(b)),
  ofac: (a, b) => OFAC_RANK[a.ofac] - OFAC_RANK[b.ofac] || (b.ofacHi ?? 0) - (a.ofacHi ?? 0),
  uk: (a, b) => UK_RANK[a.uk] - UK_RANK[b.uk],
  flags: (a, b) => b.flags - a.flags,
  loops: (a, b) => b.loops - a.loops,
};

const COLUMNS: { key: SortKey; label: string; className?: string }[] = [
  { key: 'number', label: 'Number' },
  { key: 'name', label: 'Company' },
  { key: 'risk', label: 'Result' },
  { key: 'ofac', label: 'OFAC 50%' },
  { key: 'uk', label: 'UK owned or controlled' },
  { key: 'flags', label: 'Flags', className: 'text-right' },
  { key: 'loops', label: 'Loops', className: 'text-right' },
];

const RISK_STYLES: Record<RiskLevel, string> = {
  hit: 'border-stamp bg-stamp-tint text-stamp',
  review: 'border-review bg-review-tint text-review',
  clear: 'border-clear bg-clear-tint text-clear',
  missing: 'border-rule text-ink-soft',
};

const median = (values: number[]) => {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle]! : (sorted[middle - 1]! + sorted[middle]!) / 2;
};

const stamp = (date: Date) => date.toISOString().slice(0, 10);

export default function Portfolio() {
  const engine = useEngine();
  const [text, setText] = useState('');
  const [progress, setProgress] = useState<PortfolioProgress | null>(null);
  const [running, setRunning] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<{ key: SortKey; ascending: boolean }>({ key: 'risk', ascending: true });
  const runId = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const parsed = useMemo(() => parseCompanyList(text), [text]);

  useEffect(() => {
    ensureEngine().catch(() => undefined);
    return () => {
      runId.current += 1;
    };
  }, []);

  const start = useCallback(async (numbers: string[]) => {
    if (!numbers.length) return;
    const id = ++runId.current;
    setRunning(true);
    setFailure(null);
    setFilter('all');
    setSearch('');
    try {
      await screenPortfolio(numbers, (next) => {
        if (id !== runId.current) return;
        window.__linkmap.portfolio = next;
        setProgress(next);
      }, () => id !== runId.current);
    } catch (error) {
      if (id === runId.current) setFailure(error instanceof Error ? error.message : String(error));
    } finally {
      if (id === runId.current) setRunning(false);
    }
  }, []);

  const stop = () => {
    runId.current += 1;
    setRunning(false);
  };

  const readFile = async (file: File) => setText(await file.text());

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files[0];
    if (file) readFile(file);
    else setText(event.dataTransfer.getData('text/plain'));
  };

  const loadSamples = () => {
    const list = portfolioSamples.join('\n');
    setText(list);
    start(portfolioSamples);
  };

  const rows = useMemo(() => {
    const all = progress?.rows ?? [];
    const needle = search.trim().toLowerCase();
    const shown = all.filter((row) => (filter === 'all' || riskOf(row) === filter)
      && (!needle || row.number.toLowerCase().includes(needle) || (row.name ?? '').toLowerCase().includes(needle)));
    const order = compare[sort.key];
    return shown.sort((a, b) => (sort.ascending ? 1 : -1) * order(a, b) || compare.number(a, b));
  }, [progress, filter, search, sort]);

  const counts = useMemo(() => {
    const tally = { all: 0, hit: 0, review: 0, clear: 0, missing: 0 } as Record<Filter, number>;
    for (const row of progress?.rows ?? []) {
      tally.all += 1;
      tally[riskOf(row)] += 1;
    }
    return tally;
  }, [progress]);

  const saveMarkdown = async () => {
    if (!progress) return;
    const now = new Date();
    const info = await loadStoreInfo().catch(() => null);
    download(`linkmap-portfolio-${stamp(now)}.md`, buildPortfolioMarkdown(progress, info, now), 'text/markdown');
  };

  const saveCsv = () => {
    if (!progress) return;
    download(`linkmap-portfolio-${stamp(new Date())}.csv`, buildPortfolioCsv(progress), 'text/csv');
  };

  const toggleSort = (key: SortKey) => setSort((current) => ({ key, ascending: current.key === key ? !current.ascending : true }));
  const fraction = progress && progress.total ? progress.completed / progress.total : 0;
  const perCompany = median((progress?.rows ?? []).map((row) => row.ms));

  return (
    <>
      <Seo route={ROUTES.portfolio} />
      <PageHeader title="Screen a portfolio">
        <p>Paste or drop a list of up to {PORTFOLIO_LIMIT} UK company numbers. Each one gets the same OFAC 50% and UK owned-or-controlled ruling as its single-company memo, with register flags and ownership loops, and the table links to every memo.</p>
      </PageHeader>
      <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
        <p id="portfolio-privacy" className="flex items-start gap-2 rounded-md border border-teal-mid/40 bg-teal-mid/5 px-4 py-3 text-[0.95rem]">
          <LockIcon className="mt-0.5 size-4 shrink-0 text-teal" aria-hidden="true" />
          <span>Nothing is uploaded. Your list stays in this browser tab: the page downloads public register shards and runs every Cypher statement locally in Relate compiled to WebAssembly.</span>
        </p>

        <section aria-labelledby="portfolio-input-title" className="space-y-3">
          <h2 id="portfolio-input-title" className="font-heading text-2xl font-semibold">Your companies</h2>
          <div
            onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn('rounded-md border-2 border-dashed border-rule p-3 transition-colors', dragging && 'border-teal-mid bg-teal-mid/5')}
          >
            <label htmlFor="portfolio-input" className="mb-2 block text-sm text-ink-soft">One number per line, or a CSV with a column named number or company_number. Drop a file here or paste.</label>
            <Textarea
              id="portfolio-input"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={'number\n02873779\n1126618\nSC123456'}
              spellCheck={false}
              className="max-h-72 min-h-40 overflow-y-auto font-mono text-sm"
            />
          </div>
          <p id="portfolio-parsed" className="text-sm text-ink-soft" aria-live="polite">
            {parsed.numbers.length} compan{parsed.numbers.length === 1 ? 'y' : 'ies'} ready
            {parsed.duplicates ? `, ${parsed.duplicates} duplicate${parsed.duplicates === 1 ? '' : 's'} removed` : ''}
            {parsed.skipped.length ? `, ${parsed.skipped.length} line${parsed.skipped.length === 1 ? '' : 's'} skipped (not a company number: ${parsed.skipped.slice(0, 3).join(', ')}${parsed.skipped.length > 3 ? ', ...' : ''})` : ''}
            {parsed.truncated ? `, ${parsed.truncated} over the ${PORTFOLIO_LIMIT} cap left out` : ''}.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button id="portfolio-run" size="lg" className="h-11 px-5" disabled={running || !parsed.numbers.length} onClick={() => start(parsed.numbers)}>Screen {parsed.numbers.length || ''} {parsed.numbers.length === 1 ? 'company' : 'companies'}</Button>
            <Button id="portfolio-sample" size="lg" variant="outline" className="h-11 px-5" disabled={running} onClick={loadSamples}>Load {portfolioSamples.length} sample companies</Button>
            <Button size="lg" variant="outline" className="h-11 px-5" disabled={running} onClick={() => fileInput.current?.click()}><FileUpIcon />Choose a file</Button>
            <input ref={fileInput} id="portfolio-file" type="file" accept=".csv,.tsv,.txt,text/csv,text/plain" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) readFile(file); event.target.value = ''; }} />
            {running ? <Button size="lg" variant="ghost" className="h-11 px-5" onClick={stop}>Stop</Button> : null}
          </div>
        </section>

        {failure ? (
          <Alert variant="destructive">
            <AlertTitle>Screening stopped</AlertTitle>
            <AlertDescription>{failure}. Rows screened so far are kept; press Screen to run the list again.</AlertDescription>
          </Alert>
        ) : null}

        {progress ? (
          <section aria-labelledby="portfolio-results-title" className="space-y-4">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 id="portfolio-results-title" className="font-heading text-2xl font-semibold">Results</h2>
                <p id="portfolio-status" className="text-sm text-ink-soft" aria-live="polite">
                  {progress.done ? 'Screened' : 'Screening'} {progress.completed} of {progress.total} in {(progress.ms / 1000).toFixed(1)} s
                  {progress.completed ? `, median ${perCompany.toFixed(0)} ms a company` : ''}, {progress.shardFetches} shard download{progress.shardFetches === 1 ? '' : 's'} for {progress.shards} shard{progress.shards === 1 ? '' : 's'}.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button id="portfolio-download-md" variant="outline" disabled={!progress.done} onClick={saveMarkdown}><DownloadIcon />Download report</Button>
                <Button id="portfolio-download-csv" variant="outline" disabled={!progress.done} onClick={saveCsv}><DownloadIcon />CSV</Button>
              </div>
            </div>
            <div className="h-1.5 overflow-hidden rounded bg-rule" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.completed} aria-label="Screening progress">
              <div className="h-full bg-teal-mid transition-[width]" style={{ width: `${(fraction * 100).toFixed(1)}%` }} />
            </div>
            {engine.kind === 'loading' && !progress.completed ? <p className="text-sm text-ink-soft">Starting the Relate engine in your browser.</p> : null}
            <div className="flex flex-wrap items-center gap-2">
              {(['all', ...RISK_ORDER] as Filter[]).map((level) => (
                <button
                  key={level}
                  type="button"
                  data-filter={level}
                  aria-pressed={filter === level}
                  onClick={() => setFilter(level)}
                  className={cn('rounded-full border px-3 py-1 text-sm', filter === level ? 'border-ink bg-ink text-paper' : 'border-rule text-ink-soft hover:text-ink')}
                >
                  {level === 'all' ? 'All' : RISK_WORDS[level]} <span className="num">{counts[level]}</span>
                </button>
              ))}
              <Input aria-label="Filter by number or name" placeholder="Filter by number or name" value={search} onChange={(event) => setSearch(event.target.value)} className="ml-auto h-9 w-full sm:w-64" />
            </div>
            <div className="overflow-x-auto rounded-md border border-rule">
              <table id="portfolio-table" className="w-full min-w-[46rem] text-left text-sm">
                <thead className="bg-muted/60">
                  <tr>
                    {COLUMNS.map((column) => (
                      <th key={column.key} scope="col" aria-sort={sort.key === column.key ? (sort.ascending ? 'ascending' : 'descending') : 'none'} className={cn('px-3 py-2 font-medium', column.className)}>
                        <button type="button" onClick={() => toggleSort(column.key)} className="inline-flex items-center gap-1 hover:text-teal">
                          {column.label}
                          {sort.key === column.key ? (sort.ascending ? <ArrowUpIcon className="size-3.5" /> : <ArrowDownIcon className="size-3.5" />) : null}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {rows.map((row) => {
                    const risk = riskOf(row);
                    return (
                      <tr key={row.number} data-number={row.number} data-risk={risk}>
                        <td className="px-3 py-2 font-mono">
                          {row.found ? <Link to={`/screen/${row.number}`} className="text-teal underline underline-offset-2">{row.number}</Link> : row.number}
                        </td>
                        <td className="px-3 py-2">{row.found ? (row.name ?? <span className="text-ink-soft">Name not in the snapshot</span>) : <span className="text-ink-soft">Not in the register snapshot</span>}</td>
                        <td className="px-3 py-2"><span className={cn('inline-block rounded border px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap', RISK_STYLES[risk])}>{RISK_WORDS[risk]}</span></td>
                        <td className="px-3 py-2">{ofacText(row)}</td>
                        <td className="px-3 py-2">{ukText(row)}</td>
                        <td className="num px-3 py-2 text-right" title={[...new Set(row.flagTypes)].join(', ')}>{row.found ? row.flags : ''}</td>
                        <td className="num px-3 py-2 text-right">{row.found ? row.loops : ''}</td>
                      </tr>
                    );
                  })}
                  {!rows.length ? <tr><td colSpan={COLUMNS.length} className="px-3 py-6 text-center text-ink-soft">{progress.rows.length ? 'No rows match this filter.' : 'Waiting for the first result.'}</td></tr> : null}
                </tbody>
              </table>
            </div>
            <p className="text-sm text-ink-soft">Sanctions hit: blocked under the OFAC 50% rule, owned or controlled under the UK test, or listed directly. To review: possibly blocked or possibly owned, a register flag, or an ownership loop. Open a number for the full memo with chains, matched list entries and Cypher.</p>
          </section>
        ) : null}
      </div>
    </>
  );
}
