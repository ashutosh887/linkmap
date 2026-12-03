import { useId, useState } from 'react';
import { CheckCircle2Icon, CircleAlertIcon, FlaskConicalIcon } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Stamp, type StampTone } from '@/components/Stamp';
import { runWhatIf } from '@/engine/client';
import { ranStatement } from '@/engine/memo';
import { ofacView } from '@/engine/verdicts';
import type { Memo, OfacRow } from '@/engine/types';
import { band } from '@/lib/format';
import { MemoSection } from './MemoSection';

interface Outcome {
  word: string;
  tone: StampTone;
  band: string;
  blockers: number;
}

interface Result {
  partyName: string;
  before: Outcome;
  after: Outcome;
  created: number;
  insideNodes: number;
  leftNodes: number;
  restored: boolean;
}

const outcomeOf = (row: OfacRow | null): Outcome => {
  const view = ofacView(row);
  if (view) return { word: view.verdict === 'blocked' ? 'Blocked' : 'Possibly blocked', tone: view.verdict === 'blocked' ? 'blocked' : 'possible', band: band(view.lo, view.hi), blockers: view.blockers.length };
  if (row?.directly_listed) return { word: 'Listed directly', tone: 'blocked', band: 'direct', blockers: 0 };
  return { word: 'Not blocked', tone: 'clear', band: 'no listed owner reaches 50%', blockers: 0 };
};

export function WhatIfSection({ memo }: { memo: Memo }) {
  const selectId = useId();
  const [ownerId, setOwnerId] = useState(memo.owners[0]?.ownerId ?? '');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!memo.owners.length) return null;

  const run = async () => {
    const party = memo.owners.find((owner) => owner.ownerId === ownerId);
    if (!party) return;
    setBusy(true);
    setError(null);
    try {
      const outcome = await runWhatIf(ranStatement('ofac_50'), memo.number, ownerId);
      const next: Result = {
        partyName: party.name,
        before: outcomeOf(outcome.before as OfacRow | null),
        after: outcomeOf(outcome.after as OfacRow | null),
        created: outcome.created,
        insideNodes: outcome.insideNodes,
        leftNodes: outcome.leftNodes,
        restored: outcome.restored,
      };
      setResult(next);
      window.__linkmap.lastWhatIf = next;
    } catch (failure) {
      setResult(null);
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  };

  const changed = result ? result.before.word !== result.after.word || result.before.band !== result.after.band : false;

  return (
    <MemoSection
      id="what-if-memo"
      testId="what-if-memo"
      title="What if one owner were designated?"
      lede={<>Pick an owner of {memo.company?.name ?? memo.number}. LinkMap lists it as an OFAC designation inside this tab's copy of the graph, reruns the OFAC 50 Percent Rule statement, then deletes the designation and checks the copy is back as it was. A thought experiment about ownership, not a prediction about any party. See the <Link to="/what-if" className="link">what-if page</Link> for the same test run as a rolled-back transaction on the full store.</>}
    >
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-64">
          <label htmlFor={selectId} className="mb-1 block text-sm font-medium">Owner to designate</label>
          <select
            id={selectId}
            data-testid="what-if-owner"
            value={ownerId}
            onChange={(event) => { setOwnerId(event.target.value); setResult(null); setError(null); }}
            className="h-11 w-full rounded-md border border-input bg-card px-2 text-sm"
          >
            {memo.owners.map((owner) => <option key={owner.ownerId} value={owner.ownerId}>{owner.name} ({owner.type}, {band(owner.lo, owner.hi)})</option>)}
          </select>
        </div>
        <Button type="button" data-testid="what-if-run" className="h-11 gap-1.5 px-4" disabled={busy || !ownerId} onClick={() => void run()}>
          <FlaskConicalIcon />
          {busy ? 'Running' : 'Designate and rerun'}
        </Button>
      </div>
      <div role="alert" aria-live="assertive">
        {error ? (
          <Alert variant="destructive" className="mt-3" data-testid="what-if-error">
            <CircleAlertIcon />
            <AlertTitle>The what-if did not run</AlertTitle>
            <AlertDescription><p className="font-mono text-xs">{error}</p></AlertDescription>
          </Alert>
        ) : null}
      </div>
      <div aria-live="polite">
        {result ? (
          <div data-testid="what-if-result" className="mt-4 space-y-3">
            <dl className="grid gap-px overflow-hidden rounded-xl bg-border text-sm ring-1 ring-foreground/10 sm:grid-cols-2">
              <div className="bg-card p-4">
                <dt className="text-muted-foreground">Now</dt>
                <dd className="mt-2 flex flex-wrap items-center gap-2"><Stamp tone={result.before.tone}><span data-testid="what-if-before">{result.before.word}</span></Stamp><span className="num text-muted-foreground">{result.before.band}</span></dd>
              </div>
              <div className="bg-card p-4">
                <dt className="text-muted-foreground">If {result.partyName} were designated</dt>
                <dd className="mt-2 flex flex-wrap items-center gap-2"><Stamp tone={result.after.tone}><span data-testid="what-if-after">{result.after.word}</span></Stamp><span className="num text-muted-foreground">{result.after.band}</span></dd>
              </div>
            </dl>
            <p data-testid="what-if-summary" className="max-w-prose text-sm leading-relaxed">
              {changed
                ? `Designating ${result.partyName} alone changes this company from ${result.before.word.toLowerCase()} to ${result.after.word.toLowerCase()}.`
                : `Designating ${result.partyName} alone does not change this company's OFAC ruling.`}
            </p>
            <p data-testid="what-if-discard" className="flex items-start gap-2 text-sm text-muted-foreground">
              <CheckCircle2Icon aria-hidden className="mt-0.5 size-4 shrink-0 text-success" />
              <span>
                {result.insideNodes} what-if designation existed while the statement ran; after the delete {result.leftNodes} remain, and the ruling and the node and edge counts {result.restored ? 'equal those from before' : 'DO NOT equal those from before'}.
              </span>
            </p>
          </div>
        ) : null}
      </div>
    </MemoSection>
  );
}
