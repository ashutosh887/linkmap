import { useCallback, useEffect, useRef, useState } from 'react';
import { buildMemo, normaliseNumber, search, searchEveryWord } from '@/engine/memo';
import { pullCompany } from '@/engine/client';
import { ensureEngine } from '@/engine/store';
import { searchNames } from '@/engine/names';
import type { CompanyHit, Memo } from '@/engine/types';

const COMPANY_NUMBER = /^([0-9]{8}|[A-Z]{2}[0-9]{6})$/;

export type MemoState =
  | { kind: 'idle' }
  | { kind: 'queued'; label: string }
  | { kind: 'loading'; number: string }
  | { kind: 'ready'; memo: Memo }
  | { kind: 'notfound'; number: string }
  | { kind: 'error'; message: string; network: boolean };

export type Suggestions =
  | { kind: 'none' }
  | { kind: 'searching' }
  | { kind: 'results'; rows: CompanyHit[]; query: string; everyWord: boolean }
  | { kind: 'empty'; query: string; tooShort: boolean; everyWord: boolean };

export const NETWORK_FAILURE = /fetch|network|timeout|abort|status|\b[45]\d\d\b|load failed/i;

export function useCompanyMemo(number: string | undefined) {
  const [state, setState] = useState<MemoState>({ kind: 'idle' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!number) {
      setState({ kind: 'idle' });
      return;
    }
    let current = true;
    (async () => {
      setState({ kind: 'queued', label: number });
      const stats = await ensureEngine();
      if (!current) return;
      setState({ kind: 'loading', number });
      const started = performance.now();
      const pulled = await pullCompany(number);
      if (!current) return;
      if (!pulled.found) {
        setState({ kind: 'notfound', number });
        return;
      }
      const memo = await buildMemo(number, stats.witnessTotalEdges);
      if (!current) return;
      memo.pulled = pulled;
      Object.assign(window.__linkmap, { lastMemoMs: performance.now() - started, lastMemoQueryMs: memo.totalMs, lastPulled: pulled });
      window.__linkmap.firstMemoMs ??= performance.now();
      setState({ kind: 'ready', memo });
    })().catch((error: unknown) => {
      if (!current) return;
      const message = error instanceof Error ? error.message : String(error);
      window.__linkmap.lastError = message;
      setState({ kind: 'error', message, network: NETWORK_FAILURE.test(message) });
    });
    return () => {
      current = false;
    };
  }, [number, attempt]);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  return { state, retry };
}

const UK_NUMBER = /^[A-Z0-9]{8}$/;
const screenable = <Row extends { number: string }>(rows: Row[]): Row[] => rows.filter((row) => UK_NUMBER.test(row.number));

export function useSuggestions(onOpen: (number: string) => void) {
  const [suggestions, setSuggestions] = useState<Suggestions>({ kind: 'none' });
  const [scan, setScan] = useState<{ fraction: number } | null>(null);
  const latest = useRef(0);

  const clear = useCallback(() => {
    latest.current += 1;
    setSuggestions({ kind: 'none' });
    setScan(null);
  }, []);

  const preview = useCallback(async (text: string) => {
    const request = ++latest.current;
    const trimmed = text.trim();
    if (trimmed.length < 3) {
      setSuggestions({ kind: 'none' });
      return;
    }
    try {
      const found = await searchNames(trimmed);
      if (request !== latest.current) return;
      const rows = screenable(found.rows);
      if (rows.length) setSuggestions({ kind: 'results', rows, query: trimmed, everyWord: false });
      else setSuggestions({ kind: 'none' });
    } catch {
      if (request === latest.current) setSuggestions({ kind: 'none' });
    }
  }, []);

  const lookup = useCallback(async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const request = ++latest.current;
    setSuggestions({ kind: 'searching' });
    await ensureEngine();
    if (request !== latest.current) return;
    const found = await search(trimmed);
    if (request !== latest.current) return;
    window.__linkmap.lastSearch = { mode: found.mode, ms: found.ms, hits: found.rows.length };
    const exact = found.rows.find((row) => row.number === normaliseNumber(trimmed));
    const typedNumber = normaliseNumber(trimmed);
    const opened = exact?.number ?? (COMPANY_NUMBER.test(typedNumber) ? typedNumber : null);
    if (opened) {
      setSuggestions({ kind: 'none' });
      onOpen(opened);
      return;
    }
    setScan(null);
    const rows = screenable(found.rows);
    setSuggestions(rows.length
      ? { kind: 'results', rows, query: trimmed, everyWord: false }
      : { kind: 'empty', query: trimmed, tooShort: found.tooShort, everyWord: false });
  }, [onOpen]);

  const everyWord = useCallback(async (text: string) => {
    const request = ++latest.current;
    const trimmed = text.trim();
    setScan({ fraction: 0 });
    try {
      const found = await searchEveryWord(trimmed, (fraction) => {
        if (request === latest.current) setScan({ fraction });
      });
      if (request !== latest.current) return;
      window.__linkmap.lastSearch = { mode: 'every-word', ms: found.ms ?? 0, hits: found.rows.length };
      setScan(null);
      const rows = screenable(found.rows);
      setSuggestions(rows.length
        ? { kind: 'results', rows, query: trimmed, everyWord: true }
        : { kind: 'empty', query: trimmed, tooShort: found.tooShort, everyWord: true });
    } catch (error) {
      if (request !== latest.current) return;
      setScan(null);
      throw error;
    }
  }, []);

  return { suggestions, scan, lookup, preview, everyWord, clear };
}
