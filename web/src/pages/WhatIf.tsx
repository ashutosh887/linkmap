import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, SearchIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CodeBlock } from '@/components/CodeBlock';
import { Seo } from '@/components/Seo';
import { PageHeader } from '@/components/PageHeader';
import { Section } from '@/components/Section';
import { SourceLine, repoFile } from '@/components/SourceLine';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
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
  'Roll back, then prove the copy is unchanged. No what-if node is left, and the screening rows equal those from before.',
];

const maxPossible = Math.max(...data.rows.map((row) => row.possible), 1);

type Row = (typeof data.rows)[number];
type SortKey = 'rank' | 'party' | 'kind' | 'confirmed' | 'possible' | 'reached';
type Direction = 'ascending' | 'descending';
type Sort = { key: SortKey; direction: Direction };

const COLUMNS: { key: SortKey; label: string; numeric: boolean; first: Direction }[] = [
  { key: 'rank', label: 'Rank', numeric: true, first: 'ascending' },
  { key: 'party', label: 'Owner', numeric: false, first: 'ascending' },
  { key: 'kind', label: 'Kind', numeric: false, first: 'ascending' },
  { key: 'confirmed', label: 'Confirmed', numeric: true, first: 'descending' },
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
  if (!active) return <ArrowUpDown aria-hidden className="size-4 shrink-0 opacity-50 max-md:hidden" />;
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
    <div className="pb-8">
      <Seo route={ROUTES.whatIf} />
      <PageHeader title="What if one owner were designated?">
        This page ranks owners by how many UK companies the OFAC 50% rule would block if that owner alone were sanctioned.
      </PageHeader>

      <Section
        id="ranking"
        title={`The top ${data.rows.length} owners`}
        lede={<>The ranking measures how much an owner holds. It says nothing about how likely a designation is, and it accuses no one. Click a linked name to open that company's memo. <a href={repoFile('results/designation_impact.tsv')} className="link">Download the full ranking</a>.</>}
      >
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:w-72">
              <label htmlFor="what-if-search" className="sr-only">Filter owners</label>
              <SearchIcon aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input id="what-if-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter by name or number" className="h-11 pl-9 text-base" />
            </div>
            {query ? <Button type="button" variant="ghost" className="min-h-11" onClick={() => setQuery('')}>Clear</Button> : null}
            <p role="status" data-testid="what-if-count" className="num text-sm text-muted-foreground">{rows.length} of {data.rows.length}</p>
          </div>
          <p className="hidden flex-wrap items-center gap-x-6 gap-y-1 text-sm text-muted-foreground md:flex">
            <span className="inline-flex items-center gap-2"><span aria-hidden className="h-2 w-6 rounded-full bg-primary" />Confirmed: lower bound at 50% or more</span>
            <span className="inline-flex items-center gap-2"><span aria-hidden className="h-2 w-6 rounded-full bg-primary/25" />Possible: upper bound only</span>
          </p>
          <div role="region" aria-label="Ranked owners" tabIndex={0} className="overflow-hidden rounded-xl border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring [&_[data-slot=table-container]]:max-h-[70vh] [&_[data-slot=table-container]]:overflow-y-auto">
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-muted shadow-[0_1px_0_var(--border)] [&_tr]:border-b-0">
                <TableRow className="hover:bg-transparent">
                  {COLUMNS.map((column) => {
                    const active = sort.key === column.key;
                    return (
                      <TableHead key={column.key} aria-sort={active ? sort.direction : 'none'} className={`h-auto p-0 align-bottom ${column.key === 'kind' || column.key === 'reached' || column.key === 'possible' ? 'max-md:hidden' : ''}`}>
                        <button
                          type="button"
                          onClick={() => toggleSort(column)}
                          className={`flex min-h-11 w-full items-center gap-1 px-1 font-medium md:px-2 text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-foreground ${column.numeric ? 'justify-end text-right' : 'justify-start text-left'}`}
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
                    <TableCell className="num w-10 pl-4 text-right text-muted-foreground">{row.rank}</TableCell>
                    <TableCell className="whitespace-normal md:min-w-56">
                      {row.memo ? <Link to={`/screen/${row.memo}`} className="inline-flex min-h-11 min-w-11 items-center py-1.5 font-medium text-foreground underline decoration-foreground/25 underline-offset-4 hover:decoration-foreground">{row.party}</Link> : <span className="inline-flex min-h-11 items-center py-1.5 font-medium">{row.party}</span>}
                      {row.memo ? <span className="num ml-2 text-sm text-muted-foreground max-md:block max-md:ml-0">{row.memo}</span> : null}
                    </TableCell>
                    <TableCell className="w-24 text-muted-foreground max-md:hidden">{row.kind === 'Person' ? 'Person' : 'Company'}</TableCell>
                    <TableCell className="md:w-72">
                      <div className="flex items-center justify-end gap-3">
                        <div aria-hidden className="relative hidden h-2 min-w-24 flex-1 overflow-hidden rounded-full bg-muted md:block">
                          <div className="absolute inset-y-0 left-0 bg-primary/25" style={{ width: `${(row.possible / maxPossible) * 100}%` }} />
                          <div className="absolute inset-y-0 left-0 bg-primary" style={{ width: `${(row.confirmed / maxPossible) * 100}%` }} />
                        </div>
                        <span className="num text-right font-semibold whitespace-nowrap md:w-12">{format(row.confirmed)}</span>
                      </div>
                    </TableCell>
                    <TableCell className="num text-right max-md:hidden">{format(row.possible)}</TableCell>
                    <TableCell className="num text-right max-md:hidden">{format(row.reached)}</TableCell>
                  </TableRow>
                ))}
                {rows.length === 0 ? <TableRow><TableCell colSpan={6} className="py-6 text-muted-foreground">No owner in the top {data.rows.length} matches.</TableCell></TableRow> : null}
              </TableBody>
            </Table>
          </div>
        </div>
      </Section>

      <Section id="verified" title="What we checked">
        <div className="overflow-hidden rounded-xl border">
        <Table className="lg:table-fixed">
          <TableHeader className="bg-muted/50">
            <TableRow className="hover:bg-transparent">
              <TableHead scope="col" className="w-28 pl-4 sm:w-36">Result</TableHead>
              <TableHead scope="col">Claim</TableHead>
              <TableHead scope="col" className="max-lg:hidden lg:w-[18rem]">Script and output</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
                {[
                  { value: `${transaction.agreed} of ${transaction.of}`, claim: 'Top parties where the transaction matches the ranking, each with a clean rollback', detail: null, script: 'scripts/what_if_check.py', file: 'results/what_if_check.txt' },
                  { value: `${handCheck.standing} of ${handCheck.of}`, claim: 'Reached companies still showing the designated party at its snapshot band, on every link, on the live Companies House PSC page', detail: `The sample takes reached companies from the top-ranked parties, seed ${handCheck.seed}. Of the ${handCheck.of}, ${handCheck.throughIntermediate} go through an intermediate company. The re-run on ${handCheck.date} sent ${handCheck.freshRequests} fresh requests and read the rest from cache. It did not fetch filing pages.`, script: 'scripts/what_if_handcheck.py', file: 'results/what_if_handcheck.txt' },
                  { value: format(stats.partiesTenOrMore), claim: 'Parties whose designation alone would put 10 or more companies at a confirmed 50% or more', detail: `${format(stats.partiesTwoOrMore)} parties reach 2 or more, out of ${format(stats.partiesWithStake)} that own a company with a share band.`, script: 'scripts/designation_impact.py', file: 'results/designation_impact.txt' },
                ].map((row) => (
                  <TableRow key={row.file} data-testid="what-if-number" className="align-top hover:bg-transparent">
                    <TableCell className="num py-4 pl-4 align-top text-xl font-semibold tracking-tight whitespace-nowrap">{row.value}</TableCell>
                    <TableCell className="py-4 align-top whitespace-normal">
                      <p className="font-medium">{row.claim}</p>
                      {row.detail ? <p className="mt-1 max-w-prose text-sm text-muted-foreground">{row.detail}</p> : null}
                      <div className="mt-2 lg:hidden"><SourceLine script={row.script} file={row.file} /></div>
                    </TableCell>
                    <TableCell className="py-3 align-top whitespace-normal max-lg:hidden"><SourceLine script={row.script} file={row.file} /></TableCell>
                  </TableRow>
                ))}
          </TableBody>
        </Table>
        </div>
      </Section>

      <Section id="method" title="How the ranking works" lede="LinkMap tests each top owner inside a transaction, then rolls it back, so the store never changes.">
        <div className="grid gap-10 lg:grid-cols-2">
          <div>
            <ol className="divide-y rounded-xl border *:px-4 sm:*:px-5">
              {STEPS.map((step, index) => (
                <li key={step} className="grid grid-cols-[2.25rem_1fr] items-start py-3">
                  <span className="num flex size-6 items-center justify-center rounded-full border bg-muted/50 text-xs font-medium">{index + 1}</span>
                  <span>{step}</span>
                </li>
              ))}
            </ol>
            <p className="mt-3 text-sm text-muted-foreground">
              The ranking counts the companies a designation alone puts at a confirmed 50% or more, using the lower bound of each share band and up to 6 ownership hops. It ignores stakes held through other listed parties, and the transaction counts them. Scripts: <a href={repoFile('scripts/what_if.py')} className="link">what_if.py</a>, <a href={repoFile('scripts/designation_impact.py')} className="link">designation_impact.py</a>.
            </p>
          </div>
          <div id="reproduce">
            <h3 className="font-semibold">Reproduce it</h3>
            <p className="mt-1 text-sm text-muted-foreground">From a clone with <code>linkmap.rl</code> at the root.</p>
            <div className="mt-3"><CodeBlock code={REPRODUCE} label="reproduce commands" /></div>
          </div>
        </div>
      </Section>
    </div>
  );
}
