import { useId, useRef, useState } from 'react';
import { Callout } from '@/components/Callout';
import { Stamp, type StampTone } from '@/components/Pill';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { run } from '@/engine/client';
import type { Memo, UkRow } from '@/engine/types';
import { designationView, ukView } from '@/engine/verdicts';
import { band, keepDate } from '@/lib/format';
import asOfStatement from '../../../queries/uk_owned_or_controlled_as_of.cypher?raw';
import { MemoSection } from './MemoSection';

export const AS_OF_SOURCE = 'queries/uk_owned_or_controlled_as_of.cypher';

interface AsOfResult {
  asof: string;
  word: string;
  tone: StampTone;
  lines: string[];
  directlyDesignated: boolean;
  ms: number;
}

const shiftDay = (day: string, by: number) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + by);
  return date.toISOString().slice(0, 10);
};

const today = () => new Date().toISOString().slice(0, 10);

const resultOf = (asof: string, row: UkRow | null, ms: number): AsOfResult => {
  const view = ukView(row);
  if (!view) {
    return { asof, word: 'Not owned or controlled', tone: 'clear', lines: [], directlyDesignated: row?.directly_designated ?? false, ms };
  }
  const lines = view.blockers
    .filter((blocker) => blocker.may_hold_over_50 || blocker.controls)
    .map((blocker) => {
      const path = blocker.paths[0]?.join(' > ');
      const stake = blocker.controls && !blocker.may_hold_over_50 ? blocker.control_basis.join(', ') : band(blocker.lo_pct, blocker.hi_pct);
      return `${blocker.name}: ${stake}${path ? `, through ${path}` : ''}`;
    });
  return {
    asof,
    word: view.verdict === 'owned or controlled' ? 'Owned or controlled' : 'Possibly owned',
    tone: view.verdict === 'owned or controlled' ? 'blocked' : 'possible',
    lines,
    directlyDesignated: view.directlyDesignated,
    ms,
  };
};

export function AsOfSection({ memo }: { memo: Memo }) {
  const inputId = useId();
  const parties = designationView(memo.onDesignationDate).filter((party) => !party.lead);
  const firstDay = parties.map((party) => party.designatedOn).sort()[0] ?? today();
  const [day, setDay] = useState(firstDay);
  const [result, setResult] = useState<AsOfResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef(0);

  if (!parties.length) return null;

  const runOn = async (asof: string) => {
    setDay(asof);
    setError(null);
    setBusy(true);
    const ticket = ++request.current;
    try {
      const envelope = await run<UkRow>(asOfStatement.trim(), { number: memo.number, asof });
      if (ticket !== request.current) return;
      const outcome = resultOf(asof, envelope.rows[0] ?? null, envelope.elapsed_ms);
      setResult(outcome);
      window.__linkmap.lastAsOf = outcome;
    } catch (failure) {
      if (ticket !== request.current) return;
      setResult(null);
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (ticket === request.current) setBusy(false);
    }
  };

  const picks = parties
    .flatMap((party) => [
      { label: `Day before ${party.party} was designated`, day: shiftDay(party.designatedOn, -1) },
      { label: `Day ${party.party} was designated`, day: party.designatedOn },
    ])
    .filter((pick, index, all) => all.findIndex((other) => other.day === pick.day && other.label === pick.label) === index)
    .concat([{ label: 'Today', day: today() }]);

  return (
    <MemoSection
      id="as-of"
      testId="as-of"
      title="Verdict on a past date"
      lede={<>The UK owned-or-controlled test run on this company's graph as it stood on a date you choose: only stakes notified by then and not yet ended, and only parties the UK had designated by then. Stakes that have since ended stay in the store for companies tied to a listed party, so a sale after a designation shows here. UK only: the OFAC list carries no designation dates.</>}
    >
      <div className="flex flex-wrap gap-2">
        {picks.map((pick) => (
          <Button
            key={`${pick.label}-${pick.day}`}
            type="button"
            variant={result?.asof === pick.day ? 'secondary' : 'outline'}
            data-testid="as-of-pick"
            data-day={pick.day}
            className="h-11"
            onClick={() => void runOn(pick.day)}
          >
            {pick.label} <span className="num text-muted-foreground">{keepDate(pick.day)}</span>
          </Button>
        ))}
      </div>
      <form
        className="mt-3 flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (/^\d{4}-\d{2}-\d{2}$/.test(day)) void runOn(day);
        }}
      >
        <label htmlFor={inputId} className="grid gap-1 text-sm">
          <span className="text-muted-foreground">Any date</span>
          <Input id={inputId} type="date" data-testid="as-of-date" value={day} max={today()} onChange={(event) => setDay(event.target.value)} className="h-11 w-44" />
        </label>
        <Button type="submit" variant="outline" data-testid="as-of-run" className="h-11">Run on this date</Button>
      </form>
      <div aria-live="polite" className="mt-4">
        {busy ? <p className="text-sm text-muted-foreground">Running</p> : null}
        {result && !busy ? (
          <div data-testid="as-of-result" data-values={JSON.stringify(result)} className="space-y-2 rounded-lg border px-4 py-4 text-sm">
            <p className="flex flex-wrap items-center gap-2">
              <span className="num text-muted-foreground">On {keepDate(result.asof)}</span>
              <Stamp tone={result.tone}><span data-testid="as-of-word">{result.word}</span></Stamp>
              {result.directlyDesignated ? <span className="text-muted-foreground">and designated by name</span> : null}
            </p>
            {result.lines.length ? (
              <ul className="space-y-1">
                {result.lines.map((line) => <li key={line} className="[overflow-wrap:anywhere]">{line}</li>)}
              </ul>
            ) : <p className="text-muted-foreground">No party the UK had designated by this date held more than 50% or control through stakes in force that day.</p>}
            <p className="text-xs text-muted-foreground">{AS_OF_SOURCE} with $asof = {result.asof}, {result.ms.toFixed(1)} ms in this tab.</p>
          </div>
        ) : null}
      </div>
      <div role="alert" aria-live="assertive">
        {error ? (
          <Callout tone="danger" role="alert" className="mt-3" data-testid="as-of-error" title="The past-date run did not finish"><p className="font-mono text-sm">{error}</p></Callout>
        ) : null}
      </div>
    </MemoSection>
  );
}
