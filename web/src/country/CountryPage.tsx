import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Seo } from '@/components/Seo';
import { Callout } from '@/components/Callout';
import { Pill, Stamp } from '@/components/Pill';
import { StakeBar } from '@/components/StakeBar';
import { CONTAINER } from '@/components/Section';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { memoSummary, type MemoSummary } from '@/engine/store';
import { initEngine, pullCompany } from '@/engine/client';
import { selectDataset } from '@/engine/dataset';
import { buildMemo, search, searchEveryWord, SOURCES, STATEMENTS, type StatementName } from '@/engine/memo';
import type { CompanyHit, Memo } from '@/engine/types';
import { describeEu, describeOfac, describeUk, euView, ofacView, ukView, type Description } from '@/engine/verdicts';
import { band, formatCount } from '@/lib/format';
import { ORIGIN, type RouteMeta } from '@/lib/routes';
import { countryMeta, type CountryConfig, type CountryCode } from './countries';

declare module '../engine/store' {
  interface Diagnostics {
    eeMemoFor?: (number: string) => Promise<MemoSummary>;
    skMemoFor?: (number: string) => Promise<MemoSummary>;
  }
}

const a = (word: string) => (/^[AEIOU]/.test(word) ? 'an' : 'a');

type MemoState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ready'; memo: Memo }
  | { kind: 'notfound'; regcode: string }
  | { kind: 'error'; message: string };

const REGIME_STATEMENTS: StatementName[] = ['ofac_50', 'uk_owned_or_controlled', 'eu_owned_or_controlled', 'effective_ownership', 'ownership_chains', 'control_paths'];

function useCountryMemo(code: CountryCode, regcode: string | undefined) {
  const [state, setState] = useState<MemoState>({ kind: 'idle' });
  useEffect(() => {
    if (!regcode) {
      setState({ kind: 'idle' });
      return undefined;
    }
    let current = true;
    setState({ kind: 'loading' });
    (async () => {
      await selectDataset(code);
      const stats = await initEngine();
      const pulled = await pullCompany(regcode);
      if (!current) return;
      if (!pulled.found) {
        setState({ kind: 'notfound', regcode });
        return;
      }
      const memo = await buildMemo(regcode, stats.witnessTotalEdges);
      if (current) setState({ kind: 'ready', memo: { ...memo, pulled } });
    })().catch((error: unknown) => {
      if (current) setState({ kind: 'error', message: error instanceof Error ? error.message : String(error) });
    });
    return () => {
      current = false;
    };
  }, [code, regcode]);
  return state;
}

