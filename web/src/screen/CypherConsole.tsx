import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CheckIcon, CircleAlertIcon, CopyIcon, LinkIcon, PlayIcon, RotateCcwIcon, TerminalIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CONSOLE_TIMEOUT_MS, runConsole, type ConsoleResult } from '@/engine/client';
import { DEFAULT_QUERY_ID, LIBRARY, libraryQuery, matchingQuery, referencedParams, type LibraryQuery, type ParamValue } from './consoleLibrary';
import { permalinkUrl, readPermalink, writePermalink } from './consolePermalink';
import { relateCommand } from './relateCli';

const CUSTOM_ID = 'custom';

type Copied = 'query' | 'link' | 'cli' | null;

const cellText = (value: unknown): string => {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
};

const defaultQuery = (): LibraryQuery => {
  const query = libraryQuery(DEFAULT_QUERY_ID);
  if (!query) throw new Error(`Missing library query ${DEFAULT_QUERY_ID}`);
  return query;
};

const startingState = () => {
  const permalink = readPermalink();
  if (permalink.kind === 'query') {
    return { text: permalink.statement, id: matchingQuery(permalink.statement)?.id ?? CUSTOM_ID, unreadable: false };
  }
  return { text: defaultQuery().statement, id: DEFAULT_QUERY_ID, unreadable: permalink.kind === 'unreadable' };
};

