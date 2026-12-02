import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon, DownloadIcon, FileUpIcon, LockIcon, SearchIcon, UploadIcon } from 'lucide-react';
import { Seo } from '@/components/Seo';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { ROUTES } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { loadStoreInfo } from '@/engine/markdown';
import { ensureEngine, useEngine } from '@/engine/store';
import { portfolioSamples } from '@/content/portfolio';
import { PORTFOLIO_LIMIT, parseCompanyList, screenPortfolio, type PortfolioProgress, type PortfolioRow } from '@/portfolio/screenPortfolio';
import { RISK_ORDER, RISK_WORDS, buildPortfolioCsv, buildPortfolioMarkdown, download, ofacText, riskOf, summarise, ukText, type RiskLevel } from '@/portfolio/report';

type SortKey = 'number' | 'name' | 'risk' | 'ofac' | 'uk' | 'flags' | 'loops' | 'incomplete';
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
  incomplete: (a, b) => Number(b.incomplete) - Number(a.incomplete),
};

const COLUMNS: { key: SortKey; label: string; className?: string }[] = [
  { key: 'number', label: 'Number' },
  { key: 'name', label: 'Company' },
  { key: 'risk', label: 'Result' },
  { key: 'ofac', label: 'OFAC 50%' },
  { key: 'uk', label: 'UK owned or controlled' },
  { key: 'flags', label: 'Flags', className: 'text-right' },
  { key: 'loops', label: 'Loops', className: 'text-right' },
  { key: 'incomplete', label: 'Incomplete' },
];

