import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import type { ConsoleResult, EngineTiming, PlanNode, PlanNotice } from '@/engine/client';
import { RELATE_WASM_VERSION } from '@/lib/relateVersion';

export const ms = (value: number | null | undefined): string => (value == null ? '-' : value.toFixed(1));

const flatten = (node: PlanNode, depth = 0, rows: { node: PlanNode; depth: number }[] = []) => {
  rows.push({ node, depth });
  for (const child of node.children ?? []) flatten(child, depth + 1, rows);
  return rows;
};

export const uniqueNotices = (notices: PlanNotice[]): PlanNotice[] => {
  const seen = new Map<string, PlanNotice>();
  for (const notice of notices) {
    const key = `${notice.code}|${notice.description}`;
    if (!seen.has(key)) seen.set(key, notice);
  }
  return [...seen.values()];
};

export function TimingLine({ timing }: { timing: EngineTiming }) {
  return (
    <span data-testid="console-timing">
      parse {ms(timing.parseMs)}, plan {ms(timing.planMs)}, execute {ms(timing.executeMs)} ms{timing.planCache ? `; plan cache ${timing.planCache}` : ''}
    </span>
  );
}

function Notices({ notices }: { notices: PlanNotice[] }) {
  const unique = uniqueNotices(notices);
  if (!unique.length) return <p data-testid="console-notices" className="text-sm text-muted-foreground">Relate raised no notices for this statement.</p>;
  return (
    <div data-testid="console-notices" className="space-y-2">
      <h4 className="text-sm font-medium">Notices from Relate ({unique.length})</h4>
      <ul className="divide-y rounded-lg border text-sm">
        {unique.map((notice) => (
          <li key={`${notice.code}|${notice.description}`} data-testid="console-notice" className="space-y-1 px-3 py-2">
            <p className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{notice.title}</span>
              <Badge variant="outline">{notice.severity.toLowerCase()}</Badge>
              <Badge variant="outline">{notice.category.toLowerCase()}</Badge>
            </p>
            <p className="text-muted-foreground [overflow-wrap:anywhere]">{notice.description}</p>
            {notice.remedy ? <p className="font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">{notice.remedy}</p> : null}
            <p className="font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">{notice.code}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PlanTable({ root, profiled }: { root: PlanNode; profiled: boolean }) {
  const rows = flatten(root);
  return (
    <div
      data-testid="console-plan"
      role="region"
      aria-label="Query plan"
      tabIndex={0}
      className="max-h-[28rem] overflow-auto rounded-lg border outline-none focus-visible:ring-3 focus-visible:ring-primary"
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Operator</TableHead>
            <TableHead className="text-right">Est. rows</TableHead>
            {profiled ? (
              <>
                <TableHead className="text-right">Rows</TableHead>
                <TableHead className="text-right">Time ms</TableHead>
                <TableHead className="text-right">DB hits</TableHead>
              </>
            ) : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map(({ node, depth }, index) => (
            <TableRow key={index} data-testid="console-plan-row">
              <TableCell className="min-w-60 align-top whitespace-normal">
                <div style={{ paddingLeft: `${Math.min(depth, 24) * 0.75}rem` }}>
                  <p className="font-mono text-sm font-medium">{node.operator}</p>
                  <p className="font-mono text-xs text-muted-foreground [overflow-wrap:anywhere]">{node.details}</p>
                  {node.warnings?.length ? <p className="text-xs text-caution">{uniqueNotices(node.warnings).map((warning) => warning.title).join(', ')}</p> : null}
                </div>
              </TableCell>
              <TableCell className="num text-right align-top">{node.estimated_rows ?? '-'}</TableCell>
              {profiled ? (
                <>
                  <TableCell className="num text-right align-top">{node.actual?.rows ?? '-'}</TableCell>
                  <TableCell className="num text-right align-top">{ms(node.actual?.time_ms)}</TableCell>
                  <TableCell className="num text-right align-top">{node.actual?.db_hits ?? '-'}</TableCell>
                </>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

const AGGREGATION_ISSUE = 'https://github.com/relatedb/relate/issues/1482';

function UnmeasuredNote({ root }: { root: PlanNode }) {
  const nodes = flatten(root).map(({ node }) => node);
  const unmeasured = nodes.filter((node) => node.actual == null);
  if (!unmeasured.length) return null;
  return (
    <p data-testid="console-plan-unmeasured" className="text-sm text-muted-foreground">
      Relate returned no measures for {unmeasured.length} of {nodes.length} operators ({[...new Set(unmeasured.map((node) => node.operator))].join(', ')}), shown as -.
      {unmeasured.some((node) => node.operator === 'EagerAggregation') ? <> Relate drops them for an aggregation followed by WHERE, <a href={AGGREGATION_ISSUE} className="link">relate#1482</a>.</> : null}
    </p>
  );
}

export function PlanView({ result }: { result: ConsoleResult }) {
  const plan = result.plan;
  return (
    <div data-testid="console-plan-view" className="space-y-3">
      {plan ? (
        <div className="space-y-2">
          <h4 className="text-sm font-medium">
            Relate's plan from {plan.profiled ? 'PROFILE, run with rows, time and hits for each operator' : 'EXPLAIN, without running the statement'}
          </h4>
          <p data-testid="console-plan-source" className="text-sm text-muted-foreground">
            Live from @relate/relate-wasm {RELATE_WASM_VERSION} in this tab, on the graph loaded for this company. Read it from the bottom up, since each operator feeds the one above it. The browser's clock rounds times to about 0.1 ms.
          </p>
          <PlanTable root={plan.root} profiled={plan.profiled} />
          {plan.profiled ? <UnmeasuredNote root={plan.root} /> : null}
        </div>
      ) : null}
      <Notices notices={result.notifications} />
    </div>
  );
}