function RegimeCard({ code, title, rule, description }: { code: CountryCode; title: string; rule: string; description: Description }) {
  const tone = description.status === 'blocked' ? 'blocked' : description.status === 'possible' ? 'possible' : 'clear';
  const word = description.status === 'blocked' ? 'Reached' : description.status === 'possible' ? 'Possible' : 'Not reached';
  return (
    <div className="rounded-lg border border-border p-4" data-testid={`${code}-${title.toLowerCase()}`}>
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-base font-semibold">{title}</h3>
        <Stamp tone={tone}>{word}</Stamp>
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{rule}</p>
      <p className="mt-3 text-sm leading-relaxed">{description.headline}</p>
      {description.blockers.length ? (
        <ul className="mt-3 space-y-2 text-sm">
          {description.blockers.map((blocker) => (
            <li key={blocker.line}>
              <p>{blocker.line}</p>
              {blocker.paths.map((path) => <p key={path} className="font-mono text-xs break-words text-muted-foreground">{path}</p>)}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function names(memo: Memo): Map<string, string> {
  const known = new Map<string, string>();
  for (const edge of memo.edges) {
    known.set(edge.from_id, edge.from_name);
    known.set(edge.to_id, edge.to_name);
  }
  return known;
}

function MemoBody({ config, memo }: { config: CountryConfig; memo: Memo }) {
  const code = config.code;
  const label = names(memo);
  const nameOf = (id: string) => label.get(id) ?? id;
  const listedDirectly = memo.directListings.length > 0;
  const ofac = describeOfac(ofacView(memo.ofac), listedDirectly);
  const uk = describeUk(ukView(memo.uk), ofacView(memo.ofac), memo.directUkListings.length > 0);
  const eu = describeEu(euView(memo.eu));
  const owners = [...memo.owners].sort((a, b) => b.hi - a.hi);
  return (
    <div className="space-y-8" data-testid={`${code}-memo`}>
      <header>
        <p className="text-sm font-medium text-primary">{config.register}</p>
        <h1 className="mt-1 font-heading text-3xl font-semibold tracking-tight sm:text-4xl">{memo.company?.name ?? memo.number}</h1>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Pill size="sm">{config.numberLabel} {memo.number}</Pill>
          {memo.company?.status ? <Pill size="sm">{memo.company.status}</Pill> : null}
          {memo.directListings.map((listing) => (
            <Pill key={`ofac-${listing.sdn_name ?? ''}`} tone={listing.exact_id ? 'blocked' : 'possible'} size="sm">
              {listing.exact_id ? `On the OFAC list by its ${config.numberWord}` : 'Name matches an OFAC entry'}
            </Pill>
          ))}
          {memo.directUkListings.map((listing) => (
            <Pill key={`uk-${listing.uk_name ?? ''}`} tone={listing.exact_id ? 'blocked' : 'possible'} size="sm">
              {listing.exact_id ? `On the UK list by its ${config.numberWord}` : 'Name matches a UK list entry'}
            </Pill>
          ))}
          <span>{memo.pulled ? `${formatCount(memo.pulled.nodes ?? 0)} nodes loaded, memo in ${Math.round(memo.totalMs)} ms of queries` : null}</span>
        </p>
      </header>
      <section aria-labelledby={`${code}-rulings`} className="space-y-3">
        <h2 id={`${code}-rulings`} className="text-xl font-semibold">Sanctions rulings</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <RegimeCard code={code} title="OFAC" rule="50 Percent Rule, aggregate ownership" description={ofac} />
          <RegimeCard code={code} title="UK" rule="OFSI owned or controlled, no aggregation" description={uk} />
          <RegimeCard code={code} title="EU" rule="50% or more in aggregate, or control" description={eu} />
        </div>
      </section>
      <section aria-labelledby={`${code}-owners`} className="space-y-3">
        <h2 id={`${code}-owners`} className="text-xl font-semibold">Owners through chains</h2>
        {owners.length ? (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Owner</TableHead>
                <TableHead>Type</TableHead>
                <TableHead className="w-56">Effective stake</TableHead>
                <TableHead>Chains</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {owners.map((owner) => (
                <TableRow key={owner.ownerId}>
                  <TableCell className="align-top">
                    <p className="font-medium">{owner.name}</p>
                    {owner.chains.slice(0, 2).map((chain) => (
                      <p key={chain.rel_ids.join('>')} className="font-mono text-xs break-words text-muted-foreground">
                        {chain.path.map(nameOf).join(' \u2192 ')}
                      </p>
                    ))}
                    {owner.listings.length || owner.ukListings.length ? <Pill tone="possible" size="sm" className="mt-1">on a sanctions list</Pill> : null}
                  </TableCell>
                  <TableCell className="align-top">{owner.type}</TableCell>
                  <TableCell className="align-top">
                    <p className="num text-sm">{band(owner.lo, owner.hi)}</p>
                    <StakeBar low={owner.lo} high={owner.hi} size="sm" />
                  </TableCell>
                  <TableCell className="align-top num">{owner.chainCount}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : (
          <p className="text-sm text-muted-foreground">The register lists no shareholder for this company.</p>
        )}
      </section>
      {memo.controls.length ? (
        <section aria-labelledby={`${code}-ubo`} className="space-y-3">
          <h2 id={`${code}-ubo`} className="text-xl font-semibold">Declared beneficial owners</h2>
          <p className="text-sm text-muted-foreground">The register declares these people with no percentage, so they never enter the stake sums above.</p>
          <ul className="space-y-1 text-sm">
            {memo.controls.map((control) => <li key={control.rel_id}>{control.controller_name ?? control.controller_id} <span className="text-muted-foreground">({control.controller_type})</span></li>)}
          </ul>
        </section>
      ) : null}
      <section aria-labelledby={`${code}-queries`} className="space-y-2">
        <h2 id={`${code}-queries`} className="text-xl font-semibold">Queries behind this memo</h2>
        <p className="text-sm text-muted-foreground">The same Cypher files as the UK memo, run in this tab on {a(config.country)} {config.country} store. Copy any of them into the CLI against {config.storeFile}.</p>
        <ul className="space-y-1 text-sm">
          {REGIME_STATEMENTS.map((name) => (
            <li key={name}>
              <details>
                <summary className="cursor-pointer font-mono">{SOURCES[name]}</summary>
                <pre className="mt-1 overflow-x-auto rounded-md bg-subtle p-3 text-xs">{STATEMENTS[name]}</pre>
              </details>
            </li>
          ))}
        </ul>
      </section>
      <Callout title="What this memo is" tone="note">
        {config.sourceNote}
      </Callout>
    </div>
  );
}

function Finder({ config, onOpen, initial }: { config: CountryConfig; onOpen: (regcode: string) => void; initial: string }) {
  const code = config.code;
  const [text, setText] = useState(initial);
  const [hits, setHits] = useState<CompanyHit[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const submit = useCallback(async () => {
    const typed = text.trim();
    if (!typed) return;
    if (config.regcode.test(typed)) {
      onOpen(typed);
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      await selectDataset(code);
      const found = await search(typed);
      if (found.rows.length === 1 && found.mode === 'number') onOpen(found.rows[0]?.number ?? typed);
      else if (found.rows.length) setHits(found.rows);
      else setHits((await searchEveryWord(typed)).rows);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }, [text, onOpen, config.regcode, code]);
  return (
    <div className="space-y-3">
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label htmlFor={`${code}-query`} className="sr-only">{config.adjective} {config.numberWord} or company name</label>
        <input
          id={`${code}-query`}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={`${config.numberLabel} (${config.regcode.source.match(/\d+/)?.[0] ?? ''} digits) or start of a name`}
          className="h-11 min-w-0 flex-1 rounded-md border border-border bg-background px-3 text-base outline-none focus-visible:border-foreground/40 focus-visible:ring-2 focus-visible:ring-ring/40"
          autoComplete="off"
        />
        <Button type="submit" size="lg" className="h-11 px-5" disabled={busy}>{busy ? 'Searching' : 'Screen'}</Button>
      </form>
      {problem ? <Callout tone="danger" role="alert" title="Search failed">{problem}</Callout> : null}
      {hits && !hits.length ? <p className="text-sm text-muted-foreground">No {config.adjective} company matches that text. Try the {config.numberWord}, or fewer words.</p> : null}
      {hits?.length ? (
        <ul className="divide-y divide-border rounded-lg border border-border text-sm" data-testid={`${code}-hits`}>
          {hits.map((hit) => (
            <li key={hit.number}>
              <Link to={`${config.path}/${hit.number}`} className="flex flex-wrap items-baseline justify-between gap-2 px-3 py-2 hover:bg-subtle">
                <span>{hit.name}</span>
                <span className="font-mono text-xs text-muted-foreground">{hit.number}{hit.has_owners ? '' : ', no shareholders listed'}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function CountryPage({ config }: { config: CountryConfig }) {
  const code = config.code;
  const { regcode } = useParams();
  const navigate = useNavigate();
  const state = useCountryMemo(code, regcode);
  useEffect(() => {
    window.__linkmap[config.memoHook] = async (number: string) => {
      await selectDataset(code);
      const stats = await initEngine();
      return memoSummary(number, stats.witnessTotalEdges);
    };
    void selectDataset(code);
    return () => {
      void selectDataset('uk');
    };
  }, [code, config.memoHook]);
  const route: RouteMeta = countryMeta(config, regcode, state.kind === 'ready' ? state.memo.company?.name : undefined);
  const open = useCallback((next: string) => navigate(`${config.path}/${encodeURIComponent(next)}`), [navigate, config.path]);
  return (
    <div className={`${CONTAINER} space-y-8 pb-16 ${regcode ? 'pt-4' : 'pt-10'}`}>
      <Seo route={route} />
      {regcode ? null : (
        <header className="max-w-3xl">
          <h1 className="font-heading text-4xl leading-[1.08] font-semibold tracking-tight sm:text-5xl">Screen {a(config.adjective)} {config.adjective} company</h1>
          <p className="mt-3 text-lg leading-relaxed text-muted-foreground">
            Enter {a(config.adjective)} {config.adjective} {config.numberWord} or the start of a name. The ownership chains load into your browser and the OFAC, UK and EU tests run on them, the same as for a UK company.
          </p>
        </header>
      )}
      <Finder config={config} key={regcode ?? 'start'} onOpen={open} initial={regcode ?? ''} />
      {regcode || !config.examples.length ? null : (
        <section aria-labelledby={`${code}-examples`}>
          <h2 id={`${code}-examples`} className="text-sm font-medium">Or start from an example</h2>
          <ul className="mt-2 flex flex-wrap gap-2">
            {config.examples.map((example) => (
              <li key={example.number}>
                <Link to={`${config.path}/${example.number}`} className="inline-flex min-h-11 items-center rounded-lg border border-border bg-card px-3 text-sm transition-colors hover:border-foreground/30 hover:bg-subtle">{example.name}</Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div id="memo" aria-live="polite">
        {state.kind === 'loading' ? (
          <div role="status" className="space-y-3">
            <p className="text-sm text-muted-foreground">Loading the ownership chains from the {config.country} shards, then running the memo.</p>
            <Skeleton className="h-40 rounded-xl" />
          </div>
        ) : null}
        {state.kind === 'ready' ? <MemoBody config={config} memo={state.memo} /> : null}
        {state.kind === 'notfound' ? (
          <Callout title={`No ${config.adjective} company numbered ${state.regcode}`}>
            {config.numberShape}, such as {config.sampleNumber}. Check the number, or search by the start of the name.
          </Callout>
        ) : null}
        {state.kind === 'error' ? <Callout tone="danger" role="alert" title="Could not build the memo">{state.message}</Callout> : null}
      </div>
      <p className="text-sm text-muted-foreground">
        Screening a UK company instead? <Link to="/screen" className="link">Open the UK screen</Link>. {ORIGIN.replace('https://', '')}{config.path}/&lt;{config.numberWord}&gt; links to any memo.
      </p>
    </div>
  );
}
