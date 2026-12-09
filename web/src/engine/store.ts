import { useSyncExternalStore } from 'react';
import { initEngine, pullCompany } from './client';
import { buildMemo, search, type SearchOutcome } from './memo';
import type { ControlRow, EngineStats, Memo, PullStats, StoreInfo } from './types';
import { loadStoreInfo } from './markdown';
import type { PortfolioProgress } from '@/portfolio/screenPortfolio';

export type EngineState =
  | { kind: 'idle' }
  | { kind: 'loading'; fraction: number }
  | { kind: 'ready'; stats: EngineStats; info: StoreInfo }
  | { kind: 'error'; message: string };

export interface Diagnostics {
  ready?: boolean;
  error?: string;
  load?: EngineStats;
  witnessTotalEdges?: number;
  lastSearch?: { mode: string; ms: number; hits: number };
  lastMemoMs?: number;
  lastMemoQueryMs?: number;
  lastMarkdown?: string;
  lastWhatIf?: unknown;
  lastSetAside?: unknown;
  lastAsOf?: unknown;
  lastJson?: string;
  lastFilingNote?: string;
  lastError?: string;
  lastPulled?: PullStats;
  firstMemoMs?: number;
  memoFor?: (number: string) => Promise<MemoSummary>;
  lvMemoFor?: (number: string) => Promise<MemoSummary>;
  searchFor?: (text: string) => Promise<SearchOutcome>;
  portfolio?: PortfolioProgress;
}

export type MemoSummary =
  | { number: string; found: false }
  | {
    number: string;
    found: true;
    pulled: PullStats;
    queryMs: number;
    owners: { id: string; lo: number; hi: number; verdict: string; chains: number; witnessK: number }[];
    incomplete: Memo['incomplete'];
    oneAway: Memo['oneAway'];
    ofac: Memo['ofac'];
    uk: Memo['uk'];
    eu: Memo['eu'];
    declaredParents: Memo['declaredParents'];
    flags: Memo['flags'];
    loops: Memo['loops'];
    controls: Omit<ControlRow, 'rel_id'>[];
  };

export async function memoSummary(number: string, witnessTotalEdges: number): Promise<MemoSummary> {
  const pulled = await pullCompany(number);
  if (!pulled.found) return { number, found: false };
  const memo = await buildMemo(number, witnessTotalEdges);
  return {
    number,
    found: true,
    pulled,
    queryMs: memo.totalMs,
    owners: memo.owners.map((owner) => ({ id: owner.ownerId, lo: owner.lo, hi: owner.hi, verdict: owner.verdict, chains: owner.chains.length, witnessK: owner.witnessK })),
    incomplete: memo.incomplete,
    oneAway: memo.oneAway,
    ofac: memo.ofac,
    uk: memo.uk,
    eu: memo.eu,
    declaredParents: memo.declaredParents,
    flags: memo.flags,
    loops: memo.loops,
    controls: memo.controls.map(({ rel_id: _, ...control }) => control),
  };
}

declare global {
  interface Window {
    __linkmap: Diagnostics;
  }
}

window.__linkmap = {};

let state: EngineState = { kind: 'idle' };
let starting: Promise<EngineStats> | undefined;
const listeners = new Set<() => void>();

const publish = (next: EngineState) => {
  state = next;
  for (const listener of listeners) listener();
};

export function ensureEngine(): Promise<EngineStats> {
  if (starting) return starting;
  publish({ kind: 'loading', fraction: 0.1 });
  starting = (async () => {
    try {
      const info = await loadStoreInfo();
      const stats = await initEngine();
      Object.assign(window.__linkmap, {
        ready: true,
        load: stats,
        witnessTotalEdges: stats.witnessTotalEdges,
        memoFor: (number: string) => memoSummary(number, stats.witnessTotalEdges),
        searchFor: search,
      });
      publish({ kind: 'ready', stats, info });
      return stats;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      window.__linkmap.error = message;
      publish({ kind: 'error', message });
      starting = undefined;
      throw error;
    }
  })();
  return starting;
}

export const useEngine = (): EngineState =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => state,
  );
