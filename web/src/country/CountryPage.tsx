import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Seo } from '@/components/Seo';
import { Callout } from '@/components/Callout';
import { Pill, Stamp } from '@/components/Pill';
import { StakeBar } from '@/components/StakeBar';
import { CONTAINER, Section } from '@/components/Section';
import { PageHeader } from '@/components/PageHeader';
import { MemoSection } from '@/screen/MemoSection';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { SearchIcon } from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { memoSummary, type MemoSummary } from '@/engine/store';
import { initEngine, pullCompany } from '@/engine/client';
import { selectDataset } from '@/engine/dataset';
import { buildMemo, search, searchEveryWord, SOURCES, STATEMENTS, type StatementName } from '@/engine/memo';
import type { CompanyHit, Memo } from '@/engine/types';
import { describeEu, describeOfac, describeUk, euView, ofacView, ukView, type Description } from '@/engine/verdicts';
import { band, formatCount } from '@/lib/format';
import { type RouteMeta } from '@/lib/routes';
import { cn } from '@/lib/utils';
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

const VERDICT_WORDS: Record<'ofac' | 'uk' | 'eu', Record<Description['status'], string>> = {
  ofac: { blocked: 'Blocked', possible: 'Possibly blocked', ok: 'Not blocked' },
  uk: { blocked: 'Owned or controlled', possible: 'Possibly owned or controlled', ok: 'Not owned or controlled' },
  eu: { blocked: 'Owned or controlled', possible: 'Possibly owned or controlled', ok: 'Not owned or controlled' },
};

