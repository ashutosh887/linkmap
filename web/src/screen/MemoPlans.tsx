import { useEffect, useRef, useState } from 'react';
import { GaugeIcon } from 'lucide-react';
import { Callout } from '@/components/Callout';
import { Button } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { runConsole, type ConsoleResult, type PlanNode } from '@/engine/client';
import { LIBRARY, paramsFor } from './consoleLibrary';
import { RELATE_WASM_VERSION } from '@/lib/relateVersion';
import { ms, uniqueNotices } from './PlanView';

interface Profiled {
  id: string;
  source: string;
  result: ConsoleResult;
}

const operatorCount = (node: PlanNode): number => 1 + (node.children ?? []).reduce((sum, child) => sum + operatorCount(child), 0);

const MEMO_QUERIES = LIBRARY.filter((query) => query.group === 'memo');

export function MemoPlans({ number, busy, onShow, startKey = null }: { number: string; busy: boolean; onShow: (id: string) => void; startKey?: number | null }) {
  const [running, setRunning] = useState(false);
  const [rows, setRows] = useState<Profiled[]>([]);
  const [error, setError] = useState<string | null>(null);

  const profileAll = async () => {
    setRunning(true);
    setError(null);
    setRows([]);
    const done: Profiled[] = [];
    try {
      for (const query of MEMO_QUERIES) {
        const result = await runConsole(query.statement, paramsFor(query.statement, query.id, number), number, 'profile');
        done.push({ id: query.id, source: query.source, result });
        setRows([...done]);
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setRunning(false);
    }
  };

  const top = useRef<HTMLDivElement>(null);
  const started = useRef<number | null>(null);
  useEffect(() => {
    if (startKey === null || started.current === startKey || running) return;
    started.current = startKey;
    top.current?.scrollIntoView({ block: 'start' });
    void profileAll();
  });

  const total = rows.reduce((sum, row) => sum + row.result.elapsedMs, 0);
  const noticed = rows.filter((row) => uniqueNotices(row.result.notifications).length > 0).length;

  return (
    <div ref={top} data-testid="memo-plans" className="scroll-mt-20 space-y-3 border-t pt-4">
      <div className="space-y-1">
        <h3 className="text-base font-semibold">Relate's plan for every memo statement</h3>
        <p className="max-w-prose text-sm text-muted-foreground">
          Runs PROFILE on each of the {MEMO_QUERIES.length} statements behind this memo, in this tab on @relate/relate-wasm {RELATE_WASM_VERSION}, and lists the rows, query time and Relate's notices for each. Show plan opens the full plan in the console above.
        </p>
      </div>
      <Button type="button" variant="outline" data-testid="memo-plans-run" className="h-11 gap-1.5" disabled={running || busy} onClick={() => void profileAll()}>
        <GaugeIcon />
        {running ? `Profiling ${rows.length + 1} of ${MEMO_QUERIES.length}` : 'Profile every memo statement'}
      </Button>
      <div role="alert" aria-live="assertive">
        {error ? <Callout tone="danger" role="alert" data-testid="memo-plans-error" title="Profiling stopped"><p className="font-mono text-sm">{error}</p></Callout> : null}
      </div>
      <div aria-live="polite">
        {rows.length && !running ? (
          <p data-testid="memo-plans-summary" className="text-sm text-muted-foreground">
            Profiled {rows.length} statements in {ms(total)} ms of query time. Relate raised notices on {noticed} of them.
          </p>
        ) : null}
      </div>
      {rows.length ? (
        <div role="region" aria-label="Plans for the memo statements" tabIndex={0} className="max-h-[32rem] overflow-auto rounded-lg border outline-none focus-visible:ring-3 focus-visible:ring-primary">
          <Table data-testid="memo-plans-table">
            <TableHeader>
              <TableRow>
                <TableHead>Statement</TableHead>
                <TableHead className="hidden sm:table-cell text-right">Rows</TableHead>
                <TableHead className="hidden sm:table-cell text-right">Query ms</TableHead>
                <TableHead className="hidden sm:table-cell text-right">Operators</TableHead>
                <TableHead className="hidden sm:table-cell">Notices</TableHead>
                <TableHead><span className="sr-only">Plan</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ id, source, result }) => {
                const notices = uniqueNotices(result.notifications);
                return (
                  <TableRow key={id} data-testid="memo-plans-row" data-statement={id}>
                    <TableCell className="align-top">
                      <p className="font-mono text-sm">{id}</p>
                      <p className="text-xs text-muted-foreground">{source}</p>
                      <p data-testid="memo-plans-compact" className="mt-1 text-xs whitespace-normal sm:hidden">
                        {result.total} row{result.total === 1 ? '' : 's'}, {ms(result.elapsedMs)} ms, {result.plan ? operatorCount(result.plan.root) : 0} operators; notices: {notices.length ? [...new Set(notices.map((notice) => notice.title))].join(', ') : 'none'}
                      </p>
                    </TableCell>
                    <TableCell className="num hidden text-right align-top sm:table-cell">{result.total}</TableCell>
                    <TableCell className="num hidden text-right align-top sm:table-cell" title={`parse ${ms(result.timing.parseMs)}, plan ${ms(result.timing.planMs)}, execute ${ms(result.timing.executeMs)} ms`}>{ms(result.elapsedMs)}</TableCell>
                    <TableCell className="num hidden text-right align-top sm:table-cell">{result.plan ? operatorCount(result.plan.root) : '-'}</TableCell>
                    <TableCell className="hidden min-w-48 align-top text-sm whitespace-normal sm:table-cell">{notices.length ? [...new Set(notices.map((notice) => notice.title))].join(', ') : 'none'}</TableCell>
                    <TableCell className="align-top">
                      <Button type="button" variant="ghost" size="sm" data-testid="memo-plans-show" className="h-9" disabled={running || busy} onClick={() => onShow(id)} aria-label={`Show the plan for ${id}`}>
                        Show plan
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      ) : null}
    </div>
  );
}
