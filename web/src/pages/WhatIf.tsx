import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, SearchIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CodeBlock } from '@/components/CodeBlock';
import { Seo } from '@/components/Seo';
import { PageHeader } from '@/components/PageHeader';
import { SourceLine, repoFile } from '@/components/SourceLine';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ROUTES } from '@/lib/routes';
import data from '@/data/what_if.json';

const REPRODUCE = `pip install relate-db
python scripts/designation_impact.py
python scripts/what_if.py 07343707
python scripts/what_if_check.py
python scripts/what_if_handcheck.py
node web/scripts/build_what_if_data.mjs`;

const format = (value: number) => value.toLocaleString('en-GB');

const STEPS = [
  'Copy the store and open the copy with autocommit off.',
  'Create a LISTED_AS edge from the chosen party to a new Sanctioned node marked what-if.',
  'Rerun queries/ofac_50_all.cypher in the same transaction. Stakes held through other listed parties now count.',
  'Roll back, then prove the copy is unchanged: no what-if node is left and the screening rows equal those from before.',
];

const maxPossible = Math.max(...data.rows.map((row) => row.possible), 1);

type Row = (typeof data.rows)[number];
type SortKey = 'rank' | 'party' | 'kind' | 'confirmed' | 'possible' | 'reached';
type Direction = 'ascending' | 'descending';
type Sort = { key: SortKey; direction: Direction };

const COLUMNS: { key: SortKey; label: string; numeric: boolean; first: Direction }[] = [
  { key: 'rank', label: 'Rank', numeric: true, first: 'ascending' },
  { key: 'party', label: 'Party', numeric: false, first: 'ascending' },
  { key: 'kind', label: 'Kind', numeric: false, first: 'ascending' },
  { key: 'confirmed', label: 'Confirmed at 50%+', numeric: true, first: 'descending' },
  { key: 'possible', label: 'Possible', numeric: true, first: 'descending' },
  { key: 'reached', label: 'Reached', numeric: true, first: 'descending' },
];

const compareBy = (key: SortKey, a: Row, b: Row): number => {
  switch (key) {
    case 'party': return a.party.localeCompare(b.party, 'en-GB');
    case 'kind': return a.kind.localeCompare(b.kind, 'en-GB');
    case 'rank': return a.rank - b.rank;
    case 'confirmed': return a.confirmed - b.confirmed;
    case 'possible': return a.possible - b.possible;
    case 'reached': return a.reached - b.reached;
    default: {
      const unreachable: never = key;
      return unreachable;
    }
  }
};

const sortRows = (rows: Row[], { key, direction }: Sort): Row[] => {
  const sign = direction === 'ascending' ? 1 : -1;
  return [...rows].sort((a, b) => sign * compareBy(key, a, b) || a.rank - b.rank);
};

const SortIcon = ({ active, direction }: { active: boolean; direction: Direction }) => {
  if (!active) return <ArrowUpDown aria-hidden className="size-4 shrink-0 opacity-50" />;
  return direction === 'ascending' ? <ArrowUp aria-hidden className="size-4 shrink-0" /> : <ArrowDown aria-hidden className="size-4 shrink-0" />;
};