const RISK_STYLES: Record<RiskLevel, string> = {
  hit: 'border-stamp bg-stamp-tint text-stamp',
  review: 'border-review bg-review-tint text-review',
  incomplete: 'border-review bg-review-tint text-review',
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

  const summary = useMemo(() => summarise(progress?.rows ?? []), [progress]);
  const counts: Record<Filter, number> = { all: summary.total, ...summary.risk };
  const summaryItems = [
    { label: 'OFAC blocked', count: summary.ofacBlocked },
    { label: 'OFAC possibly blocked', count: summary.ofacPossible },
    { label: 'UK owned or controlled', count: summary.ukOwned },
    { label: 'UK possibly owned', count: summary.ukPossible },
    { label: 'Incomplete', count: summary.incomplete },
  ];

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
        <p>Paste, drop or choose a list of up to {PORTFOLIO_LIMIT} UK company numbers. Each gets the OFAC 50% and UK owned-or-controlled ruling, register flags and ownership loops.</p>
      </PageHeader>
      <div className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6">
        <section aria-labelledby="portfolio-input-title" className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
          <div className="space-y-4">
            <h2 id="portfolio-input-title" className="font-heading text-2xl font-semibold">Your companies</h2>
            <div
              onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={cn('border border-dashed border-ink-soft bg-sheet p-4 transition-colors', dragging && 'border-teal-mid bg-teal-mid/10')}
            >
              <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                <UploadIcon aria-hidden className="size-6 text-teal" />
                <p className="min-w-0 flex-1 basis-48 text-sm">
                  <span className="block font-medium">Drop a CSV or text file here</span>
                  <span className="text-ink-soft">One number per line, or a column named number or company_number.</span>
                </p>
                <Button variant="outline" disabled={running} onClick={() => fileInput.current?.click()}><FileUpIcon />Choose a file</Button>
                <Button id="portfolio-sample" variant="outline" disabled={running} onClick={loadSamples}>Use {portfolioSamples.length} sample companies</Button>
                <input ref={fileInput} id="portfolio-file" type="file" tabIndex={-1} aria-hidden="true" aria-label="Choose a company list file" accept=".csv,.tsv,.txt,text/csv,text/plain" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) readFile(file); event.target.value = ''; }} />
              </div>
              <label htmlFor="portfolio-input" className="mt-4 mb-1.5 block text-sm font-medium">Or paste numbers</label>
              <Textarea
                id="portfolio-input"
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder={'02873779\n1126618\nSC123456'}
                spellCheck={false}
                rows={5}
                className="max-h-56 min-h-28 overflow-y-auto bg-background font-mono text-sm"
              />
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <Button id="portfolio-run" size="lg" className="h-11 px-5" disabled={running || !parsed.numbers.length} onClick={() => start(parsed.numbers)}>Screen {parsed.numbers.length || ''} {parsed.numbers.length === 1 ? 'company' : 'companies'}</Button>
              {running ? <Button size="lg" variant="outline" className="h-11 px-5" onClick={stop}>Stop</Button> : null}
              <p id="portfolio-parsed" className="min-w-0 flex-1 text-sm text-ink-soft" aria-live="polite">
                {parsed.numbers.length} compan{parsed.numbers.length === 1 ? 'y' : 'ies'} ready
                {parsed.duplicates ? `, ${parsed.duplicates} duplicate${parsed.duplicates === 1 ? '' : 's'} removed` : ''}
                {parsed.skipped.length ? `, ${parsed.skipped.length} line${parsed.skipped.length === 1 ? '' : 's'} skipped (not a company number: ${parsed.skipped.slice(0, 3).join(', ')}${parsed.skipped.length > 3 ? ', ...' : ''})` : ''}
                {parsed.truncated ? `, ${parsed.truncated} over the ${PORTFOLIO_LIMIT} cap left out` : ''}.
              </p>
            </div>
          </div>
          <Alert id="portfolio-privacy" className="self-start border-rule bg-sheet lg:mt-12">
            <LockIcon aria-hidden />
            <AlertTitle>Nothing is uploaded</AlertTitle>
            <AlertDescription>Your list stays in this tab. The page downloads public register shards and runs every Cypher statement here, in Relate compiled to WebAssembly.</AlertDescription>
          </Alert>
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
                <Button id="portfolio-download-csv" variant="outline" disabled={!progress.done} onClick={saveCsv}><DownloadIcon />Download verdicts CSV</Button>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <div className="h-2 flex-1 overflow-hidden bg-rule" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.completed} aria-label="Screening progress">
                <div className="h-full bg-teal transition-[width]" style={{ width: `${(fraction * 100).toFixed(1)}%` }} />
              </div>
              <span className="num w-12 text-right text-sm text-ink-soft">{Math.round(fraction * 100)}%</span>
            </div>
            {engine.kind === 'loading' && !progress.completed ? <p className="text-sm text-ink-soft">Starting the Relate engine in your browser.</p> : null}
            <ul id="portfolio-summary" aria-label="Verdict counts, updated as results arrive" className="flex flex-wrap gap-x-6 gap-y-1 border-y border-rule py-2 text-sm">
              {summaryItems.map((item) => (
                <li key={item.label} data-summary={item.label} className="flex items-baseline gap-2">
                  <span className="text-ink-soft">{item.label}</span>
                  <span className="num font-semibold">{item.count}</span>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <div role="group" aria-label="Filter by result" className="inline-flex flex-wrap border border-rule bg-sheet">
                {(['all', ...RISK_ORDER] as Filter[]).map((level) => (
                  <button
                    key={level}
                    type="button"
                    data-filter={level}
                    aria-pressed={filter === level}
                    onClick={() => setFilter(level)}
                    className={cn('min-h-11 border-r border-rule px-3 text-sm last:border-r-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-teal', filter === level ? 'bg-ink font-medium text-paper' : 'text-ink-soft hover:bg-muted hover:text-ink')}
                  >
                    {level === 'all' ? 'All' : RISK_WORDS[level]} <span className="num ml-1">{counts[level]}</span>
                  </button>
                ))}
              </div>
              <div className="relative ml-auto w-full sm:w-64">
                <SearchIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-soft" />
                <Input aria-label="Filter by number or name" placeholder="Filter by number or name" value={search} onChange={(event) => setSearch(event.target.value)} className="h-11 pl-9" />
              </div>
            </div>
            <div className="border-y border-ink">
              <Table id="portfolio-table" className="min-w-[56rem]">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    {COLUMNS.map((column) => (
                      <TableHead key={column.key} scope="col" aria-sort={sort.key === column.key ? (sort.ascending ? 'ascending' : 'descending') : 'none'} className={cn('h-auto px-1', column.className)}>
                        <button type="button" onClick={() => toggleSort(column.key)} className="inline-flex min-h-11 min-w-11 items-center gap-1 px-2 font-medium text-ink-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal">
                          {column.label}
                          {sort.key === column.key ? (sort.ascending ? <ArrowUpIcon aria-hidden className="size-3.5" /> : <ArrowDownIcon aria-hidden className="size-3.5" />) : <ArrowUpDownIcon aria-hidden className="size-3.5 opacity-40" />}
                        </button>
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.map((row) => {
                    const risk = riskOf(row);
                    return (
                      <TableRow key={row.number} data-number={row.number} data-risk={risk}>
                        <TableCell className="font-mono">
                          {row.found ? <Link to={`/screen/${row.number}`} className="inline-flex min-h-11 items-center text-teal underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal">{row.number}</Link> : row.number}
                        </TableCell>
                        <TableCell className="min-w-40 max-w-56 whitespace-normal">{row.found ? (row.name ?? <span className="text-ink-soft">Name not in the snapshot</span>) : <span className="text-ink-soft">Not in the register snapshot</span>}</TableCell>
                        <TableCell><Badge variant="outline" className={cn('h-auto rounded-sm px-1.5 py-0.5 font-semibold', RISK_STYLES[risk])}>{RISK_WORDS[risk]}</Badge></TableCell>
                        <TableCell className="whitespace-normal">{ofacText(row)}</TableCell>
                        <TableCell className="whitespace-normal">{ukText(row)}</TableCell>
                        <TableCell className="num text-right" title={[...new Set(row.flagTypes)].join(', ')}>{row.found ? row.flags : ''}</TableCell>
                        <TableCell className="num text-right">{row.found ? row.loops : ''}</TableCell>
                        <TableCell>{row.incomplete ? <Badge variant="outline" className="h-auto rounded-sm border-review bg-review-tint px-1.5 py-0.5 font-semibold text-review">Incomplete</Badge> : null}</TableCell>
                      </TableRow>
                    );
                  })}
                  {!rows.length && !progress.rows.length && running
                    ? Array.from({ length: 4 }, (_, index) => (
                      <TableRow key={index} aria-hidden="true">
                        <TableCell colSpan={COLUMNS.length}><Skeleton className="h-5 w-full" /></TableCell>
                      </TableRow>
                    ))
                    : null}
                  {!rows.length && progress.rows.length ? <TableRow><TableCell colSpan={COLUMNS.length} className="py-6 text-center text-ink-soft">No rows match this filter.</TableCell></TableRow> : null}
                </TableBody>
              </Table>
            </div>
            <dl className="grid gap-x-8 gap-y-3 text-sm md:grid-cols-3">
              <div><dt className="font-medium">Sanctions hit</dt><dd className="text-ink-soft">Blocked under the OFAC 50% rule, owned or controlled under the UK test, or listed directly.</dd></div>
              <div><dt className="font-medium">To review</dt><dd className="text-ink-soft">Possibly blocked or possibly owned, a register flag, or an ownership loop.</dd></div>
              <div><dt className="font-medium">Incomplete</dt><dd className="text-ink-soft">The register shows an ownership branch that stops before a person or a company with a record, so figures may be understated.</dd></div>
            </dl>
            <p className="text-sm text-ink-soft">Every result is a lead for an analyst to review, not a determination. Open a number for the full memo with chains, matched list entries and Cypher.</p>
          </section>
        ) : (
          <div id="portfolio-empty" className="border border-dashed border-rule px-4 py-8 text-center text-sm text-ink-soft">
            <p className="font-medium text-ink">Results appear here as each company is screened.</p>
            <p className="mt-1">No list to hand? Use the sample companies above.</p>
          </div>
        )}
      </div>
    </>
  );
}
