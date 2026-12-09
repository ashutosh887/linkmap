import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { CheckIcon, CopyIcon, GaugeIcon, LinkIcon, ListTreeIcon, PlayIcon, RotateCcwIcon, TerminalIcon } from 'lucide-react';
import { Callout } from '@/components/Callout';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CONSOLE_TIMEOUT_MS, runConsole, type ConsoleMode, type ConsoleResult } from '@/engine/client';
import { DEFAULT_QUERY_ID, LIBRARY, libraryQuery, matchingQuery, paramsFor, referencedParams, type LibraryQuery } from './consoleLibrary';
import { MemoPlans } from './MemoPlans';
import { PlanView, TimingLine } from './PlanView';
import { permalinkUrl, readPermalink, writePermalink } from './consolePermalink';
import { relateCommand } from './relateCli';
import type { ConsoleRequest } from './consoleRequest';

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

export default function CypherConsole({ number, request = null }: { number: string; request?: ConsoleRequest | null }) {
  const selectId = useId();
  const editorId = useId();
  const hintId = useId();
  const [start] = useState(startingState);
  const [selected, setSelected] = useState(start.id);
  const [text, setText] = useState(start.text);
  const [busy, setBusy] = useState<ConsoleMode | null>(null);
  const [result, setResult] = useState<ConsoleResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<Copied>(null);
  const consoleTop = useRef<HTMLDivElement>(null);
  const touched = useRef(start.id !== DEFAULT_QUERY_ID || start.text !== defaultQuery().statement);

  const params = useMemo(() => paramsFor(text, selected, number), [number, selected, text]);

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

  const execute = async (mode: ConsoleMode = 'run', statement = text, queryParams = params) => {
    const absent = referencedParams(statement).filter((name) => !(name in queryParams));
    if (absent.length) {
      setResult(null);
      setError(`No value for ${absent.map((name) => `$${name}`).join(', ')}. The console supplies ${Object.keys(queryParams).length ? Object.keys(queryParams).map((name) => `$${name}`).join(', ') : 'no parameters'} for this query.`);
      return;
    }
    setBusy(mode);
    setError(null);
    try {
      setResult(await runConsole(statement, queryParams, number, mode));
    } catch (failure) {
      setResult(null);
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(null);
    }
  };

  const openStatement = (id: string, mode: ConsoleMode) => {
    const query = libraryQuery(id);
    if (!query) return;
    pick(id);
    consoleTop.current?.scrollIntoView({ block: 'start' });
    void execute(mode, query.statement, paramsFor(query.statement, id, number));
  };

  const showPlan = (id: string) => openStatement(id, 'profile');

  const handled = useRef<number | null>(null);
  useEffect(() => {
    if (!request || handled.current === request.key) return;
    handled.current = request.key;
    if (request.kind === 'statement') openStatement(request.id, request.mode);
  });

  const copy = async (kind: Exclude<Copied, null>, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopied(kind);
    setTimeout(() => setCopied((now) => (now === kind ? null : now)), 1500);
  };

  const columns = result?.rows[0] ? Object.keys(result.rows[0]) : [];
  const paramList = Object.entries(params).map(([name, value]) => `$${name} = ${String(value)}`).join(', ');

  return (
    <div ref={consoleTop} data-testid="console" className="scroll-mt-20 space-y-3">
      {start.unreadable ? (
        <p data-testid="console-link-unreadable" className="text-sm text-muted-foreground">LinkMap could not read the query in this link, so the console opened {DEFAULT_QUERY_ID} instead.</p>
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
        <p data-testid="console-scope" className="text-sm text-muted-foreground">On the command line this query scans the whole linkmap.rl database. Here it scans only the graph loaded for {number}: its owners, their owners and the list entries they match.</p>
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
        className="block max-h-[28rem] min-h-48 w-full resize-y rounded-md border border-border bg-card p-3 font-mono text-sm leading-relaxed text-foreground outline-none focus-visible:ring-3 focus-visible:ring-primary"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" data-testid="console-run" className="h-11 gap-1.5 px-4" disabled={busy !== null || !text.trim()} onClick={() => void execute()}>
          <PlayIcon />
          {busy === 'run' ? 'Running' : 'Run'}
        </Button>
        <Button type="button" variant="outline" data-testid="console-explain" className="h-11 gap-1.5" disabled={busy !== null || !text.trim()} onClick={() => void execute('explain')}>
          <ListTreeIcon />
          {busy === 'explain' ? 'Planning' : 'Explain'}
        </Button>
        <Button type="button" variant="outline" data-testid="console-profile" className="h-11 gap-1.5" disabled={busy !== null || !text.trim()} onClick={() => void execute('profile')}>
          <GaugeIcon />
          {busy === 'profile' ? 'Profiling' : 'Profile'}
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
        Parameters: {paramList || 'none'}. The console is read-only, stops a query after {CONSOLE_TIMEOUT_MS / 1000} s and shows the first 200 rows. Press Ctrl or Cmd + Enter to run. Explain shows Relate's plan without running the statement. Profile runs it and adds rows, time and hits for each operator.
      </p>
      <div role="alert" aria-live="assertive">
        {error ? (
          <Callout tone="danger" role="alert" data-testid="console-error" title="The query did not run"><p className="font-mono text-sm">{error}</p></Callout>
        ) : null}
      </div>
      <div aria-live="polite">
        {result ? (
          <p data-testid="console-status" className="text-sm text-muted-foreground">
            {result.mode === 'explain' ? `Planned without running, in ${result.elapsedMs.toFixed(1)} ms of query time (` : `${result.total} row${result.total === 1 ? '' : 's'} in ${result.elapsedMs.toFixed(1)} ms of query time (`}
            <TimingLine timing={result.timing} />
            {result.mode !== 'explain' && result.capped ? '), showing the first 200.' : ').'}
          </p>
        ) : null}
      </div>
      {result && columns.length ? (
        <div
          data-testid="console-results"
          role="region"
          aria-label="Query results"
          tabIndex={0}
          className="max-h-[28rem] overflow-auto rounded-lg border outline-none focus-visible:ring-3 focus-visible:ring-primary"
        >
          <Table data-testid="console-table">
            <TableHeader>
              <TableRow>{columns.map((column) => <TableHead key={column} className="font-mono text-sm">{column}</TableHead>)}</TableRow>
            </TableHeader>
            <TableBody>
              {result.rows.map((row, index) => (
                <TableRow key={index}>
                  {columns.map((column) => <TableCell key={column} className="max-w-md min-w-40 align-top font-mono text-sm whitespace-pre-wrap [overflow-wrap:anywhere]">{cellText(row[column])}</TableCell>)}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : null}
      {result ? <PlanView result={result} /> : null}
      <MemoPlans number={number} busy={busy !== null} onShow={showPlan} startKey={request?.kind === 'profile-all' ? request.key : null} />
    </div>
  );
}
