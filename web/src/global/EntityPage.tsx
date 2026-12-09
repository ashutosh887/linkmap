import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { LoaderCircleIcon, SearchIcon } from 'lucide-react';
import { CONTAINER, Section } from '@/components/Section';
import { PageHeader } from '@/components/PageHeader';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { MemoSection } from '@/screen/MemoSection';
import { CodeBlock } from '@/components/CodeBlock';
import { Stamp, type PillTone } from '@/components/Pill';
import { applyHead } from '@/lib/head';
import { cn } from '@/lib/utils';
import { formatInteger, globalStore } from '@/content/measured';
import { GLOBAL_EXAMPLES } from './examples';
import { LEI_SHAPE, gleifRecord, globalMemo, searchGleif, type GleifRecord, type GlobalMemo, type ListingRow, type ScreenRow } from './client';

const CONSOLIDATION_NOTE = 'GLEIF records accounting consolidation, meaning which company includes which in its financial statements. It never records a shareholding percentage. '
  + 'A listed consolidating parent indicates control. The OFAC 50 Percent Rule needs aggregate ownership of 50% or more, which GLEIF does not record, '
  + 'so the OFAC reading is control indicated, percentage unknown. The UK and EU owned-or-controlled tests also count control, so the same parent is evidence for them, still to be confirmed against ownership records.';

const EXCEPTION_WORDS: Record<string, string> = {
  NATURAL_PERSONS: 'controlled by natural persons',
  NON_CONSOLIDATING: 'the parent does not consolidate it',
  NO_KNOWN_PERSON: 'no known person controls it',
  NON_PUBLIC: 'the parent is not public',
  NO_LEI: 'the parent has no LEI',
  BINDING_LEGAL_COMMITMENTS: 'binding legal commitments prevent disclosure',
  LEGAL_OBSTACLES: 'legal obstacles prevent disclosure',
  DISCLOSURE_DETRIMENTAL: 'disclosure would be detrimental',
  DETRIMENT_NOT_EXCLUDED: 'detriment not excluded',
  CONSENT_NOT_OBTAINED: 'consent not obtained',
};

const VERDICT_TONE: Record<ScreenRow['verdict'], PillTone> = {
  LISTED: 'blocked',
  'CONTROL INDICATED, PERCENTAGE UNKNOWN': 'blocked',
  'LEAD ONLY': 'possible',
  'NO LISTING FOUND': 'clear',
};

const REGIME_NAMES: Record<ScreenRow['regime'], string> = { OFAC: 'OFAC SDN, 50 Percent Rule', UK: 'UK owned or controlled', EU: 'EU owned or controlled' };
const REGIME_ORDER: ScreenRow['regime'][] = ['OFAC', 'UK', 'EU'];

type State =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'memo'; memo: Extract<GlobalMemo, { found: true }> }
  | { kind: 'outside'; lei: string; record: GleifRecord | null; recordError?: string }
  | { kind: 'error'; message: string };

function exceptionLine(kind: string, reason: string | null) {
  if (!reason) return `No ${kind} parent reported and no reporting exception filed.`;
  return `No ${kind} parent reported. GLEIF reporting exception ${reason}: ${EXCEPTION_WORDS[reason] ?? reason.toLowerCase().replace(/_/g, ' ')}.`;
}

function basisLine(row: ListingRow) {
  if (row.method === 'lei-identifier') return 'The list entry quotes this LEI.';
  const parts = [`Exact normalised name "${row.normalised_name}" (${row.name_field} name)`,
    `${row.candidates} list entr${row.candidates === 1 ? 'y' : 'ies'}`, `${row.lei_candidates} LEI${row.lei_candidates === 1 ? '' : 's'} with this name`];
  if (row.alias_only) parts.push('alias only');
  if (row.country_conflict) parts.push(`country conflict: list ${row.list_countries || '?'}, LEI ${row.country || '?'}`);
  else if (row.match_strength === 'name_country') parts.push(`country agrees (${row.country})`);
  return `${parts.join(', ')}.`;
}