function RegimeRow({ code, regime, title, rule, description }: { code: CountryCode; regime: 'ofac' | 'uk' | 'eu'; title: string; rule: string; description: Description }) {
  const tone = description.status === 'blocked' ? 'blocked' : description.status === 'possible' ? 'possible' : 'clear';
  return (
    <div className="grid gap-x-8 gap-y-3 py-5 first:pt-0 last:pb-0 md:grid-cols-[12rem_minmax(0,1fr)]" data-testid={`${code}-${title.toLowerCase()}`}>
      <div>
        <h3 className="text-base font-semibold">{title}</h3>
        <p className="text-sm text-muted-foreground">{rule}</p>
      </div>
      <div className="min-w-0 max-w-3xl">
        <Stamp tone={tone} size="lg">{VERDICT_WORDS[regime][description.status] ?? description.status}</Stamp>
        <p className="mt-3 leading-relaxed">{description.headline}</p>
        {description.blockers.length ? (
          <ul className="mt-3 space-y-3">
            {description.blockers.map((blocker) => (
              <li key={blocker.line}>
                <p>{blocker.line}</p>
                {blocker.paths.map((path) => (
                  <p key={path} className={cn('mt-1 border-l-2 pl-3 text-sm break-words text-muted-foreground', tone === 'blocked' ? 'border-danger/40' : 'border-border')}>{path}</p>
                ))}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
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

function listingWord(listings: Memo['owners'][number]['listings']) {
  return listings.some((listing) => listing.exact_id) ? { tone: 'blocked' as const, word: 'On a list by number' } : { tone: 'possible' as const, word: 'Shares a name with a list entry' };
}

function DirectListings({ config, memo }: { config: CountryConfig; memo: Memo }) {
  if (!memo.directListings.length && !memo.directUkListings.length) return null;
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      {memo.directListings.map((listing) => (
        <Stamp key={`ofac-${listing.sdn_name ?? ''}`} tone={listing.exact_id ? 'blocked' : 'possible'}>
          {listing.exact_id ? `On the OFAC list by its ${config.numberWord}` : 'Shares a name with an OFAC entry'}
        </Stamp>
      ))}
      {memo.directUkListings.map((listing) => (
        <Stamp key={`uk-${listing.uk_name ?? ''}`} tone={listing.exact_id ? 'blocked' : 'possible'}>
          {listing.exact_id ? `On the UK list by its ${config.numberWord}` : 'Shares a name with a UK list entry'}
        </Stamp>
      ))}
    </div>
  );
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
    <div data-testid={`${code}-memo`}>
      <MemoSection id={`${code}-rulings`} title="Sanctions rulings" lede="LinkMap tests the same ownership chains under the US, UK and EU rules. Each ruling lists the paths behind it.">
        <div className="divide-y divide-border">
          <RegimeRow code={code} regime="ofac" title="OFAC" rule="50 Percent Rule, aggregate ownership" description={ofac} />
          <RegimeRow code={code} regime="uk" title="UK" rule="OFSI owned or controlled, no aggregation" description={uk} />
          <RegimeRow code={code} regime="eu" title="EU" rule="50% or more in aggregate, or control" description={eu} />
        </div>
      </MemoSection>
      <MemoSection id={`${code}-owners`} title="Owners through chains" lede="Every owner above the company, with its stake multiplied along each chain.">
        {owners.length ? (
          <ul className="divide-y divide-border">
            {owners.map((owner) => {
              const listed = owner.listings.length || owner.ukListings.length ? listingWord([...owner.listings, ...owner.ukListings]) : null;
              return (
                <li key={owner.ownerId} className="grid gap-x-8 gap-y-2 py-4 sm:grid-cols-[minmax(0,1fr)_12rem]">
                  <div className="min-w-0">
                    <p className="font-medium">{owner.name} <span className="font-normal text-muted-foreground">{owner.type}, {owner.chainCount} chain{owner.chainCount === 1 ? '' : 's'}</span></p>
                    {owner.chains.slice(0, 2).map((chain) => (
                      <p key={chain.rel_ids.join('>')} className="mt-1 text-sm break-words text-muted-foreground">
                        {chain.path.map(nameOf).join(' \u2192 ')}
                      </p>
                    ))}
                    {listed ? <Pill tone={listed.tone} className="mt-2">{listed.word}</Pill> : null}
                  </div>
                  <div>
                    <p className="num font-semibold">{band(owner.lo, owner.hi)}</p>
                    <StakeBar low={owner.lo} high={owner.hi} size="sm" />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-muted-foreground">The register lists no shareholder for this company.</p>
        )}
      </MemoSection>
      {memo.controls.length ? (
        <MemoSection id={`${code}-ubo`} title="Declared beneficial owners" lede="The register declares these people with no percentage, so they never enter the stake sums above.">
          <ul className="divide-y divide-border">
            {memo.controls.map((control) => <li key={control.rel_id} className="py-2">{control.controller_name ?? control.controller_id} <span className="text-muted-foreground">({control.controller_type})</span></li>)}
          </ul>
        </MemoSection>
      ) : null}
      <MemoSection id={`${code}-queries`} title="Queries behind this memo" lede={`These are the same Cypher files as the UK memo, run in this tab on the ${config.adjective} store. Copy any of them into the CLI to run against ${config.storeFile}.`}>
        <ul className="divide-y divide-border">
          {REGIME_STATEMENTS.map((name) => (
            <li key={name}>
              <details className="group">
                <summary className="min-h-11 cursor-pointer py-3 font-mono text-sm">{SOURCES[name]}</summary>
                <pre className="mb-3 overflow-x-auto rounded-lg border bg-muted/50 p-3 font-mono text-sm">{STATEMENTS[name]}</pre>
              </details>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-sm text-muted-foreground">{memo.pulled ? `Loaded ${formatCount(memo.pulled.nodes ?? 0)} nodes and ran the memo queries in ${Math.round(memo.totalMs)} ms.` : null}</p>
        <Callout title="What this memo is" className="mt-6 max-w-3xl">{config.sourceNote}</Callout>
      </MemoSection>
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
    <div className="max-w-2xl space-y-3">
      <form
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <label htmlFor={`${code}-query`} className="sr-only">{config.adjective} {config.numberWord} or company name</label>
        <InputGroup className="h-14 rounded-lg bg-background shadow-xs">
          <InputGroupAddon className="pl-4"><SearchIcon aria-hidden="true" /></InputGroupAddon>
          <InputGroupInput
            id={`${code}-query`}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={`${config.numberLabel} or name`}
            className="text-base md:text-base"
            autoComplete="off"
          />
          <InputGroupAddon align="inline-end" className="pr-1.5">
            <InputGroupButton type="submit" variant="default" size="sm" className="h-11 rounded-md px-5" disabled={busy}>{busy ? 'Searching' : 'Screen'}</InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </form>
      <p className="text-sm text-muted-foreground">{config.numberShape}, such as {config.sampleNumber}.</p>
      {problem ? <Callout tone="danger" role="alert" title="Search failed">{problem}</Callout> : null}
      {hits && !hits.length ? <p className="text-sm text-muted-foreground">No {config.adjective} company matches that text. Try the {config.numberWord}, or fewer words.</p> : null}
      {hits?.length ? (
        <ul className="divide-y rounded-xl border *:px-4 sm:*:px-5" data-testid={`${code}-hits`}>
          {hits.map((hit) => (
            <li key={hit.number}>
              <Link to={`${config.path}/${hit.number}`} className="flex min-h-11 flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 py-2 hover:underline hover:underline-offset-4">
                <span>{hit.name}</span>
                <span className="num text-sm text-muted-foreground">{hit.number}{hit.has_owners ? '' : ', no shareholders listed'}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const exampleParts = (name: string) => {
  const match = /^(.*?) \((.*)\)$/.exec(name);
  return match ? { name: match[1] ?? name, why: match[2] ?? '' } : { name, why: '' };
};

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
  const memo = state.kind === 'ready' ? state.memo : null;
  const backLink = <Link to={config.path} className="link inline-flex min-h-11 items-center text-muted-foreground">{config.register}</Link>;
  return (
    <>
      <Seo route={route} />
      {regcode ? (
        <PageHeader crumb={backLink} title={memo?.company?.name ?? regcode}>
          <p>
            {config.numberLabel} <span className="num text-foreground">{regcode}</span>{memo?.company?.status ? `, ${memo.company.status}` : ''}. LinkMap works out in this tab who owns it through every chain and how the OFAC, UK and EU rules apply.
          </p>
          {memo ? <DirectListings config={config} memo={memo} /> : null}
        </PageHeader>
      ) : (
        <PageHeader title={`Screen ${a(config.adjective)} ${config.adjective} company`}>
          <p>Enter {a(config.adjective)} {config.adjective} {config.numberWord} or the start of a name to see who owns the company through chains and whether the OFAC, UK or EU sanctions rules reach it.</p>
        </PageHeader>
      )}
      {regcode ? null : (
        <div className={cn(CONTAINER, 'space-y-12 pt-10 pb-16 sm:pt-12 sm:pb-24')}>
          <Finder config={config} key="start" onOpen={open} initial="" />
          {config.examples.length ? (
            <section aria-labelledby={`${code}-examples`}>
              <h2 id={`${code}-examples`} className="text-xl font-semibold tracking-tight">Or start from an example</h2>
              <ul className="mt-5 grid gap-3 md:grid-cols-3">
                {config.examples.map((example) => {
                  const parts = exampleParts(example.name);
                  return (
                    <li key={example.number} className="min-w-0">
                      <Link to={`${config.path}/${example.number}`} className="group flex h-full flex-col gap-1 rounded-xl border bg-card p-4 transition-colors hover:bg-muted/50">
                        <span className="num text-xs text-muted-foreground">{example.number}</span>
                        <span className="font-medium group-hover:underline group-hover:underline-offset-4">{parts.name}</span>
                        {parts.why ? <span className="text-sm text-muted-foreground">{parts.why}</span> : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          <p className="text-sm text-muted-foreground">
            Screening a UK company instead? <Link to="/screen" className="link">Open the UK screen</Link>.
          </p>
        </div>
      )}
      <div id="memo" aria-live="polite" className={regcode ? 'pt-8' : undefined}>
        {state.kind === 'loading' ? (
          <div role="status" className={cn(CONTAINER, 'space-y-3 pb-16')}>
            <p className="text-muted-foreground">Loading every owner above this company from the {config.country} register files, then writing the memo.</p>
            <Skeleton className="h-40 rounded-xl" />
          </div>
        ) : null}
        {memo ? <MemoBody config={config} memo={memo} /> : null}
        {state.kind === 'notfound' ? (
          <div className={cn(CONTAINER, 'pb-16')}>
            <Callout title={`No ${config.adjective} company numbered ${state.regcode}`}>
              {config.numberShape}, such as {config.sampleNumber}. Check the number, or search by the start of the name.
            </Callout>
          </div>
        ) : null}
        {state.kind === 'error' ? <div className={cn(CONTAINER, 'pb-16')}><Callout tone="danger" role="alert" title="Could not build the memo">{state.message}</Callout></div> : null}
      </div>
      {regcode ? (
        <Section id={`${code}-another`} title={`Screen another ${config.adjective} company`} className="pb-6">
          <Finder config={config} key={regcode} onOpen={open} initial="" />
        </Section>
      ) : null}
    </>
  );
}
