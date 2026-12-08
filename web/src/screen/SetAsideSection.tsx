import { useEffect, useRef, useState } from 'react';
import { RotateCcwIcon } from 'lucide-react';
import { Callout } from '@/components/Callout';
import { Stamp } from '@/components/Pill';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { run, runSetAside, type SetAsideRecord, type SetAsideRun } from '@/engine/client';
import { ranStatement } from '@/engine/memo';
import recordsStatement from '@/engine/setaside_records.cypher?raw';
import { recordKey } from '@/engine/setaside.js';
import type { Memo, OfacRow } from '@/engine/types';
import { ofacView } from '@/engine/verdicts';
import { band, keepDate } from '@/lib/format';
import { MemoSection } from './MemoSection';
import { outcomeOf } from './WhatIfSection';

interface RecordRow {
  kind: 'ownership' | 'listing';
  from_id: string;
  from_name: string;
  from_kind: string;
  to_id: string;
  to_name: string;
  shares_lo: number | null;
  shares_hi: number | null;
  notified_on: string | null;
  programs: string | null;
  match_strength: string | null;
}

interface Offered {
  key: string;
  record: SetAsideRecord;
  row: RecordRow;
}

const STRENGTH_WORDS: Record<string, string> = {
  registration_number: 'matched by registration number',
  dob_match: 'name and birth month/year match',
  name_only: 'name match',
};

const offeredOf = (row: RecordRow): Offered => {
  const record: SetAsideRecord = { kind: row.kind, from: row.from_id, to: row.to_id, notifiedOn: row.notified_on };
  return { key: recordKey(record), record, row };
};

const ownedLabel = (row: RecordRow) => (row.to_name === row.to_id ? row.to_id : `${row.to_name} (${row.to_id})`);

const recordLine = (row: RecordRow) =>
  row.kind === 'ownership'
    ? `${row.from_name} holds ${row.shares_lo != null && row.shares_hi != null ? band(row.shares_lo, row.shares_hi) : 'an unstated share'} of ${ownedLabel(row)}`
    : `${row.from_name} matches OFAC SDN ${row.to_id}, ${row.to_name}`;

const recordSource = (row: RecordRow) =>
  row.kind === 'ownership'
    ? `PSC statement on ${row.to_id}${row.notified_on ? `, notified ${keepDate(row.notified_on)}` : ''}`
    : [row.programs ? `programs ${row.programs}` : '', row.match_strength ? (STRENGTH_WORDS[row.match_strength] ?? row.match_strength.replaceAll('_', ' ')) : ''].filter(Boolean).join('; ');

const byChain = (target: string) => (a: RecordRow, b: RecordRow) => {
  const rank = (row: RecordRow) => (row.kind === 'listing' ? 2 : row.to_id === target ? 0 : 1);
  return rank(a) - rank(b) || a.from_name.localeCompare(b.from_name);
};

