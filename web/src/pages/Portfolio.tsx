import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownIcon, ArrowUpIcon, DownloadIcon, SearchIcon } from 'lucide-react';
import { Seo } from '@/components/Seo';
import { FilterPill, Stamp, type StampTone } from '@/components/Pill';
import { Callout } from '@/components/Callout';
import { CONTAINER, Section } from '@/components/Section';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { PageHeader } from '@/components/PageHeader';
import { RunChanges, type MemoryOutcome } from '@/portfolio/RunChanges';
import { MAX_RUNS, appendRun, browserStorage, clearMemory, diffRuns, readMemory, toStoredRun, writeMemory } from '@/portfolio/memory';
import { ROUTES } from '@/lib/routes';
import { cn } from '@/lib/utils';
import { loadStoreInfo } from '@/engine/markdown';
import { ensureEngine, useEngine } from '@/engine/store';
import { portfolioSamples } from '@/content/portfolio';
import { PORTFOLIO_LIMIT, parseCompanyList, screenPortfolio, type PortfolioProgress, type PortfolioRow } from '@/portfolio/screenPortfolio';
import { RISK_ORDER, RISK_WORDS, buildPortfolioCsv, buildPortfolioMarkdown, download, euText, ofacText, riskOf, summarise, ukText, type RiskLevel } from '@/portfolio/report';

type SortKey = 'number' | 'name' | 'risk' | 'ofac' | 'uk' | 'eu' | 'flags' | 'loops' | 'incomplete';
type Filter = RiskLevel | 'all';

const OFAC_RANK = { blocked: 0, 'possibly blocked': 1, none: 2 } as const;
const UK_RANK = { 'owned or controlled': 0, 'possibly owned': 1, none: 2 } as const;
const EU_RANK = { 'owned or controlled': 0, 'possibly owned': 1, none: 2, 'not loaded': 3 } as const;

const compare: Record<SortKey, (a: PortfolioRow, b: PortfolioRow) => number> = {
  number: (a, b) => (a.number < b.number ? -1 : a.number > b.number ? 1 : 0),
  name: (a, b) => (a.name ?? '').localeCompare(b.name ?? ''),
  risk: (a, b) => RISK_ORDER.indexOf(riskOf(a)) - RISK_ORDER.indexOf(riskOf(b)),
  ofac: (a, b) => OFAC_RANK[a.ofac] - OFAC_RANK[b.ofac] || (b.ofacHi ?? 0) - (a.ofacHi ?? 0),
  uk: (a, b) => UK_RANK[a.uk] - UK_RANK[b.uk],
  eu: (a, b) => EU_RANK[a.eu] - EU_RANK[b.eu],
  flags: (a, b) => b.flags - a.flags,
  loops: (a, b) => b.loops - a.loops,
  incomplete: (a, b) => Number(b.incomplete) - Number(a.incomplete),
};

const COLUMNS: { key: SortKey; label: string; className?: string }[] = [
  { key: 'name', label: 'Company' },
  { key: 'risk', label: 'Result' },
  { key: 'ofac', label: 'OFAC', className: 'max-md:hidden' },
  { key: 'uk', label: 'UK', className: 'max-md:hidden' },
  { key: 'eu', label: 'EU', className: 'max-md:hidden' },
  { key: 'flags', label: 'Flags', className: 'text-right max-md:hidden [&>button]:justify-end' },
  { key: 'loops', label: 'Loops', className: 'text-right max-md:hidden [&>button]:justify-end' },
  { key: 'incomplete', label: 'INCOMPLETE', className: 'max-md:hidden' },
];

