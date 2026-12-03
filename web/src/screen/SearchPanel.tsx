import { Pill } from '@/components/Pill';
import { useEffect, useRef, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { CheckCircle2Icon, LoaderCircleIcon, SearchIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Command, CommandItem, CommandList } from '@/components/ui/command';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import examples from '@/data/examples.json';
import { useEngine } from '@/engine/store';
import { formatCount } from '@/lib/format';
import type { Suggestions } from './useScreening';
import { GlobalLookupHint } from '@/global/GlobalLookupHint';

interface Props {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmit: () => void;
  onOpen: (number: string) => void;
  onEveryWord: () => void;
  suggestions: Suggestions;
  scan: { fraction: number } | null;
  scanError: string | null;
  activeNumber: string | undefined;
  compact: boolean;
  action?: ReactNode;
}

function EngineStatus() {
  const engine = useEngine();
  if (engine.kind === 'ready') {
    return (
      <p data-testid="load-text" id="load-text" role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <CheckCircle2Icon className="size-4 text-success" />
        Ready. The engine loaded in {(engine.stats.totalMs / 1000).toFixed(1)} s. Opening a company pulls only its own ownership closure.
      </p>
    );
  }
  if (engine.kind === 'error') {
    return (
      <Alert variant="destructive" data-testid="load-text">
        <AlertTitle>The engine did not load</AlertTitle>
        <AlertDescription>{engine.message}</AlertDescription>
      </Alert>
    );
  }
  return (
    <div id="load" data-testid="load" className="space-y-2">
      <div role="progressbar" aria-label="Loading the engine" className="relative h-1 overflow-hidden rounded-full bg-muted">
        <div className="absolute inset-y-0 left-0 w-1/3 bg-primary motion-safe:animate-[busy-slide_1.4s_linear_infinite]" />
      </div>
      <p data-testid="load-text" id="load-text" role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <LoaderCircleIcon className="size-4 animate-spin" />
        Loading the Relate engine (WebAssembly) into your browser. You can search while it loads.
      </p>
    </div>
  );
}

export function SearchPanel({ query, onQueryChange, onSubmit, onOpen, onEveryWord, suggestions, scan, scanError, activeNumber, compact, action }: Props) {
  const engine = useEngine();
  const arrowed = useRef(false);
  
  useEffect(() => {
    arrowed.current = false;
  }, [query]);
  const companies = engine.kind === 'ready' ? formatCount(engine.stats.companies) : null;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    onSubmit();
  };
  const keyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') arrowed.current = true;
    if (event.key === 'Enter' && !arrowed.current) {
      event.preventDefault();
      event.stopPropagation();
      onSubmit();
    }
  };

  return (
    <section aria-label="Search" data-compact={compact} className={compact ? 'rounded-xl bg-card p-3 ring-1 ring-foreground/10' : 'rounded-xl bg-card p-4 ring-1 ring-foreground/10 sm:p-6'}>
      <div className={action ? 'flex items-start gap-2' : undefined}>
      <form onSubmit={submit} role="search" autoComplete="off" className={action ? 'min-w-0 flex-1' : undefined}>
        <label htmlFor="query" className={compact ? 'sr-only' : 'mb-1 block font-heading text-lg font-semibold'}>Company number or name</label>
        <p id="query-hint" className={compact ? 'sr-only' : 'mb-3 text-sm text-muted-foreground'}>A number such as 01544410 or SC123456, or the first words of the name.</p>
        <Command shouldFilter={false} className="overflow-visible rounded-none! bg-transparent p-0" loop>
          <InputGroup className="h-11 bg-background">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              id="query"
              type="search"
              value={query}
              onChange={(event) => onQueryChange(event.target.value)}
              onKeyDown={keyDown}
              placeholder="01544410, or the start of a name such as bank sad"
              aria-describedby="query-hint"
              className="h-11 text-base md:text-base"
            />
            <InputGroupAddon align="inline-end">
              <InputGroupButton id="search-button" data-testid="search-button" type="submit" variant="default" size="sm" className="h-8 px-4">
                Screen
              </InputGroupButton>
            </InputGroupAddon>
          </InputGroup>
          {suggestions.kind === 'results' ? (
            <div data-testid="suggestions" id="suggestions" aria-live="polite" className="mt-3">
              <p data-testid="suggest-head" className="suggest-head mb-1 text-sm text-muted-foreground">
                {suggestions.rows.length} match{suggestions.rows.length === 1 ? '' : 'es'} for &quot;{suggestions.query}&quot;{suggestions.everyWord ? ', any word in the name' : ''}. Pick one to screen.
              </p>
              <CommandList className="suggest max-h-72 rounded-lg bg-background ring-1 ring-foreground/10">
                {suggestions.rows.map((row) => (
                  <CommandItem key={row.number} value={row.number} onSelect={() => onOpen(row.number)} data-testid="suggestion" className="min-h-11 gap-3 px-3">
                    <span className="suggest-name min-w-0 flex-1 truncate font-medium">{row.name ?? `Company ${row.number}`}</span>
                    {row.has_owners ? null : <Pill size="sm" className="shrink-0 text-muted-foreground">no owners recorded</Pill>}
                    <span data-testid="suggestion-number" className="number num shrink-0 text-sm text-muted-foreground">{row.number}</span>
                  </CommandItem>
                ))}
              </CommandList>
              {suggestions.everyWord ? null : (
                <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
                  <span className="text-muted-foreground">Not the one?</span>
                  <Button type="button" variant="outline" size="sm" data-testid="every-word-button" className="action" onClick={onEveryWord} disabled={scan != null}>
                    Search every word in the names (about 10 MB, once)
                  </Button>
                </div>
              )}
            </div>
          ) : null}
        </Command>
      </form>
      {action}
      </div>
      <GlobalLookupHint query={query} />
      {suggestions.kind === 'searching' ? <p role="status" className="mt-3 text-sm text-muted-foreground">Searching company names.</p> : null}
      {suggestions.kind === 'empty' ? (
        <div data-testid="suggestions" id="suggestions" aria-live="polite" className="mt-3">
          {suggestions.tooShort ? (
            <p className="text-sm text-muted-foreground">Type at least 3 letters of the company name, or the full company number.</p>
          ) : (
            <Alert>
              <AlertTitle>No match for &quot;{suggestions.query}&quot;</AlertTitle>
              <AlertDescription>
                {suggestions.everyWord
                  ? 'No company name has a word starting with every word you typed. Check the spelling, or try fewer words.'
                  : 'Search matches the start of a company name or its number. Try "bank saderat" rather than "saderat", or search every word in the names.'}
                {suggestions.everyWord ? null : (
                  <Button type="button" variant="outline" size="sm" data-testid="every-word-button" className="action mt-3" onClick={onEveryWord} disabled={scan != null}>
                    Search every word in the names (about 10 MB, once)
                  </Button>
                )}
              </AlertDescription>
            </Alert>
          )}
        </div>
      ) : null}
      {scan ? <p role="status" className="mt-2 text-sm text-muted-foreground">Reading company names, {Math.round(scan.fraction * 100)}%.</p> : null}
      {scanError ? <p role="status" className="mt-2 text-sm text-danger">Could not read the name files: {scanError}. Try again.</p> : null}
      {compact ? (
        <details className="mt-2 text-sm">
          <summary className="flex min-h-11 cursor-pointer items-center text-primary underline-offset-4 hover:underline">Examples and engine status</summary>
          <Examples activeNumber={activeNumber} onOpen={onOpen} />
          <div className="mt-3"><EngineStatus /><Notice companies={companies} /></div>
        </details>
      ) : (
        <>
          <Examples activeNumber={activeNumber} onOpen={onOpen} />
          <div className="mt-5 border-t border-border pt-4">
            <EngineStatus />
            <Notice companies={companies} />
          </div>
        </>
      )}
    </section>
  );
}

