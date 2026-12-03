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

export const runWhatIf = (ofacStatement: string, number: string, ownerId: string) =>
  call<WhatIfRun>({ op: 'whatif', ofacStatement, number, ownerId });

export interface ConsoleResult {
  rows: Record<string, unknown>[];
  total: number;
  capped: boolean;
  elapsedMs: number;
}

export const CONSOLE_TIMEOUT_MS = 5000;

export async function runConsole(statement: string, params: Record<string, unknown>, reopen: string): Promise<ConsoleResult> {
  const target = worker;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('timeout')), CONSOLE_TIMEOUT_MS);
  });
  try {
    return await Promise.race([call<ConsoleResult>({ op: 'console', statement, params }), timeout]);
  } catch (error) {
    if (error instanceof Error && error.message === 'timeout') {
      if (worker === target) {
        worker?.terminate();
        worker = undefined;
        for (const [id, entry] of pending) {
          pending.delete(id);
          entry.reject(new Error('The engine was restarted after a query timed out.'));
        }
        await initEngine();
        await pullCompany(reopen);
      }
      throw new Error(`Stopped after ${CONSOLE_TIMEOUT_MS / 1000} s. The store for ${reopen} was reloaded; add a LIMIT or a shorter path bound and run again.`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
