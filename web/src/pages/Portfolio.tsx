import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon, DownloadIcon, FileUpIcon, LockIcon, SearchIcon, Trash2Icon, UploadIcon } from 'lucide-react';
import { Seo } from '@/components/Seo';
import { FilterPill, Pill, Stamp, type StampTone } from '@/components/Pill';
import { PageHeader } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Progress } from '@/components/ui/progress';
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Input } from '@/components/ui/input';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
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
  { key: 'number', label: 'Number' },
  { key: 'name', label: 'Company' },
  { key: 'risk', label: 'Result' },
  { key: 'ofac', label: 'OFAC 50%' },
  { key: 'uk', label: 'UK owned or controlled' },
  { key: 'eu', label: 'EU owned or controlled' },
  { key: 'flags', label: 'Flags', className: 'text-right' },
  { key: 'loops', label: 'Loops', className: 'text-right' },
  { key: 'incomplete', label: 'INCOMPLETE' },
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

  return (
    <>
      <Seo route={ROUTES.portfolio} />
      <PageHeader title="Screen a portfolio">
        <p>Paste, drop or choose up to {PORTFOLIO_LIMIT} UK company numbers. Each gets the OFAC 50% rule, UK owned or controlled and EU owned or controlled verdicts, register flags and ownership loops.</p>
      </PageHeader>
      <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
        <section aria-labelledby="portfolio-input-title" className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <Card>
            <CardHeader>
              <CardTitle><h2 id="portfolio-input-title" className="text-xl">Your companies</h2></CardTitle>
              <CardDescription>One number per line, or a CSV with a column named number or company_number.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div
                onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                className={cn('flex flex-wrap items-center gap-x-4 gap-y-3 min-h-32 rounded-lg border border-dashed border-input p-4 transition-colors', dragging && 'border-primary bg-primary/5')}
              >
                <UploadIcon aria-hidden className="size-5 text-muted-foreground" />
                <p className="min-w-0 flex-1 basis-48 text-sm font-medium">Drop a CSV or text file here</p>
                <Button variant="outline" disabled={running} onClick={() => fileInput.current?.click()}><FileUpIcon />Choose a file</Button>
                <Button id="portfolio-sample" variant="outline" disabled={running} onClick={loadSamples}>Use {portfolioSamples.length} sample companies</Button>
                <input ref={fileInput} id="portfolio-file" type="file" tabIndex={-1} aria-hidden="true" aria-label="Choose a company list file" accept=".csv,.tsv,.txt,text/csv,text/plain" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) readFile(file); event.target.value = ''; }} />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="portfolio-input" className="block text-sm font-medium">Or paste numbers <span className="font-normal text-muted-foreground">(one number per line)</span></label>
                <Textarea
                  id="portfolio-input"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  placeholder={'02873779\n1126618\nSC123456'}
                  spellCheck={false}
                  rows={5}
                  className="max-h-56 min-h-28 overflow-y-auto font-mono text-sm placeholder:text-muted-foreground/60"
                />
              </div>
            </CardContent>
            <CardFooter className="flex-wrap items-center gap-x-4 gap-y-2">
              <Button id="portfolio-run" size="lg" className="h-11 px-5" disabled={running || !parsed.numbers.length} onClick={() => start(parsed.numbers)}>Screen {parsed.numbers.length || ''} {parsed.numbers.length === 1 ? 'company' : 'companies'}</Button>
              {running ? <Button size="lg" variant="outline" className="h-11 px-5" onClick={stop}>Stop</Button> : null}
              <p id="portfolio-parsed" className="min-w-0 flex-1 basis-60 text-sm text-muted-foreground" aria-live="polite">
                {parsed.numbers.length} compan{parsed.numbers.length === 1 ? 'y' : 'ies'} ready
                {parsed.duplicates ? `, ${parsed.duplicates} duplicate${parsed.duplicates === 1 ? '' : 's'} removed` : ''}
                {parsed.skipped.length ? `, ${parsed.skipped.length} line${parsed.skipped.length === 1 ? '' : 's'} skipped (not a company number: ${parsed.skipped.slice(0, 3).join(', ')}${parsed.skipped.length > 3 ? ', ...' : ''})` : ''}
                {parsed.truncated ? `, ${parsed.truncated} over the ${PORTFOLIO_LIMIT} cap left out` : ''}.
              </p>
            </CardFooter>
          </Card>
          <Alert id="portfolio-privacy" className="self-start">
            <LockIcon aria-hidden />
            <AlertTitle>Nothing is uploaded</AlertTitle>
            <AlertDescription>
              <p>Your list stays in this tab. The page downloads public register shards and runs every Cypher statement here, in Relate compiled to WebAssembly.</p>
              <div id="portfolio-memory" className="mt-3 border-t border-border pt-3">
                <p data-testid="memory-note">This browser keeps verdicts from your last {MAX_RUNS} runs to show what changed, and nothing leaves it.</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Button id="portfolio-clear-runs" variant="outline" className="min-h-11" disabled={!storedRuns} onClick={clearRuns}><Trash2Icon />Clear saved runs</Button>
                  <span data-testid="memory-count" className="num text-muted-foreground">{storedRuns} saved</span>
                </div>
              </div>
            </AlertDescription>
          </Alert>
        </section>

        {failure ? (
          <Alert variant="destructive">
            <AlertTitle>Screening stopped</AlertTitle>
            <AlertDescription>{failure}. Rows screened so far are kept; press Screen to run the list again.</AlertDescription>
          </Alert>
        ) : null}

        {progress ? (
          <section aria-labelledby="portfolio-results-title">
          <Card>
            <CardHeader>
              <CardTitle><h2 id="portfolio-results-title" className="text-xl">Results</h2></CardTitle>
              <CardDescription id="portfolio-status" aria-live="polite">
                {progress.done ? 'Screened' : 'Screening'} {progress.completed} of {progress.total} in {(progress.ms / 1000).toFixed(1)} s
                {progress.completed ? `, median ${perCompany.toFixed(0)} ms a company` : ''}, {progress.shardFetches} shard download{progress.shardFetches === 1 ? '' : 's'} for {progress.shards} shard{progress.shards === 1 ? '' : 's'}.
              </CardDescription>
              <CardAction className="flex flex-wrap gap-2">
                <Button id="portfolio-download-md" variant="outline" disabled={!progress.done} onClick={saveMarkdown}><DownloadIcon />Download report</Button>
                <Button id="portfolio-download-csv" variant="outline" disabled={!progress.done} onClick={saveCsv}><DownloadIcon />Download verdicts CSV</Button>
              </CardAction>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center gap-3">
                <Progress value={progress.completed} max={Math.max(progress.total, 1)} aria-label="Screening progress" className="flex-1" />
                <span className="num w-12 text-right text-sm text-muted-foreground">{Math.round(fraction * 100)}%</span>
              </div>
              {engine.kind === 'loading' && !progress.completed ? <p className="text-sm text-muted-foreground">Starting the Relate engine in your browser.</p> : null}
              <ul id="portfolio-summary" aria-label="Verdict counts, updated as results arrive" className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
                {summaryItems.map((item) => (
                  <li key={item.label} data-summary={item.label} className="flex items-baseline gap-2">
                    <span className="text-muted-foreground">{item.label}</span>
                    <span className="num font-semibold">{item.count}</span>
                  </li>
                ))}
              </ul>
              <Separator />
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div role="group" aria-label="Filter by result" className="flex flex-wrap gap-1.5">
                  {(['all', ...RISK_ORDER] as Filter[]).map((level) => (
                    <FilterPill key={level} data-filter={level} active={filter === level} count={counts[level]} onClick={() => setFilter(level)}>
                      {level === 'all' ? 'All' : RISK_WORDS[level]}
                    </FilterPill>
                  ))}
                </div>
                <div className="relative ml-auto w-full sm:w-64">
                  <SearchIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input aria-label="Filter by number or name" placeholder="Filter by number or name" value={search} onChange={(event) => setSearch(event.target.value)} className="pl-9" />
                </div>
              </div>
              <div className="rounded-lg border [&_[data-slot=table-container]]:max-h-[32rem] [&_[data-slot=table-container]]:overflow-y-auto">
                <Table id="portfolio-table" className="min-w-[64rem]">
                  <TableHeader className="sticky top-0 z-10 bg-card shadow-[0_1px_0_var(--border)] [&_tr]:border-b-0">
                    <TableRow className="hover:bg-transparent">
                      {COLUMNS.map((column) => (
                        <TableHead key={column.key} scope="col" aria-sort={sort.key === column.key ? (sort.ascending ? 'ascending' : 'descending') : 'none'} className={cn('h-auto px-1', column.className)}>
                          <button type="button" onClick={() => toggleSort(column.key)} className="inline-flex min-h-11 min-w-11 items-center gap-1 rounded-md px-2 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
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
                            {row.found ? <Link to={`/screen/${row.number}`} className="inline-flex min-h-11 items-center text-foreground underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">{row.number}</Link> : row.number}
                          </TableCell>
                          <TableCell className="min-w-40 max-w-56 whitespace-normal">{row.found ? (row.name ?? <span className="text-muted-foreground">Name not in the snapshot</span>) : <span className="text-muted-foreground">Not in the register snapshot</span>}</TableCell>
                          <TableCell><Stamp tone={RISK_TONES[risk]}>{RISK_WORDS[risk]}</Stamp></TableCell>
                          <TableCell className="whitespace-normal">{ofacText(row)}</TableCell>
                          <TableCell className="whitespace-normal">{ukText(row)}</TableCell>
                          <TableCell className="whitespace-normal">{euText(row)}</TableCell>
                          <TableCell className="num text-right" title={[...new Set(row.flagTypes)].join(', ')}>{row.found ? row.flags : ''}</TableCell>
                          <TableCell className="num text-right">{row.found ? row.loops : ''}</TableCell>
                          <TableCell>{row.incomplete ? <Pill size="sm" className="border-caution/30 bg-caution-soft font-semibold text-caution">INCOMPLETE</Pill> : null}</TableCell>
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
                    {!rows.length && progress.rows.length ? <TableRow><TableCell colSpan={COLUMNS.length} className="py-8 text-center text-muted-foreground">No rows match. Choose All or clear the filter box.</TableCell></TableRow> : null}
                  </TableBody>
                </Table>
              </div>
              <dl className="grid gap-x-8 gap-y-3 text-sm md:grid-cols-3">
                <div><dt className="font-medium">Blocked or listed</dt><dd className="text-muted-foreground">Blocked under the OFAC 50% rule, owned or controlled under the UK test, or listed directly.</dd></div>
                <div><dt className="font-medium">To review</dt><dd className="text-muted-foreground">Possibly blocked or possibly owned, a register flag, or an ownership loop.</dd></div>
                <div><dt className="font-medium">INCOMPLETE</dt><dd className="text-muted-foreground">The register shows an ownership branch that stops before a person or a company with a record, so figures may be understated.</dd></div>
              </dl>
            </CardContent>
            <CardFooter className="text-sm text-muted-foreground">Each result is a lead for an analyst to review. None is a legal determination. Open a number for the full memo with chains, matched list entries and Cypher.</CardFooter>
          </Card>
          {outcome && progress.done ? <div className="mt-8"><RunChanges outcome={outcome} /></div> : null}
          </section>
        ) : (
          <div id="portfolio-empty" className="space-y-3">
            <p className="text-sm text-muted-foreground"><span className="font-medium text-foreground">Results appear here as each company is screened.</span> Paste company numbers above, or choose the sample companies to see a run.</p>
            <Card className="py-0">
              <Table aria-hidden="true">
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    {['Company', 'OFAC 50%', 'UK owned or controlled', 'Flags'].map((label) => <TableHead key={label} className="px-3 font-medium text-muted-foreground">{label}</TableHead>)}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {Array.from({ length: 3 }, (_, index) => (
                    <TableRow key={index} className="hover:bg-transparent">
                      {[0, 1, 2, 3].map((cell) => <TableCell key={cell} className="px-3 py-4"><Skeleton className="h-4 w-3/4 animate-none" /></TableCell>)}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