export default function WhatIf() {
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const [sort, setSort] = useState<Sort>({ key: 'rank', direction: 'ascending' });
  const rows = useMemo<Row[]>(() => {
    const matching = needle ? data.rows.filter((row) => row.party.toLowerCase().includes(needle) || row.memo.toLowerCase().includes(needle) || row.kind.toLowerCase().includes(needle)) : data.rows;
    return sortRows(matching, sort);
  }, [needle, sort]);
  const toggleSort = (column: (typeof COLUMNS)[number]) =>
    setSort((current) => (current.key === column.key ? { key: column.key, direction: current.direction === 'ascending' ? 'descending' : 'ascending' } : { key: column.key, direction: column.first }));
  const { stats, transaction, handCheck } = data;

  return (
    <>
      <Seo route={ROUTES.whatIf} />
      <PageHeader title="What if one party were designated?">
        <p>For each owner in the register, the companies the OFAC 50 Percent Rule would newly block if that one party alone were designated.</p>
      </PageHeader>
      <div className="mx-auto max-w-6xl space-y-12 px-4 py-10 sm:px-6">

        <section aria-labelledby="ranking-title">
         <Card>
          <CardHeader>
            <CardTitle><h2 id="ranking-title" className="text-xl">The top {data.rows.length} parties</h2></CardTitle>
            <CardDescription>
              It measures how much a party holds, not how likely a designation is. No real party is accused. Companies link to their screening memo.{' '}
              <a href={repoFile('results/designation_impact.tsv')} className="inline-flex min-h-11 items-center font-mono text-foreground [overflow-wrap:anywhere] underline underline-offset-2">Full ranking: results/designation_impact.tsv</a>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="relative">
                <label htmlFor="what-if-search" className="sr-only">Filter parties</label>
                <SearchIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input id="what-if-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter by name or number" className="w-64 pl-9" />
              </div>
              {query ? <Button type="button" variant="ghost" onClick={() => setQuery('')}>Clear</Button> : null}
              <p role="status" data-testid="what-if-count" className="num text-sm text-muted-foreground">{rows.length} of {data.rows.length}</p>
            </div>
          </div>
            <p className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-2"><span aria-hidden className="h-2 w-6 rounded-full bg-primary" />Confirmed: lower bound at 50% or more</span>
            <span className="inline-flex items-center gap-2"><span aria-hidden className="h-2 w-6 rounded-full bg-primary/25" />Possible: upper bound only</span>
          </p>
          <div role="region" aria-label="Ranked parties table, scrolls sideways on small screens" tabIndex={0} className="rounded-lg border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary [&_[data-slot=table-container]]:max-h-[70vh] [&_[data-slot=table-container]]:overflow-y-auto">
            <Table className="md:min-w-[46rem]">
              <TableHeader className="sticky top-0 z-10 bg-card shadow-[0_1px_0_var(--border)] [&_tr]:border-b-0">
                <TableRow className="hover:bg-transparent">
                  {COLUMNS.map((column) => {
                    const active = sort.key === column.key;
                    return (
                      <TableHead key={column.key} aria-sort={active ? sort.direction : 'none'} className={`h-auto p-0 ${column.key === 'kind' ? 'max-md:hidden' : ''}`}>
                        <button
                          type="button"
                          onClick={() => toggleSort(column)}
                          className={`flex min-h-11 w-full items-center gap-1.5 px-2 font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary ${column.numeric ? 'justify-end text-right' : 'justify-start text-left'}`}
                        >
                          {column.label}
                          <SortIcon active={active} direction={sort.direction} />
                        </button>
                      </TableHead>
                    );
                  })}
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.rank} data-testid="what-if-row">
                    <TableCell className="num w-14 text-right text-muted-foreground">{row.rank}</TableCell>
                    <TableCell className="min-w-56 whitespace-normal">
                      {row.memo ? <Link to={`/screen/${row.memo}`} className="inline-flex min-h-11 min-w-11 items-center py-1.5 font-medium text-foreground underline decoration-border-strong underline-offset-4 transition-colors hover:decoration-primary">{row.party}</Link> : <span className="font-medium">{row.party}</span>}
                      {row.memo ? <span className="num ml-2 font-mono text-xs text-muted-foreground">{row.memo}</span> : null}
                    </TableCell>
                    <TableCell className="w-24 text-muted-foreground max-md:hidden">{row.kind === 'Person' ? 'Person' : 'Company'}</TableCell>
                    <TableCell className="md:w-72">
                      <div className="flex items-center justify-end gap-3">
                        <div aria-hidden className="relative hidden h-2 min-w-24 flex-1 overflow-hidden rounded-[2px] bg-muted md:block">
                          <div className="absolute inset-y-0 left-0 bg-primary/25" style={{ width: `${(row.possible / maxPossible) * 100}%` }} />
                          <div className="absolute inset-y-0 left-0 bg-primary" style={{ width: `${(row.confirmed / maxPossible) * 100}%` }} />
                        </div>
                        <span className="num w-12 text-right font-semibold whitespace-nowrap">{format(row.confirmed)}</span>
                      </div>
                    </TableCell>
                    <TableCell className="num text-right">{format(row.possible)}</TableCell>
                    <TableCell className="num text-right">{format(row.reached)}</TableCell>
                  </TableRow>
                ))}
                {rows.length === 0 ? <TableRow><TableCell colSpan={6} className="py-6 text-center text-muted-foreground">No party in the top {data.rows.length} matches.</TableCell></TableRow> : null}
              </TableBody>
            </Table>
          </div>
          </CardContent>
         </Card>
        </section>

        <section aria-labelledby="verified-title">
          <h2 id="verified-title" className="text-2xl font-semibold">What was checked</h2>
          <Card className="mt-3 py-0">
            <Table className="lg:table-fixed">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead scope="col" className="w-40 px-3 text-muted-foreground">Result</TableHead>
                  <TableHead scope="col" className="px-3 text-muted-foreground">Claim</TableHead>
                  <TableHead scope="col" className="px-3 text-muted-foreground max-lg:hidden lg:w-[18rem]">Script and output</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                <TableRow data-testid="what-if-number" className="align-top">
                  <TableCell className="num px-3 py-4 align-top text-xl font-semibold whitespace-nowrap text-foreground">{transaction.agreed} of {transaction.of}</TableCell>
                  <TableCell className="px-3 py-4 align-top whitespace-normal">
                    <p className="font-medium">Top parties where the transaction matches the ranking, each with a clean rollback</p>
                    <div className="mt-2 lg:hidden"><SourceLine script="scripts/what_if_check.py" file="results/what_if_check.txt" /></div>
                  </TableCell>
                  <TableCell className="px-3 py-3 align-top whitespace-normal max-lg:hidden"><SourceLine script="scripts/what_if_check.py" file="results/what_if_check.txt" /></TableCell>
                </TableRow>
                <TableRow data-testid="what-if-number" className="align-top">
                  <TableCell className="num px-3 py-4 align-top text-xl font-semibold whitespace-nowrap text-foreground">{handCheck.standing} of {handCheck.of}</TableCell>
                  <TableCell className="px-3 py-4 align-top whitespace-normal">
                    <p className="font-medium">Reached companies still showing the designated party at its snapshot band, on every link, on the live Companies House PSC page</p>
                    <p className="mt-1 max-w-prose text-sm text-muted-foreground">3 reached companies for each of 3 top parties, seed {handCheck.seed}. {handCheck.throughIntermediate} of the {handCheck.of} go through an intermediate company. The re-run on {handCheck.date} used {handCheck.freshRequests} fresh requests (cached pages). Filing pages were not fetched.</p>
                    <div className="mt-2 lg:hidden"><SourceLine script="scripts/what_if_handcheck.py" file="results/what_if_handcheck.txt" /></div>
                  </TableCell>
                  <TableCell className="px-3 py-3 align-top whitespace-normal max-lg:hidden"><SourceLine script="scripts/what_if_handcheck.py" file="results/what_if_handcheck.txt" /></TableCell>
                </TableRow>
                <TableRow data-testid="what-if-number" className="align-top">
                  <TableCell className="num px-3 py-4 align-top text-xl font-semibold whitespace-nowrap text-foreground">{format(stats.partiesTenOrMore)}</TableCell>
                  <TableCell className="px-3 py-4 align-top whitespace-normal">
                    <p className="font-medium">Parties whose designation alone would put 10 or more companies at a confirmed 50% or more</p>
                    <p className="mt-1 max-w-prose text-sm text-muted-foreground">{format(stats.partiesTwoOrMore)} parties reach 2 or more, out of {format(stats.partiesWithStake)} that own a company with a share band.</p>
                    <div className="mt-2 lg:hidden"><SourceLine script="scripts/designation_impact.py" file="results/designation_impact.txt" /></div>
                  </TableCell>
                  <TableCell className="px-3 py-3 align-top whitespace-normal max-lg:hidden"><SourceLine script="scripts/designation_impact.py" file="results/designation_impact.txt" /></TableCell>
                </TableRow>
              </TableBody>
            </Table>
          </Card>
        </section>

        <section aria-labelledby="method-title" className="grid gap-8 lg:grid-cols-2">
          <div>
            <h2 id="method-title" className="text-2xl font-semibold">Method: a rolled-back transaction</h2>
            <ol className="mt-3 divide-y divide-border rounded-xl border bg-card px-4">
              {STEPS.map((step, index) => (
                <li key={step} className="grid grid-cols-[2rem_1fr] py-3">
                  <span className="num font-mono text-sm text-muted-foreground">{index + 1}</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-sm text-muted-foreground">
              The ranking counts companies a designation alone puts at a confirmed 50% or more (lower bound of the share bands, up to 6 ownership hops) and ignores stakes held through other listed parties. The transaction includes them. Scripts: <a href={repoFile('scripts/what_if.py')} className="inline-flex min-h-11 items-center font-mono text-foreground underline underline-offset-2">scripts/what_if.py</a>, <a href={repoFile('scripts/designation_impact.py')} className="inline-flex min-h-11 items-center font-mono text-foreground underline underline-offset-2">scripts/designation_impact.py</a>.
            </p>
          </div>
          <div id="reproduce" aria-labelledby="reproduce-title">
            <h2 id="reproduce-title" className="text-2xl font-semibold">Reproduce it</h2>
            <p className="mt-1 text-sm text-muted-foreground">From a clone with <code className="font-mono text-[0.9em]">linkmap.rl</code> at the root.</p>
            <div className="mt-3"><CodeBlock code={REPRODUCE} label="reproduce commands" /></div>
          </div>
        </section>
      </div>
    </>
  );
}
