import { useEffect, useRef, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { SearchIcon } from 'lucide-react';
import { Callout } from '@/components/Callout';
import { Button } from '@/components/ui/button';
import { Command, CommandItem, CommandList } from '@/components/ui/command';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import examples from '@/data/examples.json';
import { DEMO_COMPANY, DEMO_NAME } from '@/content/demo';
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

const duration = (ms: number) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);

function EngineStatus() {
  const engine = useEngine();
  if (engine.kind === 'error') {
    return (
      <Callout tone="danger" role="alert" title="Relate did not load in this tab">
        <span data-testid="load-text" id="load-text">{engine.message}</span>{' '}
        <span data-testid="subset-notice" id="subset-notice">Reload the page to try again.</span>
      </Callout>
    );
  }
  const ready = engine.kind === 'ready';
  return (
    <div className="space-y-2">
      {ready ? null : (
        <div id="load" data-testid="load" role="progressbar" aria-label="Loading Relate into this tab" className="relative h-0.5 max-w-md overflow-hidden bg-muted">
          <div className="absolute inset-y-0 left-0 w-1/3 bg-foreground motion-safe:animate-[busy-slide_1.4s_linear_infinite]" />
        </div>
      )}
      <p className="text-sm text-muted-foreground">
        <span data-testid="load-text" id="load-text" role="status">
          {ready ? `Relate is running in this tab, loaded in ${duration(engine.stats.totalMs)}.` : 'Loading Relate, the graph database, into this tab. You can search while it loads.'}
        </span>{' '}
        <span data-testid="subset-notice" id="subset-notice">
          {ready ? `Search any of the ${formatCount(engine.stats.companies)} UK companies in LinkMap by name or number.` : 'Search any UK company in LinkMap by name or number.'}
        </span>
      </p>
    </div>
  );
}

