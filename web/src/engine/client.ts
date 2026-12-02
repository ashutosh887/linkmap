import type { CompanyHit, EngineStats, Envelope, PullStats } from './types';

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

export const initEngine = () => call<EngineStats>({ op: 'init' });
export const findCompany = (candidates: string[]) => call<CompanyHit | null>({ op: 'find', candidates });
export const pullCompany = (number: string) => call<PullStats>({ op: 'open', number });
export const run = <Row>(statement: string, params?: Record<string, unknown>) =>
  call<Envelope<Row>>({ op: 'run', statement, params });