const RISK_TONES: Record<RiskLevel, StampTone> = {
  hit: 'blocked',
  review: 'possible',
  incomplete: 'possible',
  clear: 'clear',
  missing: 'neutral',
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
  const [outcome, setOutcome] = useState<MemoryOutcome | null>(null);
  const [storedRuns, setStoredRuns] = useState(() => readMemory(browserStorage()).runs.length);
  const runId = useRef(0);
  const fileInput = useRef<HTMLInputElement>(null);
  const parsed = useMemo(() => parseCompanyList(text), [text]);

  useEffect(() => {
    ensureEngine().catch(() => undefined);
    return () => {
      runId.current += 1;
    };
  }, []);

  const remember = useCallback(async (finished: PortfolioProgress, id: number) => {
    const info = await loadStoreInfo().catch(() => null);
    if (id !== runId.current) return;
    const storage = browserStorage();
    const memory = readMemory(storage);
    const current = toStoredRun(finished.rows, info?.snapshot_date ?? null, new Date());
    const previous = memory.runs.at(-1);
    const appended = appendRun(memory, current);
    const saved = appended.stored && writeMemory(storage, appended.text);
    setOutcome({ diff: previous ? diffRuns(previous, current) : null, saved });
    setStoredRuns(saved ? appended.memory.runs.length : memory.runs.length);
  }, []);

  const clearRuns = () => {
    clearMemory(browserStorage());
    setStoredRuns(0);
    setOutcome(null);
  };

  const start = useCallback(async (numbers: string[]) => {
    if (!numbers.length) return;
    const id = ++runId.current;
    setRunning(true);
    setFailure(null);
    setFilter('all');
    setSearch('');
    setOutcome(null);
    try {
      await screenPortfolio(numbers, (next) => {
        if (id !== runId.current) return;
        window.__linkmap.portfolio = next;
        setProgress(next);
        if (next.done) void remember(next, id);
      }, () => id !== runId.current);
    } catch (error) {
      if (id === runId.current) setFailure(error instanceof Error ? error.message : String(error));
    } finally {
      if (id === runId.current) setRunning(false);
    }
  }, [remember]);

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
    { label: 'UK possibly owned or controlled', count: summary.ukPossible },
    { label: 'EU owned or controlled', count: summary.euOwned },
    { label: 'EU possibly owned or controlled', count: summary.euPossible },
    { label: 'INCOMPLETE', count: summary.incomplete },
  ];

  const saveMarkdown = async () => {
    if (!progress) return;
    const now = new Date();
    const info = await loadStoreInfo().catch(() => null);
    download(`linkmap-portfolio-${stamp(now)}.md`, buildPortfolioMarkdown(progress, info, now, outcome?.diff ?? null), 'text/markdown');
  };

  const saveCsv = () => {
    if (!progress) return;
    download(`linkmap-portfolio-${stamp(new Date())}.csv`, buildPortfolioCsv(progress), 'text/csv');
  };

  const toggleSort = (key: SortKey) => setSort((current) => ({ key, ascending: current.key === key ? !current.ascending : true }));
  const fraction = progress && progress.total ? progress.completed / progress.total : 0;
  const perCompany = median((progress?.rows ?? []).map((row) => row.ms));

  const dropProps = {
    onDragOver: (event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setDragging(true); },
    onDragLeave: () => setDragging(false),
    onDrop,
  };

  return (
    <div className="pb-16">
      <Seo route={ROUTES.portfolio} />
      <PageHeader title="Screen a portfolio">
        Paste up to {PORTFOLIO_LIMIT} UK company numbers to screen them all at once against the OFAC, UK and EU ownership rules.
      </PageHeader>
      <div className={cn(CONTAINER, 'pt-10 pb-10 sm:pt-12')}>
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-8">
        <div className="space-y-3 rounded-xl border bg-card p-5 sm:p-6">
          <label htmlFor="portfolio-input" className="block text-sm font-medium">Company numbers</label>
          <p id="portfolio-input-hint" className="text-sm text-muted-foreground">One per line, or a CSV with a column named number or company_number. You can also drop a file on the box.</p>
          <div {...dropProps} className={cn('rounded-lg', dragging && 'outline-2 outline-offset-2 outline-ring')}>
            <Textarea
              id="portfolio-input"
              aria-describedby="portfolio-input-hint"
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={'02873779\n1126618\nSC123456'}
              spellCheck={false}
              rows={6}
              className="max-h-64 min-h-36 overflow-y-auto font-mono text-base placeholder:text-muted-foreground/60"
            />
          </div>
          <p id="portfolio-parsed" className="text-sm text-muted-foreground" aria-live="polite">
            {parsed.numbers.length} compan{parsed.numbers.length === 1 ? 'y' : 'ies'} ready
            {parsed.duplicates ? `, ${parsed.duplicates} duplicate${parsed.duplicates === 1 ? '' : 's'} removed` : ''}
            {parsed.skipped.length ? `, ${parsed.skipped.length} line${parsed.skipped.length === 1 ? '' : 's'} skipped (not a company number: ${parsed.skipped.slice(0, 3).join(', ')}${parsed.skipped.length > 3 ? ', ...' : ''})` : ''}
            {parsed.truncated ? `, ${parsed.truncated} over the ${PORTFOLIO_LIMIT} cap left out` : ''}.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button id="portfolio-run" className="min-h-11 px-5" disabled={running || !parsed.numbers.length} onClick={() => start(parsed.numbers)}>Screen {parsed.numbers.length || ''} {parsed.numbers.length === 1 ? 'company' : 'companies'}</Button>
            {running ? <Button variant="outline" className="min-h-11 px-5" onClick={stop}>Stop</Button> : null}
            <Button variant="outline" className="min-h-11" disabled={running} onClick={() => fileInput.current?.click()}>Choose a file</Button>
            <Button id="portfolio-sample" variant="outline" className="min-h-11" disabled={running} onClick={loadSamples}>Try {portfolioSamples.length} sample companies</Button>
            <input ref={fileInput} id="portfolio-file" type="file" tabIndex={-1} aria-hidden="true" aria-label="Choose a company list file" accept=".csv,.tsv,.txt,text/csv,text/plain" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) readFile(file); event.target.value = ''; }} />
          </div>
        </div>
          <div id="portfolio-privacy" className="space-y-3 rounded-xl border bg-muted/40 p-5 text-sm text-muted-foreground">
            <p>LinkMap uploads nothing. Your list stays in this tab, which downloads public register files and runs every Cypher query itself.</p>
            <div id="portfolio-memory" className="flex flex-wrap items-center gap-x-3">
              <p data-testid="memory-note">This browser keeps the results of your last {MAX_RUNS} runs to show what changed, and nothing leaves it.</p>
              <span data-testid="memory-count" className="num">{storedRuns} saved</span>
              <Button id="portfolio-clear-runs" variant="ghost" className="min-h-11 px-0 underline underline-offset-4 hover:bg-transparent" disabled={!storedRuns} onClick={clearRuns}>Clear saved runs</Button>
            </div>
          </div>
        </div>
        {failure ? (
          <Callout tone="danger" role="alert" title="Screening stopped" className="mt-6">
            {failure}. The rows already screened stay on the page. Press Screen to run the list again.
          </Callout>
        ) : null}
      </div>

      {progress ? (
        <>
          <Section
            id="portfolio-results"
            title="Results"
            lede={<span id="portfolio-status" aria-live="polite">
              {progress.done ? 'Screened' : 'Screening'} {progress.completed} of {progress.total} in {(progress.ms / 1000).toFixed(1)} s
              {progress.completed ? `, median ${perCompany.toFixed(0)} ms a company` : ''}, {progress.shardFetches} download{progress.shardFetches === 1 ? '' : 's'} of {progress.shards} register file{progress.shards === 1 ? '' : 's'}.
            </span>}
            action={<div className="flex flex-wrap gap-2">
              <Button id="portfolio-download-md" variant="outline" className="min-h-11" disabled={!progress.done} onClick={saveMarkdown}><DownloadIcon />Report</Button>
              <Button id="portfolio-download-csv" variant="outline" className="min-h-11" disabled={!progress.done} onClick={saveCsv}><DownloadIcon />CSV</Button>
            </div>}
          >
            <div className="space-y-5">
              {progress.done ? null : (
                <div className="flex items-center gap-3">
                  <Progress value={progress.completed} max={Math.max(progress.total, 1)} aria-label="Screening progress" className="flex-1" />
                  <span className="num w-12 text-right text-sm text-muted-foreground">{Math.round(fraction * 100)}%</span>
                </div>
              )}
              {engine.kind === 'loading' && !progress.completed ? <p className="text-sm text-muted-foreground">Starting Relate in this tab.</p> : null}
              <ul id="portfolio-summary" aria-label="Result counts, updated as each company finishes" className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
                {summaryItems.map((item) => (
                  <li key={item.label} data-summary={item.label} className="flex flex-col gap-1 rounded-lg border p-3">
                    <span className="text-muted-foreground">{item.label}</span>
                    <span className="num text-xl font-semibold tracking-tight">{item.count}</span>
                  </li>
                ))}
              </ul>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                <div role="group" aria-label="Filter by result" className="flex flex-wrap gap-1.5">
                  {(['all', ...RISK_ORDER] as Filter[]).map((level) => (
                    <FilterPill key={level} data-filter={level} active={filter === level} count={counts[level]} onClick={() => setFilter(level)}>
                      {level === 'all' ? 'All' : RISK_WORDS[level]}
                    </FilterPill>
                  ))}
                </div>
                <div className="relative w-full sm:w-64 lg:ml-auto">
                  <SearchIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input aria-label="Filter by number or name" placeholder="Filter by number or name" value={search} onChange={(event) => setSearch(event.target.value)} className="h-11 pl-9 text-base" />
                </div>
              </div>
              <div className="overflow-hidden rounded-xl border [&_[data-slot=table-container]]:max-h-[36rem] [&_[data-slot=table-container]]:overflow-y-auto">
                <Table id="portfolio-table">
                  <TableHeader className="sticky top-0 z-10 bg-muted shadow-[0_1px_0_var(--border)] [&_tr]:border-b-0">
                    <TableRow className="hover:bg-transparent">
                      {COLUMNS.map((column) => (
                        <TableHead key={column.key} scope="col" aria-sort={sort.key === column.key ? (sort.ascending ? 'ascending' : 'descending') : 'none'} className={cn('h-auto px-0 align-bottom', column.className)}>
                          <button type="button" onClick={() => toggleSort(column.key)} className="inline-flex min-h-11 min-w-11 items-center gap-1 px-2 text-left font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground">
                            {column.label}
                            {sort.key === column.key ? (sort.ascending ? <ArrowUpIcon aria-hidden className="size-3.5 shrink-0" /> : <ArrowDownIcon aria-hidden className="size-3.5 shrink-0" />) : null}
                          </button>
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((row) => {
                      const risk = riskOf(row);
                      return (
                        <TableRow key={row.number} data-number={row.number} data-risk={risk} className="align-top">
                          <TableCell className="min-w-40 pl-4 whitespace-normal">
                            <span className="block font-medium">{row.found ? (row.name ?? <span className="text-muted-foreground">Name not in the snapshot</span>) : <span className="text-muted-foreground">Not in the register snapshot</span>}</span>
                            {row.found ? <Link to={`/screen/${row.number}`} className="num inline-flex min-h-11 items-center text-muted-foreground underline decoration-foreground/25 underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">{row.number}</Link> : <span className="num">{row.number}</span>}
                          </TableCell>
                          <TableCell className="whitespace-normal">
                            <Stamp tone={RISK_TONES[risk]}>{RISK_WORDS[risk]}</Stamp>
                            {row.found ? (
                              <span className="mt-2 block text-sm text-muted-foreground md:hidden">
                                OFAC {ofacText(row)}; UK {ukText(row)}; EU {euText(row)}; {row.flags} flag{row.flags === 1 ? '' : 's'}, {row.loops} loop{row.loops === 1 ? '' : 's'}
                                {row.incomplete ? <span className="block font-semibold text-caution">INCOMPLETE</span> : null}
                              </span>
                            ) : null}
                          </TableCell>
                          <TableCell className="min-w-32 whitespace-normal max-md:hidden">{ofacText(row)}</TableCell>
                          <TableCell className="min-w-28 whitespace-normal max-md:hidden">{ukText(row)}</TableCell>
                          <TableCell className="min-w-28 whitespace-normal max-md:hidden">{euText(row)}</TableCell>
                          <TableCell className="num text-right max-md:hidden" title={[...new Set(row.flagTypes)].join(', ')}>{row.found ? row.flags : ''}</TableCell>
                          <TableCell className="num text-right max-md:hidden">{row.found ? row.loops : ''}</TableCell>
                          <TableCell className="max-md:hidden">{row.incomplete ? <Stamp tone="possible">INCOMPLETE</Stamp> : null}</TableCell>
                        </TableRow>
                      );
                    })}
                    {!rows.length && !progress.rows.length && running
                      ? Array.from({ length: 4 }, (_, index) => (
                        <TableRow key={index} aria-hidden="true">
                          <TableCell colSpan={COLUMNS.length}><Skeleton className="h-5 w-full rounded-sm" /></TableCell>
                        </TableRow>
                      ))
                      : null}
                    {!rows.length && progress.rows.length ? <TableRow><TableCell colSpan={COLUMNS.length} className="py-8 text-muted-foreground">No rows match. Choose All or clear the filter box.</TableCell></TableRow> : null}
                  </TableBody>
                </Table>
              </div>
              <dl className="grid gap-4 text-sm md:grid-cols-3">
                <div><dt className="font-semibold">Blocked or listed</dt><dd className="text-muted-foreground">Blocked under the OFAC 50% rule, owned or controlled under the UK test, or listed directly.</dd></div>
                <div><dt className="font-semibold">To review</dt><dd className="text-muted-foreground">Possibly blocked or possibly owned, a register flag, or an ownership loop.</dd></div>
                <div><dt className="font-semibold">INCOMPLETE</dt><dd className="text-muted-foreground">An ownership branch stops before it reaches a person or a company with a record, so the stakes shown may be too low.</dd></div>
              </dl>
              <p className="text-sm text-muted-foreground">Each result is a lead for an analyst to review, not a legal determination. Open a number for its full memo.</p>
            </div>
          </Section>
          {outcome && progress.done ? <RunChanges outcome={outcome} /> : null}
        </>
      ) : (
        <div className={CONTAINER}>
          <p id="portfolio-empty" className="rounded-xl border border-dashed px-6 py-12 text-center text-sm text-muted-foreground">Each company&apos;s result appears here once LinkMap screens it.</p>
        </div>
      )}
    </div>
  );
}
