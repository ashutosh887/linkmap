import { Seo } from '@/components/Seo';
import { ROUTES, companyMeta } from '@/lib/routes';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CircleAlertIcon, SearchXIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ensureEngine } from '@/engine/store';
import { MemoView } from '@/screen/MemoView';
import { SearchPanel } from '@/screen/SearchPanel';
import { TourLauncher } from '@/tour/TourLauncher';
import { NETWORK_FAILURE, useCompanyMemo, useSuggestions } from '@/screen/useScreening';
import { normaliseNumber, search } from '@/engine/memo';

function MemoSkeleton({ text }: { text: string }) {
  return (
    <div role="status" data-testid="pending" className="pending space-y-4">
      <div className="relative h-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <div className="absolute inset-y-0 left-0 w-1/3 bg-primary motion-safe:animate-[busy-slide_1.4s_linear_infinite]" />
      </div>
      <p className="text-sm text-muted-foreground">{text}</p>
      <div className="grid gap-8 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <Skeleton className="h-96 rounded-xl" />
        <div className="space-y-4">
          <Skeleton className="h-10 w-2/3 rounded-xl" />
          <div className="grid gap-4 md:grid-cols-2">
            <Skeleton className="h-56 rounded-xl" />
            <Skeleton className="h-56 rounded-xl" />
          </div>
          <Skeleton className="h-72 rounded-xl" />
        </div>
      </div>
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
      memoRegion.current?.focus({ preventScroll: true });
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      memoRegion.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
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
    <div className={`mx-auto max-w-6xl px-4 pb-4 sm:px-6 ${number ? 'pt-4' : 'pt-10'}`}>
      <Seo route={number ? companyMeta(number, state.kind === 'ready' ? state.memo.company?.name : undefined) : ROUTES.screen} />
      {number ? <a href="#memo" className="sr-only focus:not-sr-only focus:fixed focus:top-16 focus:left-2 focus:z-50 focus:rounded-md focus:bg-foreground focus:px-3 focus:py-2 focus:text-background">Skip to the memo</a> : null}
      <header className={number ? 'sr-only' : 'mb-6 max-w-3xl'}>
        <h1 className="font-heading text-4xl leading-[1.08] font-semibold tracking-tight sm:text-5xl">Screen a company</h1>
        <p className="mt-3 text-lg leading-relaxed text-muted-foreground">
          Enter a UK company number or the start of its name. LinkMap pulls its ownership chains into your browser and rules on the OFAC, UK and EU tests.
        </p>
      </header>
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
      <div id="memo" ref={memoRegion} tabIndex={-1} className={`scroll-mt-20 outline-none ${number ? 'mt-4 min-h-[150vh]' : 'mt-10'}`}>
        {failure ? null : <>
        {state.kind === 'queued' ? <MemoSkeleton text={`Queued: ${state.label} will open as soon as the engine has loaded.`} /> : null}
        {state.kind === 'loading' ? <MemoSkeleton text={`Loading the ownership chains for ${state.number} from the register shards, then running the memo.`} /> : null}
        {state.kind === 'ready' ? <MemoView key={state.memo.number} memo={state.memo} /> : null}
        {state.kind === 'notfound' ? (
          <Alert data-testid="notfound">
            <SearchXIcon />
            <AlertTitle>No company numbered {state.number}</AlertTitle>
            <AlertDescription>
              Company numbers have 8 characters, such as 01126618 or SC123456. Check the number, or search by the start of the company name.
              <Button type="button" variant="outline" size="sm" className="action mt-3" onClick={() => document.getElementById('query')?.focus()}>Edit the search</Button>
            </AlertDescription>
          </Alert>
        ) : null}
        </>}
        {shownError ? (
          <Alert variant="destructive" role="alert" data-testid="memo-error">
            <CircleAlertIcon />
            <AlertTitle>{shownError.network ? 'Could not reach the register data' : 'Could not build the memo'}</AlertTitle>
            <AlertDescription>
              <p>
                {shownError.network
                  ? 'The page could not download the file it needs. Check your connection, then try again. Nothing was sent anywhere, because every lookup reads static files.'
                  : 'The Relate engine in this tab returned an error. Try again, or reload the page.'}
              </p>
              <p className="detail-text mt-1 font-mono text-xs">{shownError.message}</p>
              <Button type="button" variant="outline" size="sm" className="action mt-3" onClick={shownError.retry}>Try again</Button>
            </AlertDescription>
          </Alert>
        ) : null}
      </div>
    </div>
  );
}