function Examples({ activeNumber, onOpen }: { activeNumber: string | undefined; onOpen: (number: string) => void }) {
  return (
      <div className="mt-5">
        <p id="examples-lead" className="mb-2 text-sm font-medium">Or start from an example</p>
        <div role="group" aria-labelledby="examples-lead" className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:overflow-visible sm:px-0 sm:pb-0 lg:grid-cols-3">
          {examples.map((example) => (
            <button
              key={example.number}
              type="button"
              data-testid="example-chip"
              aria-current={activeNumber === example.number ? 'true' : undefined}
              onClick={() => onOpen(example.number)}
              className="chip group flex w-52 shrink-0 snap-start flex-col sm:w-auto items-start gap-0.5 rounded-lg border border-border bg-background px-3 py-2 text-left transition-colors hover:border-primary hover:bg-accent aria-[current=true]:border-primary aria-[current=true]:bg-accent"
            >
              <span className="chip-label text-sm font-semibold text-primary">{example.label}</span>
              <span className="chip-name text-sm text-muted-foreground">{example.name}</span>
            </button>
          ))}
        </div>
      </div>
  );
}

function Notice({ companies }: { companies: string | null }) {
  return (
    <p data-testid="subset-notice" id="subset-notice" className="mt-2 text-sm text-muted-foreground">
      {companies
        ? `Any of the ${companies} companies in the register opens here. Search by company number, or by the start of a company name.`
        : 'Any company in the register opens here. Search by company number, or by the start of a company name.'}
    </p>
  );
}
