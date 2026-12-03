import { Link } from 'react-router-dom';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Stamp, type StampTone } from '@/components/Stamp';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { describeMove, describeOwner, diffTotal, type OwnerChange, type RunDiff, type StatusChange } from './memory';

export interface MemoryOutcome {
  diff: RunDiff | null;
  saved: boolean;
}

const toneOf = (status: string): StampTone => (status.startsWith('blocked') ? 'blocked' : status.includes('INCOMPLETE') ? 'possible' : 'neutral');

const CompanyCell = ({ number, name }: { number: string; name: string | null }) => (
  <TableCell className="min-w-28 whitespace-normal">
    <Link to={`/screen/${number}`} className="inline-flex min-h-11 items-center font-mono text-primary underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">{number}</Link>
    <span className="block text-muted-foreground">{name ?? 'Name not in the snapshot'}</span>
  </TableCell>
);

const Section = ({ testId, title, count, children }: { testId: string; title: string; count: number; children: React.ReactNode }) => (
  <section data-testid={testId} data-count={count} aria-label={title} className="space-y-2">
    <h3 className="flex items-center gap-2 text-base font-semibold">
      {title}
      <Badge variant="secondary" className="num">{count}</Badge>
    </h3>
    {count ? children : <p className="text-sm text-muted-foreground">None.</p>}
  </section>
);

const StatusTable = ({ changes }: { changes: StatusChange[] }) => (
  <div className="rounded-lg border">
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="whitespace-normal">Company</TableHead>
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
  <div className="rounded-lg border">
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className="whitespace-normal">Company</TableHead>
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
    <Card id="portfolio-changes" data-testid="run-changes" aria-labelledby="portfolio-changes-title">
      <CardHeader>
        <CardTitle><h2 id="portfolio-changes-title" className="text-xl">Changes since the last run</h2></CardTitle>
        <CardDescription>
          {diff
            ? `Compared with the run on ${date}. ${diff.compared} companies in both runs, ${diff.newToList} new to the list, ${diffTotal(diff)} change${diffTotal(diff) === 1 ? '' : 's'}. Register snapshot ${diff.previousSnapshot ?? 'date unknown'} then, ${diff.currentSnapshot ?? 'date unknown'} now.`
            : 'Each finished run is compared with the one before it.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {!saved ? (
          <Alert data-testid="run-not-saved">
            <AlertTitle>This run was not saved</AlertTitle>
            <AlertDescription>The browser refused to store it, so the next run cannot be compared with this one.</AlertDescription>
          </Alert>
        ) : null}
        {!diff ? (
          <p data-testid="run-saved" className="text-sm">{saved ? 'This run was saved in this browser. Screen the list again later to see what changed.' : 'No earlier run was found to compare with.'}</p>
        ) : (
          <>
            <Section testId="diff-new-blocked" title="New blocked" count={diff.newlyBlocked.length}><StatusTable changes={diff.newlyBlocked} /></Section>
            <Section testId="diff-cleared" title="No longer blocked" count={diff.cleared.length}><StatusTable changes={diff.cleared} /></Section>
            <Section testId="diff-owner-changes" title="Owner changes" count={diff.ownerChanges.length}><OwnerTable changes={diff.ownerChanges} /></Section>
            <Section testId="diff-new-incomplete" title="Newly INCOMPLETE" count={diff.newlyIncomplete.length}><StatusTable changes={diff.newlyIncomplete} /></Section>
            <p className="text-sm text-muted-foreground">A company that stops being blocked but is INCOMPLETE reads "not blocked, INCOMPLETE". The ownership record behind it stops early, so it is not cleared.</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
