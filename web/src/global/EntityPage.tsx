import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { LoaderCircleIcon, SearchIcon } from 'lucide-react';
import { CONTAINER, Eyebrow } from '@/components/Section';
import { Button } from '@/components/ui/button';
import { CodeBlock } from '@/components/CodeBlock';
import { applyHead } from '@/lib/head';
import { cn } from '@/lib/utils';
import { GLOBAL_EXAMPLES } from './examples';
import { LEI_SHAPE, gleifRecord, globalMemo, searchGleif, type GleifRecord, type GlobalMemo, type ListingRow, type ScreenRow } from './client';

const CONSOLIDATION_NOTE = 'GLEIF records accounting consolidation: who consolidates whom in its financial statements. It never records a shareholding percentage. '
  + 'A listed consolidating parent indicates control. The OFAC 50 Percent Rule needs aggregate ownership of 50% or more, which GLEIF does not record, '
  + 'so the OFAC reading is: control indicated, percentage unknown. The UK and EU owned-or-controlled tests also count control, so the same parent is evidence for them, still to be confirmed against ownership records.';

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

const VERDICT_TONE: Record<ScreenRow['verdict'], string> = {
  LISTED: 'bg-danger-soft text-danger border-danger/30',
  'CONTROL INDICATED, PERCENTAGE UNKNOWN': 'bg-danger-soft text-danger border-danger/30',
  'LEAD ONLY': 'bg-caution-soft text-caution border-caution/30',
  'NO LISTING FOUND': 'bg-success-soft text-success border-success/30',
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
      <label htmlFor="global-search" className="text-sm font-medium">LEI or company name, any country</label>
      <div className="mt-2 flex gap-2">
        <input
          id="global-search"
          data-testid="global-search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="e.g. 5299007PQV6X4DPL9Y20 or Nayara Energy"
          autoComplete="off"
          className="h-11 w-full rounded-md border border-input bg-card px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <Button type="submit" size="lg" className="h-11 px-5"><SearchIcon className="size-4" />Screen</Button>
      </div>
      {busy ? <p className="mt-2 text-sm text-muted-foreground">Searching GLEIF names…</p> : null}
      {error ? <p className="mt-2 text-sm text-danger">Name search failed: {error}. An LEI still works.</p> : null}
      {hits.length ? (
        <ul className="mt-2 divide-y divide-border rounded-md border border-border bg-card" data-testid="global-hits">
          {hits.slice(0, 8).map((hit) => (
            <li key={hit.lei}>
              <Link to={`/entity/${hit.lei}`} className="flex justify-between gap-4 px-3 py-2 text-sm hover:bg-muted">
                <span>{hit.name}</span><span className="num font-mono text-muted-foreground">{hit.lei}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-2 text-xs text-muted-foreground">Names come from the GLEIF search API. The screening itself runs in your browser on the LinkMap global store.</p>
    </form>
  );
}

function Ruling({ screen }: { screen: ScreenRow[] }) {
  const byRegime = new Map(screen.map((row) => [row.regime, row]));
  return (
    <section aria-labelledby="ruling" className="mt-10">
      <h2 id="ruling" className="text-heading font-semibold">Ruling</h2>
      <p className="mt-1 text-sm text-muted-foreground">A screening lead, not legal advice.</p>
      <dl className="mt-4 divide-y divide-border rounded-md border border-border bg-card" data-testid="global-ruling">
        {REGIME_ORDER.map((regime) => {
          const row = byRegime.get(regime);
          if (!row) return null;
          return (
            <div key={regime} className="grid gap-2 px-4 py-3 sm:grid-cols-[14rem_1fr] sm:items-center" data-regime={regime} data-verdict={row.verdict}>
              <dt className="text-sm font-medium">{REGIME_NAMES[regime]}</dt>
              <dd className="flex flex-wrap items-center gap-3">
                <span className={cn('rounded border px-2 py-0.5 text-xs font-semibold tracking-wide', VERDICT_TONE[row.verdict])}>{row.verdict}</span>
                <span className="text-sm text-muted-foreground">
                  {row.self_listed ? 'Listed itself. ' : ''}{row.listed_parents} listed parent{row.listed_parents === 1 ? '' : 's'}, {row.lead_entities} with leads only
                </span>
              </dd>
            </div>
          );
        })}
        <div className="grid gap-2 px-4 py-3 sm:grid-cols-[14rem_1fr] sm:items-center" data-regime="UN" data-verdict="NOT LOADED">
          <dt className="text-sm font-medium">UN Security Council list</dt>
          <dd className="flex flex-wrap items-center gap-3">
            <span className="rounded border border-border bg-muted px-2 py-0.5 text-xs font-semibold tracking-wide text-muted-foreground">NOT LOADED</span>
            <span className="text-sm text-muted-foreground">The UN terms of use do not allow redistribution.</span>
          </dd>
        </div>
      </dl>
    </section>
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
      <Eyebrow>Global screening memo</Eyebrow>
      <h1 className="mt-2 text-3xl font-semibold tracking-[-0.02em] sm:text-4xl">{entity.name}</h1>
      <p className="mt-3 text-sm text-muted-foreground">
        <span className="num font-mono">{entity.lei}</span> · {entity.city ? `${entity.city}, ` : ''}{entity.country ?? '?'} · jurisdiction {entity.jurisdiction ?? '?'} · entity {entity.entity_status?.toLowerCase()} · LEI {entity.registration_status?.toLowerCase()}
        {' · '}<a className="underline" href={`https://search.gleif.org/#/record/${entity.lei}`} target="_blank" rel="noreferrer">GLEIF record</a>
      </p>
      <Ruling screen={memo.screen} />
      <section aria-labelledby="chain" className="mt-10">
        <h2 id="chain" className="text-heading font-semibold">Parent chain</h2>
        <p className="mt-1 text-sm text-muted-foreground">GLEIF accounting consolidation, child to ultimate parent.</p>
        <ol className="mt-4 space-y-2" data-testid="global-chain">
          <li className="rounded-md border border-border bg-card px-4 py-2 text-sm"><span className="font-medium">{entity.name}</span> <span className="text-muted-foreground">({entity.country}) this entity</span></li>
          {direct.map((row) => (
            <li key={row.lei} className="rounded-md border border-border bg-card px-4 py-2 text-sm" style={{ marginLeft: `${Math.min(row.direct_hops ?? 0, 6) * 1}rem` }}>
              <Link to={`/entity/${row.lei}`} className="font-medium underline-offset-2 hover:underline">{row.name}</Link>{' '}
              <span className="text-muted-foreground">({row.country}) {[row.direct_parent ? 'direct parent' : null, row.ultimate_parent ? 'declared ultimate parent' : null].filter(Boolean).join(', ') || `${row.direct_hops} hops up`}</span>
            </li>
          ))}
          {ultimateOnly.map((row) => (
            <li key={row.lei} className="rounded-md border border-dashed border-border bg-card px-4 py-2 text-sm">
              <Link to={`/entity/${row.lei}`} className="font-medium hover:underline">{row.name}</Link> <span className="text-muted-foreground">({row.country}) declared ultimate parent, not reached through direct parents</span>
            </li>
          ))}
          {others.map((row) => (
            <li key={row.lei} className="rounded-md border border-dashed border-border bg-card px-4 py-2 text-sm">
              <Link to={`/entity/${row.lei}`} className="font-medium hover:underline">{row.name}</Link> <span className="text-muted-foreground">({row.country}) above it through a declared ultimate parent, {row.hops} hops</span>
            </li>
          ))}
        </ol>
        {!direct.length ? <p className="mt-2 text-sm text-muted-foreground">{exceptionLine('direct', entity.direct_parent_exception)}</p> : null}
        {!hasUltimate ? <p className="mt-1 text-sm text-muted-foreground">{exceptionLine('ultimate', entity.ultimate_parent_exception)}</p> : null}
      </section>
      <section aria-labelledby="listings" className="mt-10">
        <h2 id="listings" className="text-heading font-semibold">Listings anywhere in the chain</h2>
        {listings.length ? (
          <div className="mt-4 overflow-x-auto rounded-md border border-border bg-card" tabIndex={0}>
            <table className="w-full text-sm" data-testid="global-listings">
              <thead className="bg-muted text-left text-xs uppercase tracking-wide text-muted-foreground">
                <tr><th className="px-3 py-2">List</th><th className="px-3 py-2">Strength</th><th className="px-3 py-2">Entity in chain</th><th className="px-3 py-2">List entry</th><th className="px-3 py-2">Basis</th></tr>
              </thead>
              <tbody className="divide-y divide-border">
                {listings.map((row) => (
                  <tr key={`${row.regime}-${row.lei}-${row.list_id}-${row.normalised_name}`}>
                    <td className="px-3 py-2 font-medium">{row.regime}</td>
                    <td className="px-3 py-2"><span className={cn('rounded px-1.5 py-0.5 text-xs font-semibold', row.strong ? 'bg-danger-soft text-danger' : 'bg-caution-soft text-caution')}>{row.strong ? 'MATCH' : 'LEAD'}</span></td>
                    <td className="px-3 py-2">{row.hops === 0 ? 'this entity' : <>{row.name} <span className="text-muted-foreground">({row.country}), {row.hops} up</span></>}</td>
                    <td className="px-3 py-2">{row.list_name} <span className="num font-mono text-muted-foreground">{row.list_id}</span><div className="text-xs text-muted-foreground">{row.programme}</div></td>
                    <td className="px-3 py-2 text-muted-foreground">{basisLine(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <p className="mt-2 text-sm text-muted-foreground">None on OFAC SDN, the UK Sanctions List or the EU financial sanctions list.</p>}
      </section>
      <section aria-labelledby="limits" className="mt-10 max-w-prose">
        <h2 id="limits" className="text-heading font-semibold">What this cannot tell you</h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{CONSOLIDATION_NOTE}</p>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Name matches use exact normalised names. MATCH needs one list entry, a primary name, two or more words, no country conflict and only one LEI with that name, or an LEI quoted in the list entry. Anything weaker is a LEAD.</p>
      </section>
      <section aria-labelledby="rerun" className="mt-10">
        <h2 id="rerun" className="text-heading font-semibold">Re-run it</h2>
        <div className="mt-2"><CodeBlock code={rerun} label="the re-run command" /></div>
        <p className="mt-2 text-xs text-muted-foreground">
          {memo.closure.entities} entities and {memo.closure.listings} list edges loaded from {memo.closure.shards.length} shard{memo.closure.shards.length === 1 ? '' : 's'}; queries {memo.queryMs.toFixed(0)} ms, total {memo.totalMs.toFixed(0)} ms. GLEIF Golden Copy 2026-12-02, CC0.
        </p>
      </section>
    </article>
  );
}

function Outside({ lei, record, recordError }: { lei: string; record: GleifRecord | null; recordError?: string }) {
  return (
    <article data-testid="global-outside" data-lei={lei}>
      <Eyebrow>Global screening memo</Eyebrow>
      <h1 className="mt-2 text-3xl font-semibold tracking-[-0.02em]">{record?.name ?? lei}</h1>
      {record ? (
        <p className="mt-3 text-sm text-muted-foreground"><span className="num font-mono">{lei}</span> · {record.city ? `${record.city}, ` : ''}{record.country} · entity {record.entityStatus?.toLowerCase()} · LEI {record.registrationStatus?.toLowerCase()} (live GLEIF API record)</p>
      ) : <p className="mt-3 text-sm text-muted-foreground">{recordError ? `The GLEIF API did not answer (${recordError}).` : 'GLEIF has no record for this LEI.'}</p>}
      <dl className="mt-8 divide-y divide-border rounded-md border border-border bg-card" data-testid="global-ruling">
        {REGIME_ORDER.map((regime) => (
          <div key={regime} className="grid gap-2 px-4 py-3 sm:grid-cols-[14rem_1fr]" data-regime={regime} data-verdict="NO LISTING FOUND">
            <dt className="text-sm font-medium">{REGIME_NAMES[regime]}</dt>
            <dd><span className={cn('rounded border px-2 py-0.5 text-xs font-semibold', VERDICT_TONE['NO LISTING FOUND'])}>NO LISTING FOUND</span></dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 max-w-prose text-sm leading-relaxed text-muted-foreground">
        This LEI is outside the LinkMap screening graph. In the GLEIF Golden Copy of 2026-12-02 it has no consolidating parent, no consolidated child and no OFAC, UK or EU list edge, so there is no chain to screen. GLEIF does not record shareholders, so an owner outside GLEIF stays unseen.
      </p>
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
      title: lei ? `LEI ${lei}: global sanctions screening memo | LinkMap` : 'Screen any company worldwide by LEI | LinkMap',
      description: 'For compliance analysts: any of 3.5 million LEI entities, its GLEIF parent chain to the ultimate parent, and OFAC, UK and EU listings anywhere in that chain.',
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

  return (
    <div className={cn(CONTAINER, 'py-10 sm:py-14')}>
      <Search initial={params.get('q') ?? ''} />
      <div className="mt-10">
        {state.kind === 'idle' ? (
          <section aria-labelledby="global-intro">
            <h1 id="global-intro" className="max-w-[24ch] text-3xl font-semibold tracking-[-0.02em] sm:text-4xl">Screen a company outside the UK</h1>
            <p className="mt-3 max-w-prose text-muted-foreground">Enter an LEI or a name. LinkMap walks the GLEIF parent chain to the ultimate parent and checks every entity in it against OFAC, the UK and the EU.</p>
            <ul className="mt-6 divide-y divide-border rounded-md border border-border bg-card" data-testid="global-examples">
              {GLOBAL_EXAMPLES.map((example) => (
                <li key={example.lei}>
                  <Link to={`/entity/${example.lei}`} className="grid gap-1 px-4 py-3 text-sm hover:bg-muted sm:grid-cols-[1fr_auto]">
                    <span><span className="font-medium">{example.name}</span> <span className="text-muted-foreground">({example.country})</span><br /><span className="text-muted-foreground">{example.why}</span></span>
                    <span className="num font-mono text-xs text-muted-foreground">{example.lei}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {state.kind === 'loading' ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><LoaderCircleIcon className="size-4 animate-spin" />Loading the parent chain into the in-browser Relate engine…</p> : null}
        {state.kind === 'error' ? <p role="alert" className="text-sm text-danger">{state.message}</p> : null}
        {state.kind === 'memo' ? <MemoView memo={state.memo} /> : null}
        {state.kind === 'outside' ? <Outside lei={state.lei} record={state.record} recordError={state.recordError} /> : null}
      </div>
    </div>
  );
}