const sentenceCase = (text: string) => text.charAt(0) + text.slice(1).toLowerCase();

function Search({ initial }: { initial: string }) {
  const navigate = useNavigate();
  const [text, setText] = useState(initial);
  const [hits, setHits] = useState<{ lei: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const value = text.trim();
    if (value.length < 3 || LEI_SHAPE.test(value.toUpperCase())) {
      setHits([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => {
      setBusy(true);
      searchGleif(value, controller.signal)
        .then((found) => { setHits(found); setError(null); })
        .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason)); })
        .finally(() => setBusy(false));
    }, 250);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [text]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const value = text.trim().toUpperCase();
    if (LEI_SHAPE.test(value)) navigate(`/entity/${value}`);
    else if (hits[0]) navigate(`/entity/${hits[0].lei}`);
  };

  return (
    <form onSubmit={submit} role="search" className="max-w-2xl">
      <label htmlFor="global-search" className="sr-only">LEI or company name, any country</label>
      <InputGroup className="h-14 rounded-lg bg-background shadow-xs">
        <InputGroupAddon className="pl-4"><SearchIcon aria-hidden="true" /></InputGroupAddon>
        <InputGroupInput
          id="global-search"
          data-testid="global-search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="An LEI or a company name"
          autoComplete="off"
          className="text-base md:text-base"
        />
        <InputGroupAddon align="inline-end" className="pr-1.5">
          <InputGroupButton type="submit" variant="default" size="sm" className="h-11 rounded-md px-5">Screen</InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
      {busy ? <p className="mt-2 text-sm text-muted-foreground">Searching GLEIF names…</p> : null}
      {error ? <p className="mt-2 text-sm text-danger">Name search failed: {error}. An LEI still works.</p> : null}
      {hits.length ? (
        <ul className="mt-3 divide-y rounded-xl border bg-popover shadow-md *:px-4" data-testid="global-hits">
          {hits.slice(0, 8).map((hit) => (
            <li key={hit.lei}>
              <Link to={`/entity/${hit.lei}`} className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 py-2 hover:underline hover:underline-offset-4">
                <span>{hit.name}</span><span className="num text-sm text-muted-foreground">{hit.lei}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-3 text-sm text-muted-foreground">Names come from the GLEIF search API. The screening itself runs in your browser on the LinkMap LEI store.</p>
    </form>
  );
}

function RulingRows({ children }: { children: React.ReactNode }) {
  return <dl className="divide-y divide-border" data-testid="global-ruling">{children}</dl>;
}

function RulingRow({ regime, verdict, label, children }: { regime: string; verdict: string; label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-x-8 gap-y-2 py-4 first:pt-0 last:pb-0 md:grid-cols-[14rem_minmax(0,1fr)] md:items-center" data-regime={regime} data-verdict={verdict}>
      <dt className="font-medium">{label}</dt>
      <dd className="flex flex-wrap items-center gap-x-4 gap-y-2">{children}</dd>
    </div>
  );
}

function Ruling({ screen }: { screen: ScreenRow[] }) {
  const byRegime = new Map(screen.map((row) => [row.regime, row]));
  return (
    <MemoSection id="ruling" title="Ruling" lede="A screening lead, not legal advice.">
      <RulingRows>
        {REGIME_ORDER.map((regime) => {
          const row = byRegime.get(regime);
          if (!row) return null;
          return (
            <RulingRow key={regime} regime={regime} verdict={row.verdict} label={REGIME_NAMES[regime]}>
              <Stamp tone={VERDICT_TONE[row.verdict]}>{sentenceCase(row.verdict)}</Stamp>
              <span className="text-sm text-muted-foreground">
                {row.self_listed ? 'Listed itself. ' : ''}{row.listed_parents} listed parent{row.listed_parents === 1 ? '' : 's'}, {row.lead_entities} with leads only
              </span>
            </RulingRow>
          );
        })}
        <RulingRow regime="UN" verdict="NOT LOADED" label="UN Security Council list">
          <Stamp tone="neutral">Not loaded</Stamp>
          <span className="text-sm text-muted-foreground">The UN terms of use do not allow redistribution.</span>
        </RulingRow>
      </RulingRows>
    </MemoSection>
  );
}

function ChainRow({ row, note, indent = 0, dashed = false }: { row: { lei: string; name: string; country: string | null }; note: string; indent?: number; dashed?: boolean }) {
  return (
    <li className={cn('py-3', dashed && 'text-muted-foreground')} style={{ paddingLeft: `${Math.min(indent, 6) * 1.25}rem` }}>
      <Link to={`/entity/${row.lei}`} className="font-medium text-foreground underline-offset-4 hover:underline">{row.name}</Link>{' '}
      <span className="text-muted-foreground">({row.country}) {note}</span>
    </li>
  );
}

function MemoHeader({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <PageHeader crumb={<Link to="/entity" className="link inline-flex min-h-11 items-center text-muted-foreground">Screen any LEI</Link>} title={name}>
      {children}
    </PageHeader>
  );
}

function MemoView({ memo }: { memo: Extract<GlobalMemo, { found: true }> }) {
  const { entity, chain, listings } = memo;
  const direct = chain.filter((row) => row.direct_hops !== null);
  const ultimateOnly = chain.filter((row) => row.ultimate_parent && row.direct_hops === null);
  const hasUltimate = chain.some((row) => row.ultimate_parent);
  const others = chain.filter((row) => row.direct_hops === null && !row.ultimate_parent);
  const rerun = `relate --database linkmap-global.rl --read-only --param lei='"${entity.lei}"' -c "$(cat queries/global_screen.cypher)"`;
  return (
    <article data-testid="global-memo" data-lei={entity.lei}>
      <MemoHeader name={entity.name}>
        <p>This memo follows its GLEIF parent chain up to the ultimate parent and shows every OFAC, UK and EU listing anywhere in that chain.</p>
        <p className="mt-2 text-base">
          LEI <span className="num text-foreground">{entity.lei}</span>, {entity.city ? `${entity.city}, ` : ''}{entity.country ?? '?'}, jurisdiction {entity.jurisdiction ?? '?'}, entity {entity.entity_status?.toLowerCase()}, LEI {entity.registration_status?.toLowerCase()}.{' '}
          <a className="link inline-flex min-h-11 items-center" href={`https://search.gleif.org/#/record/${entity.lei}`} target="_blank" rel="noreferrer">GLEIF record</a>
        </p>
      </MemoHeader>
      <div className="pt-8">
        <Ruling screen={memo.screen} />
        <MemoSection id="chain" title="Parent chain" lede="GLEIF accounting consolidation, from this entity up to the ultimate parent.">
          <ol className="divide-y divide-border" data-testid="global-chain">
            <li className="py-3"><span className="font-semibold">{entity.name}</span> <span className="text-muted-foreground">({entity.country}) this entity</span></li>
            {direct.map((row) => (
              <ChainRow key={row.lei} row={row} indent={row.direct_hops ?? 0} note={[row.direct_parent ? 'direct parent' : null, row.ultimate_parent ? 'declared ultimate parent' : null].filter(Boolean).join(', ') || `${row.direct_hops} hops up`} />
            ))}
            {ultimateOnly.map((row) => <ChainRow key={row.lei} row={row} dashed note="declared ultimate parent, not reached through direct parents" />)}
            {others.map((row) => <ChainRow key={row.lei} row={row} dashed note={`above it through a declared ultimate parent, ${row.hops} hops`} />)}
          </ol>
          {!direct.length ? <p className="mt-3 text-muted-foreground">{exceptionLine('direct', entity.direct_parent_exception)}</p> : null}
          {!hasUltimate ? <p className="mt-1 text-muted-foreground">{exceptionLine('ultimate', entity.ultimate_parent_exception)}</p> : null}
        </MemoSection>
        <MemoSection id="listings" title="Listings anywhere in the chain">
          {listings.length ? (
            <ul className="divide-y divide-border" data-testid="global-listings">
              {listings.map((row) => (
                <li key={`${row.regime}-${row.lei}-${row.list_id}-${row.normalised_name}`} className="grid gap-x-8 gap-y-2 py-4 md:grid-cols-[12rem_minmax(0,1fr)]">
                  <div className="flex flex-wrap items-center gap-3 md:block">
                    <p className="font-semibold">{row.regime}</p>
                    <Stamp tone={row.strong ? 'blocked' : 'possible'} className="md:mt-2">{row.strong ? 'Match' : 'Lead'}</Stamp>
                  </div>
                  <div className="min-w-0 max-w-3xl space-y-1">
                    <p>{row.list_name} <span className="num text-muted-foreground">{row.list_id}</span></p>
                    <p className="text-sm break-words text-muted-foreground">{row.programme}</p>
                    <p className="text-sm">In the chain: {row.hops === 0 ? 'this entity' : <>{row.name} <span className="text-muted-foreground">({row.country}), {row.hops} up</span></>}</p>
                    <p className="text-sm text-muted-foreground">{basisLine(row)}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : <p className="text-muted-foreground">None on OFAC SDN, the UK Sanctions List or the EU financial sanctions list.</p>}
        </MemoSection>
        <MemoSection id="limits" title="What this cannot tell you">
          <div className="max-w-prose space-y-3 leading-relaxed text-muted-foreground">
            <p>{CONSOLIDATION_NOTE}</p>
            <p>Name matches use exact normalised names. A match needs one list entry, a primary name, two or more words, no country conflict and only one LEI with that name, or an LEI quoted in the list entry. Anything weaker is a lead.</p>
          </div>
        </MemoSection>
        <MemoSection id="rerun" title="Re-run it">
          <CodeBlock code={rerun} label="the re-run command" />
          <p className="mt-2 text-sm text-muted-foreground">
            Loaded {memo.closure.entities} entities and {memo.closure.listings} list edges from {memo.closure.shards.length} file{memo.closure.shards.length === 1 ? '' : 's'}. Queries took {memo.queryMs.toFixed(0)} ms, {memo.totalMs.toFixed(0)} ms in all. GLEIF Golden Copy 2026-12-02, CC0.
          </p>
        </MemoSection>
      </div>
    </article>
  );
}

function Outside({ lei, record, recordError }: { lei: string; record: GleifRecord | null; recordError?: string }) {
  return (
    <article data-testid="global-outside" data-lei={lei}>
      <MemoHeader name={record?.name ?? lei}>
        {record ? (
          <p>LEI <span className="num text-foreground">{lei}</span>, {record.city ? `${record.city}, ` : ''}{record.country}, entity {record.entityStatus?.toLowerCase()}, LEI {record.registrationStatus?.toLowerCase()} (live GLEIF API record).</p>
        ) : <p>{recordError ? `The GLEIF API did not answer (${recordError}).` : 'GLEIF has no record for this LEI.'}</p>}
      </MemoHeader>
      <div className="pt-8">
        <MemoSection id="ruling" title="Ruling" lede="This LEI is outside the LinkMap screening graph. In the GLEIF Golden Copy of 2026-12-02 it has no consolidating parent, no consolidated child and no OFAC, UK or EU list edge, so there is no chain to screen. GLEIF does not record shareholders, so an owner outside GLEIF stays unseen.">
          <RulingRows>
            {REGIME_ORDER.map((regime) => (
              <RulingRow key={regime} regime={regime} verdict="NO LISTING FOUND" label={REGIME_NAMES[regime]}>
                <Stamp tone={VERDICT_TONE['NO LISTING FOUND']}>No listing found</Stamp>
              </RulingRow>
            ))}
          </RulingRows>
        </MemoSection>
      </div>
    </article>
  );
}

export default function EntityPage() {
  const { lei: raw } = useParams();
  const lei = raw?.toUpperCase();
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [params] = useSearchParams();

  useEffect(() => {
    applyHead({
      path: lei ? `/entity/${lei}` : '/entity',
      title: lei ? `LEI ${lei}: parent chain sanctions memo | LinkMap` : 'Check an LEI\'s declared parents | LinkMap',
      description: `Compliance analysts check any of ${formatInteger(globalStore.leis)} LEI entities, its GLEIF parent chain to the ultimate parent and any OFAC, UK or EU listing in it.`,
    });
  }, [lei]);

  useEffect(() => {
    if (!lei) {
      setState({ kind: 'idle' });
      return;
    }
    if (!LEI_SHAPE.test(lei)) {
      setState({ kind: 'error', message: `${raw} is not an LEI. An LEI has 20 characters and ends in two digits.` });
      return;
    }
    let live = true;
    setState({ kind: 'loading' });
    globalMemo(lei)
      .then(async (memo) => {
        if (!live) return;
        if (memo.found) {
          setState({ kind: 'memo', memo });
          return;
        }
        try {
          const record = await gleifRecord(lei);
          if (live) setState({ kind: 'outside', lei, record });
        } catch (reason) {
          if (live) setState({ kind: 'outside', lei, record: null, recordError: reason instanceof Error ? reason.message : String(reason) });
        }
      })
      .catch((reason: unknown) => { if (live) setState({ kind: 'error', message: reason instanceof Error ? reason.message : String(reason) }); });
    return () => { live = false; };
  }, [lei, raw]);

  const idle = state.kind === 'idle';
  return (
    <>
      {idle ? (
        <>
          <PageHeader title="Screen a company outside the UK">
            <p>Enter an LEI or a company name from any country. LinkMap walks the GLEIF parent chain to the ultimate parent and checks every entity in it against the OFAC, UK and EU lists.</p>
          </PageHeader>
          <div className={cn(CONTAINER, 'space-y-12 pt-10 pb-16 sm:pt-12 sm:pb-24')}>
            <Search initial={params.get('q') ?? ''} />
            <section aria-labelledby="global-examples-title">
              <h2 id="global-examples-title" className="text-xl font-semibold tracking-tight">Or start from an example</h2>
              <ul className="mt-5 grid gap-3 md:grid-cols-2 lg:grid-cols-3" data-testid="global-examples">
                {GLOBAL_EXAMPLES.map((example) => (
                  <li key={example.lei} className="min-w-0">
                    <Link to={`/entity/${example.lei}`} className="group flex h-full flex-col gap-1 rounded-xl border bg-card p-4 transition-colors hover:bg-muted/50">
                      <span className="num text-xs break-all text-muted-foreground">{example.lei}</span>
                      <span><span className="font-medium group-hover:underline group-hover:underline-offset-4">{example.name}</span> <span className="text-muted-foreground">({example.country})</span></span>
                      <span className="text-sm text-muted-foreground">{example.why}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </>
      ) : null}
      {state.kind === 'loading' ? (
        <>
          <PageHeader crumb={<Link to="/entity" className="link inline-flex min-h-11 items-center text-muted-foreground">Screen any LEI</Link>} title={lei ?? ''} />
          <p role="status" className={cn(CONTAINER, 'flex items-center gap-2 pt-10 pb-16 text-muted-foreground')}><LoaderCircleIcon className="size-4 animate-spin" />Loading the parent chain into Relate in this tab…</p>
        </>
      ) : null}
      {state.kind === 'error' ? (
        <>
          <PageHeader crumb={<Link to="/entity" className="link inline-flex min-h-11 items-center text-muted-foreground">Screen any LEI</Link>} title="Not an LEI" />
          <p role="alert" className={cn(CONTAINER, 'pt-10 pb-6 text-danger')}>{state.message}</p>
        </>
      ) : null}
      {state.kind === 'memo' ? <MemoView memo={state.memo} /> : null}
      {state.kind === 'outside' ? <Outside lei={state.lei} record={state.record} recordError={state.recordError} /> : null}
      {idle ? null : (
        <Section id="another" title="Screen another company" className="pb-6">
          <Search key={lei} initial="" />
        </Section>
      )}
    </>
  );
}
