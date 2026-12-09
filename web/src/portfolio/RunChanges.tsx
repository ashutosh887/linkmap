import { Link } from 'react-router-dom';
import { Callout } from '@/components/Callout';
import { Section } from '@/components/Section';
import { Stamp, type StampTone } from '@/components/Pill';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { describeMove, describeOwner, diffTotal, type OwnerChange, type RunDiff, type StatusChange } from './memory';

export interface MemoryOutcome {
  diff: RunDiff | null;
  saved: boolean;
}

const toneOf = (status: string): StampTone => (status.startsWith('blocked') ? 'blocked' : status.includes('INCOMPLETE') ? 'possible' : 'neutral');

const CompanyCell = ({ number, name }: { number: string; name: string | null }) => (
  <TableCell className="min-w-28 pl-4 whitespace-normal">
    <Link to={`/screen/${number}`} className="num inline-flex min-h-11 items-center text-foreground underline decoration-foreground/25 underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">{number}</Link>
    <span className="block text-muted-foreground">{name ?? 'Name not in the snapshot'}</span>
  </TableCell>
);

const ChangeGroup = ({ testId, title, count, children }: { testId: string; title: string; count: number; children: React.ReactNode }) => (
  <div data-testid={testId} data-count={count} className="space-y-2">
    <h3 className="text-base font-semibold">
      {title} <span className="num font-normal text-muted-foreground">{count}</span>
    </h3>
    {count ? children : <p className="text-sm text-muted-foreground">None.</p>}
  </div>
);

const StatusTable = ({ changes }: { changes: StatusChange[] }) => (
  <div className="overflow-hidden rounded-xl border">
    <Table>
      <TableHeader className="bg-muted/50">
        <TableRow className="hover:bg-transparent">
          <TableHead className="pl-4 whitespace-normal">Company</TableHead>
          <TableHead className="whitespace-normal">Before</TableHead>
          <TableHead className="whitespace-normal">Now</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {changes.map((entry) => (
          <TableRow key={entry.number} data-number={entry.number}>
            <CompanyCell number={entry.number} name={entry.name} />
            <TableCell className="whitespace-normal text-muted-foreground">{entry.before}</TableCell>
            <TableCell className="whitespace-normal"><Stamp tone={toneOf(entry.after)} className="h-auto min-h-7 whitespace-normal py-0.5 text-left">{entry.after}</Stamp></TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </div>
);

const OwnerTable = ({ changes }: { changes: OwnerChange[] }) => (
  <div className="overflow-hidden rounded-xl border">
    <Table>
      <TableHeader className="bg-muted/50">
        <TableRow className="hover:bg-transparent">
          <TableHead className="pl-4 whitespace-normal">Company</TableHead>
          <TableHead className="whitespace-normal">What changed at 25% or more</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {changes.map((entry) => (
          <TableRow key={entry.number} data-number={entry.number}>
            <CompanyCell number={entry.number} name={entry.name} />
            <TableCell className="whitespace-normal">
              <ul className="space-y-1">
                {entry.added.map((owner) => <li key={`a-${owner.id}`}>Added: {describeOwner(owner)}</li>)}
                {entry.removed.map((owner) => <li key={`r-${owner.id}`}>Removed: {describeOwner(owner)}</li>)}
                {entry.moved.map((move) => <li key={`m-${move.id}`}>Band moved: {describeMove(move)}</li>)}
              </ul>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  </div>
);

export function RunChanges({ outcome }: { outcome: MemoryOutcome }) {
  const { diff, saved } = outcome;
  const date = diff ? diff.previousAt.slice(0, 10) : null;
  return (
    <div data-testid="run-changes">
      <Section
        id="portfolio-changes"
        title="Changes since the last run"
        lede={diff
          ? `Compared with the run on ${date}: ${diff.compared} companies in both runs, ${diff.newToList} new to the list, ${diffTotal(diff)} change${diffTotal(diff) === 1 ? '' : 's'}. Register snapshot ${diff.previousSnapshot ?? 'date unknown'} then, ${diff.currentSnapshot ?? 'date unknown'} now.`
          : 'Each finished run is compared with the one before it.'}
      >
        <div className="space-y-8">
          {!saved ? (
            <Callout data-testid="run-not-saved" title="This run was not saved">
              The browser refused to store it, so the next run cannot be compared with this one.
            </Callout>
          ) : null}
          {!diff ? (
            <p data-testid="run-saved" className="text-sm">{saved ? 'This run was saved in this browser. Screen the list again later to see what changed.' : 'No earlier run was found to compare with.'}</p>
          ) : (
            <>
              <ChangeGroup testId="diff-new-blocked" title="Newly blocked" count={diff.newlyBlocked.length}><StatusTable changes={diff.newlyBlocked} /></ChangeGroup>
              <ChangeGroup testId="diff-cleared" title="No longer blocked" count={diff.cleared.length}><StatusTable changes={diff.cleared} /></ChangeGroup>
              <ChangeGroup testId="diff-owner-changes" title="Owner changes" count={diff.ownerChanges.length}><OwnerTable changes={diff.ownerChanges} /></ChangeGroup>
              <ChangeGroup testId="diff-new-incomplete" title="Newly INCOMPLETE" count={diff.newlyIncomplete.length}><StatusTable changes={diff.newlyIncomplete} /></ChangeGroup>
              <p className="text-sm text-muted-foreground">A company that stops being blocked but is INCOMPLETE reads "not blocked, INCOMPLETE". The ownership record behind it stops early, so it is not cleared.</p>
            </>
          )}
        </div>
      </Section>
    </div>
  );
}
