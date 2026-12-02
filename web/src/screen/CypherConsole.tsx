import { useId, useState } from 'react';
import { CheckIcon, CircleAlertIcon, CopyIcon, PlayIcon, RotateCcwIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CONSOLE_TIMEOUT_MS, runConsole, type ConsoleResult } from '@/engine/client';
import { SOURCES, STATEMENTS, ranStatement, type StatementName } from '@/engine/memo';

const NAMES = Object.keys(STATEMENTS) as StatementName[];

const cellText = (value: unknown): string => {
  if (value === null || value === undefined) return 'null';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
};

export default function CypherConsole({ number }: { number: string }) {
  const selectId = useId();
  const editorId = useId();
  const [name, setName] = useState<StatementName>('ofac_50');
  const [text, setText] = useState(() => ranStatement('ofac_50'));
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ConsoleResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const params: Record<string, unknown> = { number, total: window.__linkmap?.witnessTotalEdges ?? 0 };

  const pick = (next: StatementName) => {
    setName(next);
    setText(ranStatement(next));
    setResult(null);
    setError(null);
  };

  const execute = async () => {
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

  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const columns = result?.rows[0] ? Object.keys(result.rows[0]) : [];

  return (
    <div data-testid="console" className="space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1">
          <label htmlFor={selectId} className="mb-1 block text-sm font-medium">Query the memo ran</label>
          <select
            id={selectId}
            data-testid="console-select"
            value={name}
            onChange={(event) => pick(event.target.value as StatementName)}
            className="h-10 w-full rounded-md border border-rule bg-sheet px-2 font-mono text-sm"
          >
            {NAMES.map((option) => <option key={option} value={option}>{option} ({SOURCES[option]})</option>)}
          </select>
        </div>
        <Button type="button" variant="outline" size="sm" className="h-10 gap-1.5" onClick={() => pick(name)}>
          <RotateCcwIcon />
          Reset
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-10 gap-1.5" onClick={() => void copy()} aria-label="Copy the query">
          {copied ? <CheckIcon /> : <CopyIcon />}
          {copied ? 'Copied' : 'Copy'}
        </Button>
      </div>
      <label htmlFor={editorId} className="sr-only">Cypher statement</label>
      <textarea
        id={editorId}
        data-testid="console-editor"
        value={text}
        spellCheck={false}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            if (!busy) void execute();
          }
        }}
        rows={12}
        className="block max-h-[28rem] min-h-48 w-full resize-y rounded-sm border border-teal-deep bg-teal-deep p-3 font-mono text-xs leading-relaxed text-[#d7e5e1] outline-none focus-visible:ring-3 focus-visible:ring-teal-mid"
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" data-testid="console-run" className="h-10 gap-1.5 px-4" disabled={busy || !text.trim()} onClick={() => void execute()}>
          <PlayIcon />
          {busy ? 'Running' : 'Run'}
        </Button>
        <p className="text-sm text-ink-soft">
          Parameters: $number = {number}, $total = {String(params.total)}. Read-only, {CONSOLE_TIMEOUT_MS / 1000} s limit, first 200 rows. Ctrl or Cmd + Enter runs.
        </p>
      </div>
      <div aria-live="polite">
        {error ? (
          <Alert variant="destructive" data-testid="console-error">
            <CircleAlertIcon />
            <AlertTitle>The query did not run</AlertTitle>
            <AlertDescription><p className="font-mono text-xs">{error}</p></AlertDescription>
          </Alert>
        ) : null}
        {result ? (
          <div data-testid="console-result" className="space-y-2">
            <p data-testid="console-status" className="text-sm text-ink-soft">
              {result.total} row{result.total === 1 ? '' : 's'} in {result.elapsedMs.toFixed(1)} ms{result.capped ? ', showing the first 200' : ''}.
            </p>
            {columns.length ? (
              <div className="max-h-[28rem] overflow-auto rounded-md border border-rule bg-sheet">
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
        ) : null}
      </div>
    </div>
  );
}
