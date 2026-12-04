import { Seo } from '@/components/Seo';
import { ROUTES, companyMeta } from '@/lib/routes';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Callout } from '@/components/Callout';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ensureEngine } from '@/engine/store';
import { MemoView } from '@/screen/MemoView';
import { Examples, SearchPanel } from '@/screen/SearchPanel';
import { PageHeader } from '@/components/PageHeader';
import { CONTAINER, Section } from '@/components/Section';
import { cn } from '@/lib/utils';
import { TourLauncher } from '@/tour/TourLauncher';
import { NETWORK_FAILURE, useCompanyMemo, useSuggestions } from '@/screen/useScreening';
import { normaliseNumber, search } from '@/engine/memo';

function MemoSkeleton({ text }: { text: string }) {
  return (
    <div role="status" data-testid="pending" className={cn(CONTAINER, 'pending min-h-[60vh] space-y-4 pt-6')}>
      <div className="relative h-0.5 max-w-md overflow-hidden bg-muted" aria-hidden="true">
        <div className="absolute inset-y-0 left-0 w-1/3 bg-foreground motion-safe:animate-[busy-slide_1.4s_linear_infinite]" />
      </div>
      <p className="text-sm text-muted-foreground">{text}</p>
      <Skeleton className="h-8 w-2/3 max-w-md rounded-sm" />
      <Skeleton className="h-40 w-full rounded-sm" />
    </div>
  );
}

export default function Screen() {
  const { number } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [query, setQuery] = useState(number ?? '');
  const [scanError, setScanError] = useState<string | null>(null);
  const [failure, setFailure] = useState<{ message: string; retry: () => void } | null>(null);
  const memoRegion = useRef<HTMLDivElement>(null);

  const open = useCallback((next: string) => {
    setQuery(next);
    navigate(`/screen/${encodeURIComponent(next)}`);
  }, [navigate]);

  const { suggestions, scan, lookup, preview, everyWord, clear } = useSuggestions(open);
  const { state, retry: retryMemo } = useCompanyMemo(number);
  const fail = useCallback((error: unknown, again: () => void) => {
    const message = error instanceof Error ? error.message : String(error);
    window.__linkmap.lastError = message;
    setFailure({ message, retry: again });
  }, []);

  useEffect(() => {
    ensureEngine().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (number) return;
    const company = params.get('company');
    const typed = params.get('q');
    if (company) {
      setQuery(company);
      search(company)
        .then((found) => navigate(`/screen/${encodeURIComponent(found.rows[0]?.number ?? normaliseNumber(company))}`, { replace: true }))
        .catch((error: unknown) => fail(error, () => window.location.reload()));
    } else if (typed) {
      setQuery(typed);
      const run = () => {
        setFailure(null);
        lookup(typed).catch((error: unknown) => fail(error, run));
      };
      run();
    }
  }, [params, number, lookup, navigate, fail]);

  useEffect(() => {
    if (number) clear();
    setFailure(null);
  }, [number, clear]);

  useEffect(() => {
    if (state.kind === 'ready' || state.kind === 'notfound' || state.kind === 'error' || failure) {
      const region = memoRegion.current;
      region?.focus({ preventScroll: true });
      const top = region?.getBoundingClientRect().top ?? 0;
      if (top < 0 || top > window.innerHeight * 0.6) {
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        region?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      }
    }
  }, [state.kind, failure]);

  const changeQuery = (value: string) => {
    setQuery(value);
    setScanError(null);
    preview(value).catch(() => undefined);
  };

  const submit = () => {
    const text = query;
    const run = () => {
      setFailure(null);
      lookup(text).catch((error: unknown) => fail(error, run));
    };
    run();
  };
  const shownError = failure
    ? { message: failure.message, network: NETWORK_FAILURE.test(failure.message), retry: failure.retry }
    : state.kind === 'error' ? { message: state.message, network: state.network, retry: retryMemo } : null;

  return (
    <div className="pb-16">
      <Seo route={number ? companyMeta(number, state.kind === 'ready' ? state.memo.company?.name : undefined) : ROUTES.screen} />
      {number ? <a href="#memo" className="sr-only focus:not-sr-only focus:fixed focus:top-16 focus:left-2 focus:z-50 focus:rounded-md focus:bg-foreground focus:px-3 focus:py-2 focus:text-background">Skip to the memo</a> : null}
      {number ? <h1 className="sr-only">Screen a company</h1> : (
        <PageHeader title="Screen a company">
          Type a UK company number or name to see who owns it and whether the US, UK or EU sanctions rules block it.
        </PageHeader>
      )}
      <div className={cn(CONTAINER, number ? 'pt-4' : 'pt-10 pb-4')}>
        <SearchPanel
          query={query}
          onQueryChange={changeQuery}
          onSubmit={submit}
          onOpen={open}
          onEveryWord={() => {
            setScanError(null);
            everyWord(query).catch((error: unknown) => setScanError(error instanceof Error ? error.message : String(error)));
          }}
          suggestions={suggestions}
          scan={scan}
          scanError={scanError}
          activeNumber={number}
          compact={Boolean(number)}
          action={state.kind === 'ready' ? <TourLauncher ready inline /> : null}
        />
      </div>
      {number ? null : (
        <Section id="examples" title="Or open an example" lede="Real UK companies, each showing a different kind of finding.">
          <Examples activeNumber={number} onOpen={open} />
        </Section>
      )}
      <div id="memo" ref={memoRegion} tabIndex={-1} className="scroll-mt-20 outline-none">
        {failure ? null : <>
        {state.kind === 'queued' ? <MemoSkeleton text={`Queued: ${state.label} will open as soon as the engine has loaded.`} /> : null}
        {state.kind === 'loading' ? <MemoSkeleton text={`Loading the ownership chains for ${state.number} from the register shards, then running the memo.`} /> : null}
        {state.kind === 'ready' ? <MemoView key={state.memo.number} memo={state.memo} /> : null}
        {state.kind === 'notfound' ? (
          <div className={cn(CONTAINER, 'pt-6')}>
            <Callout data-testid="notfound" title={`No company numbered ${state.number}`}>
              Company numbers have 8 characters, such as 01126618 or SC123456. Check the number, or search by the start of the company name.
              <div><Button type="button" variant="outline" className="action mt-3 min-h-11" onClick={() => document.getElementById('query')?.focus()}>Edit the search</Button></div>
            </Callout>
          </div>
        ) : null}
        </>}
        {shownError ? (
          <div className={cn(CONTAINER, 'pt-6')}>
            <Callout tone="danger" role="alert" data-testid="memo-error" title={shownError.network ? 'Could not reach the register data' : 'Could not build the memo'}>
              <p>
                {shownError.network
                  ? 'The page could not download the file it needs. Check your connection, then try again. Nothing was sent anywhere, because every lookup reads static files.'
                  : 'The Relate engine in this tab returned an error. Try again, or reload the page.'}
              </p>
              <p className="detail-text mt-1 font-mono text-sm">{shownError.message}</p>
              <Button type="button" variant="outline" className="action mt-3 min-h-11" onClick={shownError.retry}>Try again</Button>
            </Callout>
          </div>
        ) : null}
      </div>
    </div>
  );
}
