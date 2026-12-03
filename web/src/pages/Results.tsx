import { Link } from 'react-router-dom';
import { Seo } from '@/components/Seo';
import { ROUTES } from '@/lib/routes';
import { PageHeader } from '@/components/PageHeader';
import { CopyButton } from '@/components/CopyButton';
import { repoFile } from '@/components/SourceLine';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { limits, results, site, type Result, type ResultGroup } from '@/content';

const GROUPS: { id: ResultGroup; title: string }[] = [
  { id: 'headline', title: 'What it finds' },
  { id: 'coverage', title: 'How far it reaches' },
  { id: 'performance', title: 'How fast it answers' },
  { id: 'parity', title: 'Whether the page agrees with the CLI' },
];

const runnerFor = (script: string) => (script.endsWith('.mjs') ? 'node' : script.endsWith('.sh') ? 'bash' : 'python');
const rerunCommand = (result: Result) => `${runnerFor(result.source.script)} ${result.source.script} && git diff --exit-code ${result.source.file}`;
const shortPath = (path: string) => path.replace(/^(scripts|results)\//, '');

const pathLink = 'inline-flex min-h-11 items-center font-mono text-xs break-all text-primary underline underline-offset-2';
const cellLabel = 'max-lg:before:mr-2 max-lg:before:text-xs max-lg:before:text-muted-foreground max-lg:before:content-[attr(data-label)]';

function ResultsTable({ group, rows }: { group: (typeof GROUPS)[number]; rows: Result[] }) {
  return (
    <section id={group.id} aria-labelledby={`${group.id}-title`} className="scroll-mt-24">
      <h2 id={`${group.id}-title`} className="font-heading text-2xl font-bold sm:text-3xl">{group.title}</h2>
      <Card className="mt-4 py-0">
        <Table className="max-lg:block max-lg:[&_tbody]:block max-lg:[&_thead]:sr-only lg:table-fixed">
          <colgroup>
            <col className="lg:w-[10.5rem]" />
            <col />
            <col className="lg:w-[12rem]" />
            <col className="lg:w-[12.5rem]" />
            <col className="lg:w-[7.5rem]" />
          </colgroup>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead scope="col" className="px-3 font-medium text-muted-foreground">Number</TableHead>
              <TableHead scope="col" className="px-3 font-medium text-muted-foreground">Claim</TableHead>
              <TableHead scope="col" className="px-3 font-medium text-muted-foreground">Script</TableHead>
              <TableHead scope="col" className="px-3 font-medium text-muted-foreground">Output file</TableHead>
              <TableHead scope="col" className="px-3 font-medium text-muted-foreground">Re-run</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((result) => (
              <TableRow key={result.id} data-testid="result" className="align-top max-lg:block max-lg:px-3 max-lg:py-4">
                <TableCell className="num px-3 py-4 align-top font-heading text-3xl leading-tight font-bold text-primary whitespace-normal max-lg:block max-lg:py-0">{result.value}</TableCell>
                <TableCell className="px-3 py-4 align-top whitespace-normal max-lg:block max-lg:py-1">
                  <p className="font-medium">{result.label}</p>
                  <p className="mt-1 max-w-prose text-sm leading-relaxed text-muted-foreground">{result.detail}</p>
                </TableCell>
                <TableCell data-label="Script" className={`px-3 py-1 align-top whitespace-normal max-lg:block max-lg:py-0 lg:pt-3 ${cellLabel}`}>
                  <a href={repoFile(result.source.script)} className={pathLink}>{shortPath(result.source.script)}</a>
                </TableCell>
                <TableCell data-label="Output" className={`px-3 py-1 align-top whitespace-normal max-lg:block max-lg:py-0 lg:pt-3 ${cellLabel}`}>
                  <a href={repoFile(result.source.file)} className={pathLink}>{shortPath(result.source.file)}</a>
                </TableCell>
                <TableCell className="px-3 py-1.5 align-top whitespace-normal max-lg:block lg:pt-2.5">
                  <CopyButton text={rerunCommand(result)} label={`re-run command for ${result.source.script}`}>Copy</CopyButton>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </section>
  );
}

export default function Results() {
  return (
    <>
      <Seo route={ROUTES.results} />
      <PageHeader title="Results">
        <p>Each number is printed by a script in the repository, and its output is committed under <code className="font-mono text-[0.9em]">results/</code>. Copy a re-run command: it runs the script, then fails if the committed output changed. Timings differ by machine.</p>
      </PageHeader>
      <div className="mx-auto max-w-6xl space-y-14 px-4 pb-10 sm:px-6">
        <nav aria-label="Result groups" className="-mx-4 sticky top-16 z-20 border-b border-border bg-background/80 px-4 backdrop-blur-md sm:-mx-6 sm:px-6">
          <ul className="flex gap-1 overflow-x-auto py-1">
            {GROUPS.map((group) => (
              <li key={group.id} className="shrink-0">
                <a href={`#${group.id}`} className={cn(buttonVariants({ variant: 'ghost' }), 'gap-2 px-3 text-muted-foreground')}>
                  {group.title} <Badge variant="secondary" className="num">{results.filter((result) => result.group === group.id).length}</Badge>
                </a>
              </li>
            ))}
            <li className="shrink-0"><a href="#limits" className={cn(buttonVariants({ variant: 'ghost' }), 'gap-2 px-3 text-muted-foreground')}>Limits <Badge variant="secondary" className="num">{limits.length}</Badge></a></li>
          </ul>
        </nav>

        {GROUPS.map((group) => {
          const rows = results.filter((result) => result.group === group.id);
          return rows.length ? <ResultsTable key={group.id} group={group} rows={rows} /> : null;
        })}

        <section id="limits" aria-labelledby="limits-title" className="scroll-mt-24">
          <h2 id="limits-title" className="font-heading text-2xl font-bold sm:text-3xl">Limits</h2>
          <p className="mt-1 text-muted-foreground">What the numbers above do not show.</p>
          <Card className="mt-4 py-0">
            <Table className="max-lg:block max-lg:[&_tbody]:block max-lg:[&_thead]:sr-only lg:table-fixed">
              <colgroup>
                <col className="lg:w-[16rem]" />
                <col />
                <col className="lg:w-[14rem]" />
              </colgroup>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead scope="col" className="px-3 font-medium text-muted-foreground">Limit</TableHead>
                  <TableHead scope="col" className="px-3 font-medium text-muted-foreground">What it means</TableHead>
                  <TableHead scope="col" className="px-3 font-medium text-muted-foreground">Evidence</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {limits.map((limit) => (
                  <TableRow key={limit.title} className="align-top max-lg:block max-lg:px-3 max-lg:py-3">
                    <TableCell className="px-3 py-3 align-top font-medium whitespace-normal max-lg:block max-lg:py-0">{limit.title}</TableCell>
                    <TableCell className="px-3 py-3 align-top text-sm leading-relaxed whitespace-normal text-muted-foreground max-lg:block max-lg:py-1">{limit.body}</TableCell>
                    <TableCell className="px-3 py-1 align-top whitespace-normal max-lg:block max-lg:py-0 lg:pt-2">
                      {limit.source ? <a href={repoFile(limit.source)} className={pathLink}>{shortPath(limit.source)}</a> : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </section>

        <p className="max-w-prose text-sm text-muted-foreground">
          {site.disclaimer} Person-to-list matches are leads, never identities. The method is in <Link to="/how-it-works" className="inline-flex min-h-11 items-center text-primary underline underline-offset-4">how it works</Link>.
        </p>
      </div>
    </>
  );
}
