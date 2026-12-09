import { Link } from 'react-router-dom';
import { ArrowRightIcon } from 'lucide-react';
import { CodeBlock } from '@/components/CodeBlock';
import { PageHeader } from '@/components/PageHeader';
import { Section } from '@/components/Section';
import { Seo } from '@/components/Seo';
import { repoFile } from '@/components/SourceLine';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DEMO_COMPANY, rubric, walkthrough, type Evidence } from '@/content/judges';
import { ROUTES } from '@/lib/routes';
import { cn } from '@/lib/utils';

const evidenceLink = 'link inline-flex min-h-11 max-w-full items-center gap-1 text-sm text-muted-foreground hover:text-foreground';

function EvidenceLink({ evidence }: { evidence: Evidence }) {
  if (evidence.kind === 'file') {
    return (
      <a href={repoFile(evidence.file)} className={evidenceLink}>
        <span className="shrink-0 text-muted-foreground/80">File</span> <span className="min-w-0 font-mono text-[0.8125rem] [overflow-wrap:anywhere]">{evidence.file}</span>
      </a>
    );
  }
  if (evidence.kind === 'page') {
    return (
      <Link to={evidence.to} className={evidenceLink}>
        <span className="shrink-0 text-muted-foreground/80">Page</span> {evidence.label} <ArrowRightIcon aria-hidden className="size-3.5 shrink-0" />
      </Link>
    );
  }
  return <CodeBlock code={evidence.command} label="command" className="my-2" />;
}

function RubricTable() {
  return (
    <div className="overflow-hidden rounded-xl border">
      <Table className="lg:table-fixed">
        <colgroup>
          <col className="max-sm:hidden sm:w-44 lg:w-52" />
          <col />
          <col className="max-lg:hidden lg:w-[22rem]" />
        </colgroup>
        <TableHeader className="bg-muted/50">
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col" className="px-4 max-sm:hidden">Criterion</TableHead>
            <TableHead scope="col" className="px-4 sm:px-3">What LinkMap offers, with its evidence</TableHead>
            <TableHead scope="col" className="px-3 max-lg:hidden">One thing to run</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rubric.map((line) => (
            <TableRow key={line.id} id={`rubric-${line.id}`} data-testid="rubric-line" className="align-top hover:bg-transparent">
              <TableCell className="px-4 py-4 align-top whitespace-normal max-sm:hidden">
                <p className="font-semibold leading-snug">{line.criterion}</p>
                <Badge variant="secondary" className="num mt-2 h-6 px-2.5">{line.points} points</Badge>
              </TableCell>
              <TableCell className="px-4 py-4 align-top whitespace-normal sm:px-3">
                <div className="mb-3 flex flex-wrap items-center gap-2 sm:hidden">
                  <p className="font-semibold leading-snug">{line.criterion}</p>
                  <Badge variant="secondary" className="num h-6 px-2.5">{line.points} points</Badge>
                </div>
                <ul className="space-y-3">
                  {line.claims.map((claim) => (
                    <li key={claim.text} data-testid="rubric-claim">
                      <p className="max-w-prose leading-relaxed">{claim.text}</p>
                      <EvidenceLink evidence={claim.evidence} />
                    </li>
                  ))}
                </ul>
                <div className="mt-4 lg:hidden">
                  <p className="text-sm font-medium text-muted-foreground">One thing to run</p>
                  <CodeBlock code={line.run} label={`command for ${line.criterion}`} className="mt-2" />
                </div>
              </TableCell>
              <TableCell className="px-3 py-4 align-top whitespace-normal max-lg:hidden">
                <CodeBlock code={line.run} label={`command for ${line.criterion}`} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function Walkthrough() {
  const total = walkthrough.reduce((sum, step) => sum + step.seconds, 0);
  return (
    <>
      <ol className="divide-y rounded-xl border">
        {walkthrough.map((step, index) => (
          <li key={step.title} data-testid="walk-step" className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-4 p-4 sm:grid-cols-[6rem_minmax(0,1fr)] sm:p-5">
            <div>
              <p className="num text-lg font-semibold tracking-tight">{step.start}</p>
              <p className="num text-sm text-muted-foreground">{step.seconds} s</p>
            </div>
            <div className="min-w-0">
              <h3 className="font-semibold">
                <span className="num text-muted-foreground">{index + 1}.</span> {step.title}
              </h3>
              <p className="mt-1 max-w-prose leading-relaxed text-muted-foreground">{step.body}</p>
              <EvidenceLink evidence={step.evidence} />
            </div>
          </li>
        ))}
      </ol>
      <p className="num mt-4 text-sm text-muted-foreground">{walkthrough.length} steps, {total} s in all.</p>
    </>
  );
}

export default function Judges() {
  return (
    <>
      <Seo route={ROUTES.judges} />
      <PageHeader
        title="For judges"
        actions={(
          <>
            <Link to={`/screen/${DEMO_COMPANY}`} className={cn(buttonVariants(), 'min-h-11 px-4')}>Open the blocked memo</Link>
            <a href="#walkthrough" className={cn(buttonVariants({ variant: 'outline' }), 'min-h-11 px-4')}>Walk through one memo</a>
          </>
        )}
      >
        <p>This page takes each line of the judging rubric and shows what LinkMap offers for it, with the file, page or command that proves it. Every number here comes from a results file in the repository.</p>
      </PageHeader>
      <div className="pt-4">
        <Section id="rubric" title="The rubric, line by line" lede="File links open the committed output on GitHub. Commands run from a clone of the repository with Relate installed.">
          <RubricTable />
        </Section>
        <Section id="walkthrough" title="A walkthrough of one blocked memo" lede="It runs on the live site with nothing to install. Start the clock when you open the first link.">
          <Walkthrough />
        </Section>
      </div>
    </>
  );
}