export function SetAsideSection({ memo }: { memo: Memo }) {
  const view = ofacView(memo.ofac);
  const [offered, setOffered] = useState<Offered[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [aside, setAside] = useState<string[]>([]);
  const [result, setResult] = useState<SetAsideRun | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);

  useEffect(() => {
    if (!view) return;
    let cancelled = false;
    run<RecordRow>(recordsStatement.trim(), { number: memo.number })
      .then((envelope) => {
        if (!cancelled) setOffered([...envelope.rows].sort(byChain(memo.number)).map(offeredOf));
      })
      .catch((failure: unknown) => {
        if (!cancelled) setLoadError(failure instanceof Error ? failure.message : String(failure));
      });
    return () => {
      cancelled = true;
    };
  }, [memo.number, view !== null]);

  if (!view) return null;

  const recompute = async (keys: string[]) => {
    setAside(keys);
    setError(null);
    const ticket = ++request.current;
    if (!keys.length || !offered) {
      setResult(null);
      setBusy(false);
      return;
    }
    setBusy(true);
    try {
      const records = offered.filter((item) => keys.includes(item.key)).map((item) => item.record);
      const outcome = await runSetAside(ranStatement('ofac_50'), memo.number, records);
      if (ticket !== request.current) return;
      setResult(outcome);
      window.__linkmap.lastSetAside = { keys, ...outcome };
    } catch (failure) {
      if (ticket !== request.current) return;
      setResult(null);
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (ticket === request.current) setBusy(false);
    }
  };

  const toggle = (key: string) => void recompute(aside.includes(key) ? aside.filter((item) => item !== key) : [...aside, key]);

  const before = outcomeOf(memo.ofac);
  const after = result ? outcomeOf(result.after as OfacRow | null) : null;
  const asideRows = (offered ?? []).filter((item) => aside.includes(item.key));
  const count = asideRows.length;
  const changed = after ? after.word !== before.word || after.band !== before.band : false;
  const recordsWord = (n: number) => `${n} record${n === 1 ? '' : 's'}`;

  return (
    <MemoSection
      id="set-aside"
      testId="set-aside"
      title="Set a record aside"
      lede={<>The records this OFAC verdict can rest on: each ownership record on a chain from a listed party to this company, and each of those parties' matches to the OFAC list. Set one aside, as if the filing or the match were found wrong, and LinkMap rebuilds this tab's graph without it in a scratch Relate database and reruns the OFAC 50 Percent Rule. The loaded graph is not changed.</>}
    >
      <dl className="grid gap-x-10 rounded-lg border px-4 text-sm sm:grid-cols-2">
        <div className="py-4">
          <dt className="text-muted-foreground">With every record</dt>
          <dd className="mt-2 flex flex-wrap items-center gap-2"><Stamp tone={before.tone}><span data-testid="set-aside-before">{before.word}</span></Stamp><span className="num text-muted-foreground">{before.band}</span></dd>
        </div>
        <div className="border-t border-border py-4 sm:border-t-0">
          <dt className="text-muted-foreground">{count ? `Without the ${recordsWord(count)} set aside` : 'Without the records you set aside'}</dt>
          <dd className="mt-2 flex flex-wrap items-center gap-2" aria-live="polite">
            {busy ? <span className="text-muted-foreground">Rerunning</span> : after ? (
              <><Stamp tone={after.tone}><span data-testid="set-aside-after">{after.word}</span></Stamp><span className="num text-muted-foreground">{after.band}</span></>
            ) : <span className="text-muted-foreground">Set a record aside below.</span>}
          </dd>
        </div>
      </dl>
      <div aria-live="polite">
        {result && after && !busy ? (
          <div className="mt-3 space-y-1 text-sm">
            <p data-testid="set-aside-summary" className="max-w-prose leading-relaxed">
              {changed
                ? `Without ${count === 1 ? 'this record' : `these ${count} records`}, the company changes from ${before.word.toLowerCase()} to ${after.word.toLowerCase()}.`
                : `Without ${count === 1 ? 'this record' : `these ${count} records`}, the company stays ${before.word.toLowerCase()}.`}
            </p>
            <p data-testid="set-aside-proof" className="max-w-prose text-muted-foreground">
              Rebuilt without {result.removed} stored relationship{result.removed === 1 ? '' : 's'} ({result.relationshipsBefore} in the loaded graph, {result.relationshipsAfter} in the scratch copy); queries/ofac_50.cypher ran in {result.engineMs.toFixed(1)} ms.
            </p>
          </div>
        ) : null}
      </div>
      <div role="alert" aria-live="assertive">
        {error || loadError ? (
          <Callout tone="danger" role="alert" className="mt-3" data-testid="set-aside-error" title="The set-aside did not run"><p className="font-mono text-sm">{error ?? loadError}</p></Callout>
        ) : null}
      </div>
      {offered === null && !loadError ? <p className="mt-4 text-sm text-muted-foreground">Finding the records.</p> : null}
      {offered?.length ? (
        <ul data-testid="set-aside-records" className="mt-4 divide-y rounded-lg border">
          {offered.map(({ key, row }) => {
            const isAside = aside.includes(key);
            return (
              <li key={key} data-testid="set-aside-record" data-kind={row.kind} data-aside={isAside} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className={isAside ? 'min-w-0 space-y-1 text-muted-foreground line-through decoration-1' : 'min-w-0 space-y-1'}>
                  <Badge variant="outline">{row.kind === 'ownership' ? 'Ownership record' : 'List match'}</Badge>
                  <p className="text-sm [overflow-wrap:anywhere]">{recordLine(row)}</p>
                  {recordSource(row) ? <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{recordSource(row)}</p> : null}
                </div>
                <Button
                  type="button"
                  variant={isAside ? 'secondary' : 'outline'}
                  data-testid="set-aside-toggle"
                  aria-pressed={isAside}
                  className="h-11 shrink-0 sm:w-auto"
                  onClick={() => toggle(key)}
                >
                  {isAside ? 'Restore this record' : 'Set this record aside'}
                </Button>
              </li>
            );
          })}
        </ul>
      ) : null}
      {count ? (
        <Button type="button" variant="outline" data-testid="set-aside-reset" className="mt-3 h-11 gap-1.5" onClick={() => void recompute([])}>
          <RotateCcwIcon />
          Restore every record
        </Button>
      ) : null}
      {offered && !offered.length ? <p className="mt-4 text-sm text-muted-foreground">No listed party reaches this company through an ownership chain in the loaded graph.</p> : null}
    </MemoSection>
  );
}
