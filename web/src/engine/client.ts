import type { CompanyHit, EngineStats, Envelope, PullStats, RegimesLoaded } from './types';

interface Reply {
  id: number;
  result?: unknown;
  failed?: string;
  trap?: boolean;
}

interface Pending {
  resolve: (value: never) => void;
  reject: (error: Error) => void;
}

let worker: Worker | undefined;
const pending = new Map<number, Pending>();
let nextId = 0;

function spawn(): Worker {
  const created = new Worker(new URL('./engine.worker.js', import.meta.url), { type: 'module' });
  created.onmessage = (event: MessageEvent<Reply>) => {
    const { id, result, failed } = event.data;
    const entry = pending.get(id);
    pending.delete(id);
    if (!entry) return;
    if (failed) entry.reject(new Error(failed));
    else entry.resolve(result as never);
  };
  return created;
}

function call<Result>(message: Record<string, unknown>): Promise<Result> {
  worker ??= spawn();
  const target = worker;
  return new Promise<Result>((resolve, reject) => {
    const id = nextId++;
    pending.set(id, { resolve, reject });
    target.postMessage({ id, ...message });
  });
}

let loadedRegimes: RegimesLoaded = { eu: false, un: false };

export async function initEngine(): Promise<EngineStats> {
  const stats = await call<EngineStats>({ op: 'init' });
  loadedRegimes = stats.regimesLoaded;
  return stats;
}

export const setDatasetPrefix = (prefix: string) => call<boolean>({ op: 'dataset', prefix });
export const regimesLoaded = (): RegimesLoaded => loadedRegimes;
export const findCompany = (candidates: string[]) => call<CompanyHit | null>({ op: 'find', candidates });
export const pullCompany = (number: string) => call<PullStats>({ op: 'open', number });
export const run = <Row>(statement: string, params?: Record<string, unknown>) =>
  call<Envelope<Row>>({ op: 'run', statement, params });

export interface WhatIfRun {
  before: unknown;
  after: unknown;
  created: number;
  insideNodes: number;
  leftNodes: number;
  restored: boolean;
}

export interface SetAsideRecord {
  kind: 'ownership' | 'listing';
  from: string;
  to: string;
  notifiedOn: string | null;
}

export interface SetAsideRun {
  before: unknown;
  after: unknown;
  removed: number;
  relationshipsBefore: number;
  relationshipsAfter: number;
  engineMs: number;
}

export const runSetAside = (ofacStatement: string, number: string, records: SetAsideRecord[]) =>
  call<SetAsideRun>({ op: 'setaside', ofacStatement, number, records });

export const runWhatIf = (ofacStatement: string, number: string, ownerId: string) =>
  call<WhatIfRun>({ op: 'whatif', ofacStatement, number, ownerId });

export type ConsoleMode = 'run' | 'explain' | 'profile';

export interface PlanActual {
  rows: number;
  time_ms: number;
  total_time_ms: number;
  db_hits: number;
  memory_bytes: number;
}

export interface PlanNotice {
  code: string;
  severity: string;
  category: string;
  title: string;
  description: string;
  remedy?: string | null;
}

export interface PlanNode {
  operator: string;
  details: string;
  estimated_rows: number | null;
  actual: PlanActual | null;
  children: PlanNode[];
  warnings: PlanNotice[];
}

export interface QueryPlan {
  schema: string;
  profiled: boolean;
  root: PlanNode;
}

export interface EngineTiming {
  parseMs: number | null;
  planMs: number | null;
  executeMs: number | null;
  planCache: string | null;
}

export interface ConsoleResult {
  rows: Record<string, unknown>[];
  total: number;
  capped: boolean;
  elapsedMs: number;
  mode: ConsoleMode;
  timing: EngineTiming;
  notifications: PlanNotice[];
  plan: QueryPlan | null;
}

export const CONSOLE_TIMEOUT_MS = 5000;
const CONSOLE_KILL_MS = CONSOLE_TIMEOUT_MS * 2;

export async function runConsole(statement: string, params: Record<string, unknown>, reopen: string, mode: ConsoleMode = 'run'): Promise<ConsoleResult> {
  const target = worker;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), CONSOLE_KILL_MS);
  });
  try {
    return await Promise.race([call<ConsoleResult>({ op: 'console', statement, params, mode, timeoutMs: CONSOLE_TIMEOUT_MS }), timeout]);
  } catch (error) {
    if (error instanceof Error && error.message === 'timeout') {
      if (worker === target) {
        worker?.terminate();
        worker = undefined;
        for (const [id, entry] of pending) {
          pending.delete(id);
          entry.reject(new Error('Relate restarted in this tab after a query timed out.'));
        }
        await initEngine();
        await pullCompany(reopen);
      }
      throw new Error(`Stopped after ${CONSOLE_KILL_MS / 1000} s, when Relate's statement timeout had not ended it. The store for ${reopen} was reloaded; add a LIMIT or a shorter path bound and run again.`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
