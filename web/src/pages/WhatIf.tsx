import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Seo } from '@/components/Seo';
import { PageHeader } from '@/components/PageHeader';
import { repoFile } from '@/components/SourceLine';
import { Input } from '@/components/ui/input';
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
  'Rerun queries/ofac_50_all.cypher inside the same transaction. Stakes held through other blockers now count.',
  'Roll the transaction back, then prove the copy is unchanged: no what-if node is left and the screening rows equal those from before.',
];

type Row = (typeof data.rows)[number];

export default function WhatIf() {
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const rows = useMemo<Row[]>(
    () => (needle ? data.rows.filter((row) => row.party.toLowerCase().includes(needle) || row.memo.toLowerCase().includes(needle) || row.kind.toLowerCase().includes(needle)) : data.rows),
    [needle],
  );
  const { stats, transaction, handCheck } = data;

  return (
    <>
      <Seo route={ROUTES.whatIf} />
      <PageHeader title="What if one party were designated?">
        <p>For every owner in the register, how many companies would the OFAC 50 Percent Rule newly block if that one party alone were designated. The top of the list is leads for an analyst: large holding groups and nominee or corporate-services firms. It measures how much a party holds, not how likely a designation is. No real party is accused.</p>
      </PageHeader>
      <div className="mx-auto max-w-6xl space-y-14 px-4 py-12 sm:px-6">
        <section aria-labelledby="method-title">
          <h2 id="method-title" className="font-heading text-3xl font-semibold">The method: a rolled-back transaction</h2>
          <p className="mt-1 max-w-prose text-ink-soft">The what-if edits a copy of the graph and never keeps the edit.</p>
          <ol className="mt-5 max-w-3xl list-decimal space-y-2 pl-5 leading-relaxed">
            {STEPS.map((step) => <li key={step}>{step}</li>)}
          </ol>
          <p className="mt-4 max-w-3xl text-sm text-ink-soft">
            The ranking below counts, for each party, the companies its designation alone puts at a confirmed 50% or more (lower bound of the share bands, up to 6 ownership hops). The ranking ignores stakes held through other blockers; the transaction includes them. Script <a href={repoFile('scripts/what_if.py')} className="font-mono text-teal underline underline-offset-2">scripts/what_if.py</a>, ranking <a href={repoFile('scripts/designation_impact.py')} className="font-mono text-teal underline underline-offset-2">scripts/designation_impact.py</a>.
          </p>
        </section>

        <section aria-labelledby="verified-title">
          <h2 id="verified-title" className="font-heading text-3xl font-semibold">What was checked</h2>
          <ul className="mt-5 divide-y divide-rule border-y border-rule">
            <li data-testid="what-if-number" className="grid gap-x-8 gap-y-2 py-5 md:grid-cols-[13rem_1fr]">
              <p className="num font-heading text-3xl leading-none font-semibold">{transaction.agreed} of {transaction.of}</p>
              <div>
                <p className="font-medium">Top parties where the transaction matches the ranking, each with a clean rollback</p>
                <p className="mt-1 text-xs text-ink-soft">Script <a href={repoFile('scripts/what_if_check.py')} className="font-mono text-teal underline underline-offset-2">scripts/what_if_check.py</a>, output <a href={repoFile('results/what_if_check.txt')} className="font-mono text-teal underline underline-offset-2">results/what_if_check.txt</a></p>
              </div>
            </li>
            <li data-testid="what-if-number" className="grid gap-x-8 gap-y-2 py-5 md:grid-cols-[13rem_1fr]">
              <p className="num font-heading text-3xl leading-none font-semibold">{handCheck.standing} of {handCheck.of}</p>
              <div>
                <p className="font-medium">Reached companies still showing the designated party at its snapshot band, on every link, on the live Companies House PSC page</p>
                <p className="mt-1 text-sm text-ink-soft">Sample of 3 reached companies for each of 3 top parties, seed {handCheck.seed}. {handCheck.throughIntermediate} of the {handCheck.of} goes through an intermediate company. The re-run on {handCheck.date} used {handCheck.freshRequests} fresh requests (cached pages). Filing pages were not fetched.</p>
                <p className="mt-1 text-xs text-ink-soft">Script <a href={repoFile('scripts/what_if_handcheck.py')} className="font-mono text-teal underline underline-offset-2">scripts/what_if_handcheck.py</a>, output <a href={repoFile('results/what_if_handcheck.txt')} className="font-mono text-teal underline underline-offset-2">results/what_if_handcheck.txt</a></p>
              </div>
            </li>
            <li data-testid="what-if-number" className="grid gap-x-8 gap-y-2 py-5 md:grid-cols-[13rem_1fr]">
              <p className="num font-heading text-3xl leading-none font-semibold">{format(stats.partiesTenOrMore)}</p>
              <div>
                <p className="font-medium">Parties whose designation alone would put 10 or more companies at a confirmed 50% or more</p>
                <p className="mt-1 text-sm text-ink-soft">{format(stats.partiesTwoOrMore)} parties reach 2 or more, out of {format(stats.partiesWithStake)} that own a company with a share band.</p>
                <p className="mt-1 text-xs text-ink-soft">Script <a href={repoFile('scripts/designation_impact.py')} className="font-mono text-teal underline underline-offset-2">scripts/designation_impact.py</a>, output <a href={repoFile('results/designation_impact.txt')} className="font-mono text-teal underline underline-offset-2">results/designation_impact.txt</a></p>
              </div>
            </li>
          </ul>
        </section>

        <section aria-labelledby="ranking-title">
          <h2 id="ranking-title" className="font-heading text-3xl font-semibold">The top {data.rows.length} parties</h2>
          <p className="mt-1 max-w-prose text-ink-soft">Companies link to their screening memo. People and entries without a valid company number have no memo. Full ranking: <a href={repoFile('results/designation_impact.tsv')} className="font-mono text-teal underline underline-offset-2">results/designation_impact.tsv</a>.</p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <label htmlFor="what-if-search" className="text-sm font-medium">Search</label>
            <Input id="what-if-search" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, number, Company or Person" className="max-w-sm" />
            <p role="status" data-testid="what-if-count" className="text-sm text-ink-soft">{rows.length} of {data.rows.length} parties</p>
          </div>
          <div className="mt-4 border-y border-rule">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12 text-right">Rank</TableHead>
                  <TableHead>Party</TableHead>
                  <TableHead>Kind</TableHead>
                  <TableHead className="text-right">Confirmed at 50%+</TableHead>
                  <TableHead className="text-right">Possible</TableHead>
                  <TableHead className="text-right">Reached</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.rank} data-testid="what-if-row">
                    <TableCell className="num text-right">{row.rank}</TableCell>
                    <TableCell className="whitespace-normal">
                      {row.memo ? <Link to={`/screen/${row.memo}`} className="text-teal underline underline-offset-2">{row.party}</Link> : row.party}
                      {row.memo ? <span className="num ml-2 text-xs text-ink-soft">{row.memo}</span> : null}
                    </TableCell>
                    <TableCell>{row.kind}</TableCell>
                    <TableCell className="num text-right font-medium">{format(row.confirmed)}</TableCell>
                    <TableCell className="num text-right">{format(row.possible)}</TableCell>
                    <TableCell className="num text-right">{format(row.reached)}</TableCell>
                  </TableRow>
                ))}
                {rows.length === 0 ? <TableRow><TableCell colSpan={6} className="py-6 text-center text-ink-soft">No party in the top {data.rows.length} matches.</TableCell></TableRow> : null}
              </TableBody>
            </Table>
          </div>
        </section>

        <section aria-labelledby="reproduce-title">
          <h2 id="reproduce-title" className="font-heading text-3xl font-semibold">Reproduce it</h2>
          <p className="mt-1 text-ink-soft">From a clone of the repository with <code className="font-mono text-[0.9em]">linkmap.rl</code> at the root.</p>
          <pre className="mt-4 overflow-x-auto border border-rule bg-muted/50 p-4 font-mono text-sm leading-relaxed">{REPRODUCE}</pre>
        </section>
      </div>
    </>
  );
}