export default function CypherConsole({ number }: { number: string }) {
  const selectId = useId();
  const editorId = useId();
  const hintId = useId();
  const [start] = useState(startingState);
  const [selected, setSelected] = useState(start.id);
  const [text, setText] = useState(start.text);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ConsoleResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<Copied>(null);
  const touched = useRef(start.id !== DEFAULT_QUERY_ID || start.text !== defaultQuery().statement);

  const params = useMemo(() => {
    const known: Record<string, ParamValue> = {
      number,
      total: window.__linkmap?.witnessTotalEdges ?? 0,
      ...Object.assign({}, ...LIBRARY.map((query) => query.defaults)),
      ...(libraryQuery(selected)?.defaults ?? {}),
    };
    const supplied: Record<string, ParamValue> = {};
    for (const name of referencedParams(text)) {
      const value = known[name];
      if (value !== undefined) supplied[name] = value;
    }
    return supplied;
  }, [number, selected, text]);

  const missing = referencedParams(text).filter((name) => !(name in params));
  const current = libraryQuery(selected);

  useEffect(() => {
    if (touched.current) writePermalink(text);
  }, [text]);

  const edit = (next: string) => {
    touched.current = true;
    setText(next);
    setSelected(matchingQuery(next)?.id ?? CUSTOM_ID);
  };

  const pick = (id: string) => {
    const query = libraryQuery(id);
    if (!query) return;
    touched.current = true;
    setSelected(id);
    setText(query.statement);
    setResult(null);
    setError(null);
  };

  const execute = async () => {
    if (missing.length) {
      setResult(null);
      setError(`No value for ${missing.map((name) => `$${name}`).join(', ')}. The console supplies ${Object.keys(params).length ? Object.keys(params).map((name) => `$${name}`).join(', ') : 'no parameters'} for this query.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setResult(await runConsole(text, params, number));
    } catch (failure) {
      setResult(null);
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  };

  const copy = async (kind: Exclude<Copied, null>, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopied(kind);
    setTimeout(() => setCopied((now) => (now === kind ? null : now)), 1500);
  };

  const columns = result?.rows[0] ? Object.keys(result.rows[0]) : [];
  const paramList = Object.entries(params).map(([name, value]) => `$${name} = ${String(value)}`).join(', ');

  return (
    <div data-testid="console" className="space-y-3">
      {start.unreadable ? (
        <p data-testid="console-link-unreadable" className="text-sm text-muted-foreground">The query in this link could not be read, so the console opened on {DEFAULT_QUERY_ID}.</p>
      ) : null}
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <label htmlFor={selectId} className="mb-1 block text-sm font-medium">Query library</label>
          <select
            id={selectId}
            data-testid="console-select"
            value={selected}
            onChange={(event) => pick(event.target.value)}
            className="h-11 w-full rounded-md border border-input bg-card px-2 font-mono text-sm"
          >
            {selected === CUSTOM_ID ? <option value={CUSTOM_ID}>Edited query</option> : null}
            <optgroup label="Statements the memo ran">
              {LIBRARY.filter((query) => query.group === 'memo').map((query) => <option key={query.id} value={query.id} data-checked-on={query.checkedOn} data-scope={query.scope}>{query.id} ({query.source})</option>)}
            </optgroup>
            <optgroup label="More queries from the repo">
              {LIBRARY.filter((query) => !(query.group === 'memo')).map((query) => <option key={query.id} value={query.id} data-checked-on={query.checkedOn} data-scope={query.scope}>{query.id} ({query.source})</option>)}
            </optgroup>
          </select>
        </div>
        <Button type="button" variant="outline" size="sm" className="h-11 gap-1.5" disabled={!current && selected !== CUSTOM_ID} onClick={() => pick(current?.id ?? DEFAULT_QUERY_ID)}>
          <RotateCcwIcon />
          Reset
        </Button>
      </div>
      {current?.scope === 'loaded graph' ? (
        <p data-testid="console-scope" className="text-sm text-muted-foreground">This query scans the whole store on the CLI. Here it scans only the graph loaded for {number}: its owners, their owners and the listings they match.</p>
      ) : null}
      <label htmlFor={editorId} className="sr-only">Cypher statement</label>
      <textarea
        id={editorId}
        data-testid="console-editor"
        value={text}
        spellCheck={false}
        aria-describedby={hintId}
        onChange={(event) => edit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            if (!busy && text.trim()) void execute();
          }
        }}
        rows={12}
        className="block max-h-[28rem] min-h-48 w-full resize-y rounded-md border border-border bg-card p-3 font-mono text-[0.8125rem] leading-relaxed text-foreground outline-none focus-visible:ring-3 focus-visible:ring-primary"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" data-testid="console-run" className="h-11 gap-1.5 px-4" disabled={busy || !text.trim()} onClick={() => void execute()}>
          <PlayIcon />
          {busy ? 'Running' : 'Run'}
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-11 gap-1.5" onClick={() => void copy('query', text)} aria-label="Copy the query">
          {copied === 'query' ? <CheckIcon /> : <CopyIcon />}
          {copied === 'query' ? 'Copied' : 'Copy'}
        </Button>
        <Button type="button" variant="outline" size="sm" data-testid="console-copy-link" className="h-10 gap-1.5" onClick={() => { touched.current = true; writePermalink(text); void copy('link', permalinkUrl(text).toString()); }}>
          {copied === 'link' ? <CheckIcon /> : <LinkIcon />}
          {copied === 'link' ? 'Link copied' : 'Copy link'}
        </Button>
        <Button type="button" variant="outline" size="sm" data-testid="console-copy-cli" className="h-10 gap-1.5" onClick={() => void copy('cli', relateCommand(text, params))}>
          {copied === 'cli' ? <CheckIcon /> : <TerminalIcon />}
          {copied === 'cli' ? 'Command copied' : 'Copy as relate CLI'}
        </Button>
      </div>
      <p id={hintId} data-testid="console-params" className="text-sm text-muted-foreground">
        Parameters: {paramList || 'none'}. Read-only, {CONSOLE_TIMEOUT_MS / 1000} s limit, first 200 rows. Ctrl or Cmd + Enter runs.
      </p>
      <div role="alert" aria-live="assertive">
        {error ? (
          <Alert variant="destructive" data-testid="console-error">
            <CircleAlertIcon />
            <AlertTitle>The query did not run</AlertTitle>
            <AlertDescription><p className="font-mono text-xs">{error}</p></AlertDescription>
          </Alert>
        ) : null}
      </div>
      <div aria-live="polite">
        {result ? (
          <p data-testid="console-status" className="text-sm text-muted-foreground">
            {result.total} row{result.total === 1 ? '' : 's'} in {result.elapsedMs.toFixed(1)} ms{result.capped ? ', showing the first 200' : ''}.
          </p>
        ) : null}
      </div>
      {result && columns.length ? (
        <div
          data-testid="console-results"
          role="region"
          aria-label="Query results"
          tabIndex={0}
          className="max-h-[28rem] overflow-auto border-y border-border outline-none focus-visible:ring-3 focus-visible:ring-primary"
        >
          <Table data-testid="console-table">
            <TableHeader>
              <TableRow>{columns.map((column) => <TableHead key={column} className="font-mono text-xs">{column}</TableHead>)}</TableRow>
            </TableHeader>
            <TableBody>
              {result.rows.map((row, index) => (
                <TableRow key={index}>
                  {columns.map((column) => <TableCell key={column} className="max-w-md align-top font-mono text-xs whitespace-pre-wrap [overflow-wrap:anywhere]">{cellText(row[column])}</TableCell>)}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </div>
  );
}
