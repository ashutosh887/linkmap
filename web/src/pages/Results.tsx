import { Link } from 'react-router-dom';
import { Seo } from '@/components/Seo';
import { ROUTES } from '@/lib/routes';
import { PageHeader } from '@/components/PageHeader';
import { CheckIcon, ChevronDownIcon, CopyIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { repoFile } from '@/components/SourceLine';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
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

const pathLink = 'inline-flex min-h-11 items-center font-mono text-xs text-foreground [overflow-wrap:anywhere] underline-offset-2 hover:underline';
const navLink = 'inline-flex min-h-11 items-center gap-2 border-b-2 border-transparent px-3 text-sm text-muted-foreground hover:text-foreground';

function RerunButton({ result }: { result: Result }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const command = rerunCommand(result);
  const copy = async () => {
    await navigator.clipboard.writeText(command);
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <Tooltip>
      <TooltipTrigger render={<Button type="button" variant="ghost" size="icon" aria-label={`Copy re-run command for ${result.source.script}`} onClick={() => void copy()} />}>
        {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
      </TooltipTrigger>
      <TooltipContent className="max-w-sm font-mono break-all">{copied ? 'Copied' : command}</TooltipContent>
    </Tooltip>
  );
}

function Evidence({ result }: { result: Result }) {
  return (
    <Collapsible className="mt-1 lg:hidden">
      <CollapsibleTrigger className="group/evidence inline-flex min-h-11 items-center gap-1 rounded-md text-sm text-muted-foreground hover:text-foreground">
        Evidence <ChevronDownIcon aria-hidden className="size-4 transition-transform group-data-[panel-open]/evidence:rotate-180" />
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="flex flex-col text-xs text-muted-foreground">
          <span>Script <a href={repoFile(result.source.script)} className={pathLink}>{shortPath(result.source.script)}</a></span>
          <span>Output <a href={repoFile(result.source.file)} className={pathLink}>{shortPath(result.source.file)}</a></span>
          <span className="-ml-2"><RerunButton result={result} /></span>
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function ResultsTable({ group, rows }: { group: (typeof GROUPS)[number]; rows: Result[] }) {
  return (
    <section id={group.id} aria-labelledby={`${group.id}-title`} className="scroll-mt-24">
      <h2 id={`${group.id}-title`} className="font-heading text-2xl font-bold sm:text-3xl">{group.title}</h2>
      <Card className="mt-4 py-0">
        <Table className="lg:table-fixed">
          <colgroup>
            <col className="w-28 sm:w-48 lg:w-56" />
            <col />
            <col className="max-lg:hidden lg:w-[12rem]" />
            <col className="max-lg:hidden lg:w-[12.5rem]" />
            <col className="max-lg:hidden lg:w-16" />
          </colgroup>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead scope="col" className="px-3 font-medium text-muted-foreground">Number</TableHead>
              <TableHead scope="col" className="px-3 font-medium text-muted-foreground">Claim</TableHead>
              <TableHead scope="col" className="px-3 font-medium text-muted-foreground max-lg:hidden">Script</TableHead>
              <TableHead scope="col" className="px-3 font-medium text-muted-foreground max-lg:hidden">Output file</TableHead>
              <TableHead scope="col" className="px-3 font-medium text-muted-foreground max-lg:hidden">Re-run</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((result) => (
              <TableRow key={result.id} data-testid="result" className="align-top">
                <TableCell className="num px-3 py-4 align-top text-base font-semibold leading-tight whitespace-nowrap text-foreground sm:text-2xl">{result.value}</TableCell>
                <TableCell className="px-3 py-4 align-top whitespace-normal">
                  <p className="font-medium">{result.label}</p>
                  <p className="mt-1 max-w-prose text-sm leading-relaxed text-muted-foreground max-lg:hidden">{result.detail}</p>
                  <Evidence result={result} />
                </TableCell>
                <TableCell className="px-3 py-1 align-top whitespace-normal max-lg:hidden lg:pt-3">
                  <a href={repoFile(result.source.script)} className={pathLink}>{shortPath(result.source.script)}</a>
                </TableCell>
                <TableCell className="px-3 py-1 align-top whitespace-normal max-lg:hidden lg:pt-3">
                  <a href={repoFile(result.source.file)} className={pathLink}>{shortPath(result.source.file)}</a>
                </TableCell>
                <TableCell className="px-1 py-1 align-top whitespace-normal max-lg:hidden lg:pt-1.5">
                  <RerunButton result={result} />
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
        <p>Each number is printed by a script in the repository, and its output is committed under <code className="font-mono text-[0.9em]">results/</code>.</p>
      </PageHeader>
      <div className="mx-auto max-w-6xl space-y-14 px-4 pb-10 sm:px-6">
        <p className="max-w-prose pt-6 text-sm leading-relaxed text-muted-foreground">The copy button gives a re-run command. It runs the script, then fails if the committed output changed. Timings differ by machine.</p>
        <nav aria-label="Result groups" className="sticky top-16 z-20 -mt-6 border-b border-border bg-background/90 backdrop-blur-md">
          <ul className="flex gap-1 overflow-x-auto">
            {GROUPS.map((group) => (
              <li key={group.id} className="shrink-0">
                <a href={`#${group.id}`} className={navLink}>
                  {group.title} <span className="num text-xs text-muted-foreground">{results.filter((result) => result.group === group.id).length}</span>
                </a>
              </li>
            ))}
            <li className="shrink-0"><a href="#limits" className={navLink}>Limits <span className="num text-xs text-muted-foreground">{limits.length}</span></a></li>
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
            <Table className="lg:table-fixed">
              <colgroup>
                <col className="w-40 lg:w-[16rem]" />
                <col />
                <col className="max-lg:hidden lg:w-[14rem]" />
              </colgroup>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead scope="col" className="px-3 font-medium text-muted-foreground">Limit</TableHead>
                  <TableHead scope="col" className="px-3 font-medium text-muted-foreground">What it means</TableHead>
                  <TableHead scope="col" className="px-3 font-medium text-muted-foreground max-lg:hidden">Evidence</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {limits.map((limit) => (
                  <TableRow key={limit.title} className="align-top">
                    <TableCell className="px-3 py-3 align-top font-medium whitespace-normal">{limit.title}</TableCell>
                    <TableCell className="px-3 py-3 align-top text-sm leading-relaxed whitespace-normal text-muted-foreground">
                      {limit.body}
                      {limit.source ? <a href={repoFile(limit.source)} className={`${pathLink} lg:hidden`}>{shortPath(limit.source)}</a> : null}
                    </TableCell>
                    <TableCell className="px-3 py-1 align-top whitespace-normal max-lg:hidden lg:pt-2">
                      {limit.source ? <a href={repoFile(limit.source)} className={pathLink}>{shortPath(limit.source)}</a> : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </section>

        <p className="max-w-prose text-sm text-muted-foreground">
          {site.disclaimer} A person matched to a list is a lead or a match to review, never an identity. The method is in <Link to="/how-it-works" className="inline-flex min-h-11 items-center text-foreground underline underline-offset-4">how it works</Link>.
        </p>
      </div>
    </>
  );
}