export function SearchPanel({ query, onQueryChange, onSubmit, onOpen, onEveryWord, suggestions, scan, scanError, activeNumber, compact, action }: Props) {
  const arrowed = useRef(false);

  useEffect(() => {
    arrowed.current = false;
  }, [query]);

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

  const everyWordButton = (className?: string) => (
    <Button type="button" variant="outline" data-testid="every-word-button" className={`action min-h-11 ${className ?? ''}`} onClick={onEveryWord} disabled={scan != null}>
      Search every word in the names
    </Button>
  );

  return (
    <section aria-label="Search" data-compact={compact}>
      <div className={action ? 'flex items-start gap-2' : undefined}>
        <form onSubmit={submit} role="search" autoComplete="off" className={action ? 'min-w-0 flex-1' : compact ? undefined : 'max-w-2xl'}>
          <label htmlFor="query" className={compact ? 'sr-only' : 'mb-2 block text-sm font-medium'}>Company number or name</label>
          <p id="query-hint" className="sr-only">A number such as 01965149 or SC123456, or the first words of the name.</p>
          <Command shouldFilter={false} className="overflow-visible rounded-none! bg-transparent p-0" loop>
            <InputGroup className={compact ? 'h-13 bg-background' : 'h-14 rounded-lg bg-background shadow-xs'}>
              <InputGroupAddon>
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                id="query"
                type="search"
                value={query}
                onChange={(event) => onQueryChange(event.target.value)}
                onKeyDown={keyDown}
                placeholder="01965149 or chelsea football"
                aria-describedby="query-hint"
                className="text-base md:text-base"
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton id="search-button" data-testid="search-button" type="submit" variant="default" size="sm" className={compact ? 'h-11 rounded-md px-4' : 'h-11 rounded-md px-5'}>
                  Screen
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
            {suggestions.kind === 'results' ? (
              <div data-testid="suggestions" id="suggestions" aria-live="polite" className="mt-3">
                <p data-testid="suggest-head" className="suggest-head mb-1 text-sm text-muted-foreground">
                  {suggestions.rows.length} match{suggestions.rows.length === 1 ? '' : 'es'} for &quot;{suggestions.query}&quot;{suggestions.everyWord ? ', any word in the name' : ''}. Pick one to screen.
                </p>
                <CommandList className="suggest max-h-72 rounded-lg border bg-popover shadow-md">
                  {suggestions.rows.map((row) => (
                    <CommandItem key={row.number} value={row.number} onSelect={() => onOpen(row.number)} data-testid="suggestion" className="min-h-11 gap-3 px-3">
                      <span className="suggest-name min-w-0 flex-1 truncate font-medium">{row.name ?? `Company ${row.number}`}</span>
                      {row.has_owners ? null : <span className="shrink-0 text-sm text-muted-foreground">no owners recorded</span>}
                      <span data-testid="suggestion-number" className="number num shrink-0 text-sm text-muted-foreground">{row.number}</span>
                    </CommandItem>
                  ))}
                </CommandList>
                {suggestions.everyWord ? null : (
                  <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
                    Not the one? {everyWordButton()} <span>(reads about 10 MB once)</span>
                  </p>
                )}
              </div>
            ) : null}
          </Command>
        </form>
        {action}
      </div>
      {compact ? null : <GlobalLookupHint query={query} />}
      {suggestions.kind === 'searching' ? <p role="status" className="mt-3 text-sm text-muted-foreground">Searching company names.</p> : null}
      {suggestions.kind === 'empty' ? (
        <div data-testid="suggestions" id="suggestions" aria-live="polite" className="mt-3 max-w-2xl">
          {suggestions.tooShort ? (
            <p className="text-sm text-muted-foreground">Type at least 3 letters of the company name, or the full company number.</p>
          ) : (
            <Callout title={`No match for "${suggestions.query}"`}>
              {suggestions.everyWord
                ? 'No company name has a word starting with every word you typed. Check the spelling, or try fewer words.'
                : 'Search matches the start of a company name or its number. Try "chelsea football" rather than "football", or search every word in the names.'}
              {suggestions.everyWord ? null : <div className="mt-3">{everyWordButton()}</div>}
            </Callout>
          )}
        </div>
      ) : null}
      {scan ? <p role="status" className="mt-2 text-sm text-muted-foreground">Reading company names, {Math.round(scan.fraction * 100)}%.</p> : null}
      {scanError ? <p role="status" className="mt-2 text-sm text-danger">Could not read the name files: {scanError}. Try again.</p> : null}
      {compact ? (
        <details className="mt-2 text-sm">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-muted-foreground underline-offset-4 hover:text-foreground hover:underline">Example companies and load status</summary>
          <div className="mt-2 space-y-4 pb-2">
            <GlobalLookupHint query={query} />
            <Examples activeNumber={activeNumber} onOpen={onOpen} />
            <EngineStatus />
          </div>
        </details>
      ) : (
        <div className="mt-4">
          <EngineStatus />
        </div>
      )}
    </section>
  );
}

export function Examples({ activeNumber, onOpen }: { activeNumber: string | undefined; onOpen: (number: string) => void }) {
  return (
    <ul aria-label="Example companies" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {examples.map((example) => (
        <li key={example.number} className="min-w-0">
          <button
            type="button"
            data-testid="example-chip"
            aria-current={activeNumber === example.number ? 'true' : undefined}
            onClick={() => onOpen(example.number)}
            className="chip group flex h-full min-h-14 w-full flex-col gap-1 rounded-xl border bg-card p-4 text-left transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-ring aria-[current=true]:border-foreground/30 aria-[current=true]:bg-muted/50"
          >
            <span className="flex w-full items-baseline justify-between gap-3">
              <span className="chip-name font-medium text-foreground group-hover:underline group-hover:underline-offset-4">{example.number === DEMO_COMPANY ? DEMO_NAME : example.name}</span>
              <span className="num shrink-0 text-xs text-muted-foreground">{example.number}</span>
            </span>
            <span className="chip-label text-sm text-muted-foreground">{example.label}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}
