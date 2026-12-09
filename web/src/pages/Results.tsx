import { Link } from 'react-router-dom';
import { Seo } from '@/components/Seo';
import { ROUTES } from '@/lib/routes';
import { PageHeader } from '@/components/PageHeader';
import { Section } from '@/components/Section';
import { CheckIcon, ChevronDownIcon, CopyIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Cite, repoFile } from '@/components/SourceLine';
import { Button, buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { limits, results, type Result, type ResultGroup } from '@/content';

const GROUPS: { id: ResultGroup; title: string }[] = [
  { id: 'headline', title: 'What it finds' },
  { id: 'coverage', title: 'How far it reaches' },
  { id: 'performance', title: 'How fast it answers' },
  { id: 'parity', title: 'Whether the page agrees with the CLI' },
];

const runnerFor = (script: string) => (script.endsWith('.mjs') ? 'node' : script.endsWith('.sh') ? 'bash' : 'python');
const rerunCommand = (result: Result) => `${runnerFor(result.source.script)} ${result.source.script} && git diff --exit-code ${result.source.file}`;
const shortPath = (path: string) => path.replace(/^(scripts|results)\//, '');

const pathLink = 'link inline-flex min-h-11 items-center text-sm text-muted-foreground [overflow-wrap:anywhere] hover:text-foreground';
const navLink = cn(buttonVariants({ variant: 'outline' }), 'gap-2 rounded-full');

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
      <TooltipContent className="max-w-sm break-all">{copied ? 'Copied' : command}</TooltipContent>
    </Tooltip>
  );
}

function Evidence({ result }: { result: Result }) {
  return (
    <div className="lg:hidden">
      <Cite file={result.source.file} label="Output" />
      <Collapsible>
        <CollapsibleTrigger className="group/evidence inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          Detail <ChevronDownIcon aria-hidden className="size-4 transition-transform group-data-[panel-open]/evidence:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <p className="text-sm leading-relaxed text-muted-foreground">{result.detail}</p>
          <div className="flex flex-wrap items-center gap-x-3">
            <Cite file={result.source.script} label="Script" />
            <RerunButton result={result} />
          </div>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}

function ResultsTable({ group, rows }: { group: (typeof GROUPS)[number]; rows: Result[] }) {
  return (
    <Section id={group.id} title={group.title}>
      <div className="overflow-hidden rounded-xl border">
      <Table className="lg:table-fixed">
        <colgroup>
          <col className="w-28 sm:w-44 lg:w-52" />
          <col />
          <col className="max-lg:hidden lg:w-[16rem]" />
          <col className="max-lg:hidden lg:w-14" />
        </colgroup>
        <TableHeader className="bg-muted/50">
          <TableRow className="hover:bg-transparent">
            <TableHead scope="col" className="px-4">Number</TableHead>
            <TableHead scope="col" className="px-3">Claim</TableHead>
            <TableHead scope="col" className="px-3 max-lg:hidden">Source</TableHead>
            <TableHead scope="col" className="px-1 max-lg:hidden"><span className="sr-only">Copy the re-run command</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((result) => (
            <TableRow key={result.id} id={`result-${result.id}`} data-testid="result" className="scroll-mt-24 align-top hover:bg-transparent">
              <TableCell className="num px-4 py-4 align-top text-base leading-tight font-semibold tracking-tight text-foreground sm:text-xl">{result.value}</TableCell>
              <TableCell className="px-3 py-4 align-top whitespace-normal">
                <p className="font-medium">{result.label}</p>
                <p className="mt-1 max-w-prose text-sm leading-relaxed text-muted-foreground max-lg:hidden">{result.detail}</p>
                <Evidence result={result} />
              </TableCell>
              <TableCell className="px-3 py-3 align-top whitespace-normal max-lg:hidden">
                <Cite file={result.source.file} label="Output" className="block" />
                <Cite file={result.source.script} label="Script" className="block" />
              </TableCell>
              <TableCell className="px-1 py-1.5 align-top max-lg:hidden">
                <RerunButton result={result} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      </div>
    </Section>
  );
}

export default function Results() {
  return (
    <>
      <Seo route={ROUTES.results} />
      <PageHeader
        title="Results"
        actions={(
          <nav aria-label="Result groups" className="flex flex-wrap gap-2 text-sm">
            {GROUPS.map((group) => (
              <a key={group.id} href={`#${group.id}`} className={navLink}>
                {group.title} <span className="num text-muted-foreground">{results.filter((result) => result.group === group.id).length}</span>
              </a>
            ))}
            <a href="#limits" className={navLink}>Limits <span className="num text-muted-foreground">{limits.length}</span></a>
          </nav>
        )}
      >
        <p>Each number LinkMap claims sits beside the script that prints it and the output file in the repository. The copy button gives you a command that re-runs the script and fails if the output has changed.</p>
      </PageHeader>
      <div className="pt-4">
        {GROUPS.map((group) => {
          const rows = results.filter((result) => result.group === group.id);
          return rows.length ? <ResultsTable key={group.id} group={group} rows={rows} /> : null;
        })}

        <Section id="limits" title="Limits" lede="These are the things the numbers above do not show. Timings differ from one machine to the next.">
            <div className="overflow-hidden rounded-xl border">
            <Table className="lg:table-fixed">
              <colgroup>
                <col className="w-40 lg:w-[16rem]" />
                <col />
                <col className="max-lg:hidden lg:w-[14rem]" />
              </colgroup>
              <TableHeader className="bg-muted/50">
                <TableRow className="hover:bg-transparent">
                  <TableHead scope="col" className="px-4">Limit</TableHead>
                  <TableHead scope="col" className="px-3">What it means</TableHead>
                  <TableHead scope="col" className="px-3 max-lg:hidden">Evidence</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {limits.map((limit) => (
                  <TableRow key={limit.title} className="align-top hover:bg-transparent">
                    <TableCell className="px-4 py-3 align-top font-medium whitespace-normal">{limit.title}</TableCell>
                    <TableCell className="px-3 py-3 align-top leading-relaxed whitespace-normal text-muted-foreground">
                      {limit.body}
                      {limit.source ? <Cite file={limit.source} className="block lg:hidden" /> : null}
                    </TableCell>
                    <TableCell className="px-3 py-1 align-top whitespace-normal max-lg:hidden lg:pt-2">
                      {limit.source ? <a href={repoFile(limit.source)} className={pathLink}>{shortPath(limit.source)}</a> : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            </div>
          <p className="mt-6 max-w-prose text-sm text-muted-foreground">
            A person matched to a list by name is a lead for an analyst to review, never an identity. The matching rule is on <Link to="/how-it-works" className="link inline-flex min-h-11 items-center">how it works</Link>.
          </p>
        </Section>
      </div>
    </>
  );
}
