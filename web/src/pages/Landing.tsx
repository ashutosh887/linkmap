import { TourLink } from '@/tour/TourLauncher';
import { Seo } from '@/components/Seo';
import { ROUTES } from '@/lib/routes';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronRightIcon, SearchIcon } from 'lucide-react';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CodeBlock } from '@/components/CodeBlock';
import { HeroDossier } from '@/components/HeroDossier';
import { repoFile } from '@/components/SourceLine';
import { TryItTabs } from '@/components/TryItTabs';
import { dataSources, examples, features, hero, problems, site } from '@/content';

const SECTION = 'mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16';

function HeroSearch() {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = text.trim();
    navigate(trimmed ? `/screen?q=${encodeURIComponent(trimmed)}` : '/screen');
  };
  return (
    <div>
      <form onSubmit={submit} role="search">
        <label htmlFor="hero-query" className="sr-only">{hero.searchLabel}</label>
        <InputGroup className="h-12 rounded-lg bg-card">
          <InputGroupAddon>
            <SearchIcon aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            id="hero-query"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={hero.searchPlaceholder}
            autoComplete="off"
            className="md:text-base"
          />
          <InputGroupAddon align="inline-end">
            <InputGroupButton type="submit" variant="default" size="sm" className="h-9 px-4">Screen</InputGroupButton>
          </InputGroupAddon>
        </InputGroup>
      </form>
      <p className="mt-6 text-sm font-medium">{hero.examplesLead}</p>
      <ul className="mt-1">
        {examples.slice(0, 3).map((example) => (
          <li key={example.number}>
            <Link to={`/screen/${example.number}`} className="group flex min-h-11 items-baseline justify-between gap-4 rounded-md px-2 -mx-2 py-2.5 text-sm hover:bg-muted">
              <span className="font-medium">{example.name}<span className="ml-2 font-normal text-muted-foreground">{example.chip}</span></span>
              <span className="num shrink-0 font-mono text-sm text-muted-foreground">{example.number}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SectionHead({ id, title, aside }: { id: string; title: string; aside?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
      <h2 id={id} className="font-heading text-2xl font-semibold sm:text-[1.75rem]">{title}</h2>
      {aside}
    </div>
  );
}

export default function Landing() {
  const around = features.filter((feature) => feature.around);
  return (
    <>
      <Seo route={ROUTES.home} />
      <section>
        <div className="mx-auto grid max-w-6xl gap-12 px-4 py-12 sm:px-6 sm:py-20 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
          <div className="lg:pt-4">
            <h1 className="display max-w-[14ch] text-4xl sm:text-5xl lg:text-6xl">Who really owns this company, and do sanctions reach it?</h1>
            <p className="prose-measure mt-6 text-base text-muted-foreground sm:text-xl">LinkMap follows the Companies House register up through chains of owners, then applies the US 50% rule and the UK owned-or-controlled test to the same graph. Every line of the memo is a Cypher query you can run again.</p>
            <div className="mt-8 max-w-xl">
              <HeroSearch />
            </div>
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              <TourLink className="h-11 px-4 text-sm" />
              <Link to={hero.secondary.to} className="link inline-flex min-h-11 items-center font-medium">{hero.secondary.label}</Link>
              <a href={site.repoUrl} className="link inline-flex min-h-11 items-center font-medium">Read the source</a>
            </div>
          </div>
          <HeroDossier />
        </div>
      </section>

      <section aria-labelledby="problem" className={SECTION}>
        <SectionHead
          id="problem"
          title="What a register page does not show"
          aside={<Link to="/results" className="link inline-flex min-h-11 items-center text-sm font-medium">Every result and its script</Link>}
        />
        <p className="mt-2 text-muted-foreground">Measured on the 1 December 2026 register.</p>
        <div className="mt-6 overflow-x-auto rounded-lg bg-card ring-1 ring-foreground/10">
          <Table className="min-w-[40rem]">
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Finding</TableHead>
                <TableHead>Result</TableHead>
                <TableHead className="pr-4">Script and output</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {problems.map((problem) => (
                <TableRow key={problem.title} className="align-top">
                  <TableCell className="whitespace-normal py-4 pl-4 font-medium">{problem.title}</TableCell>
                  <TableCell className="whitespace-normal py-4">
                    <span className="num block font-heading text-[1.75rem] font-semibold">{problem.number.value}</span>
                    <span className="block text-muted-foreground">{problem.number.label}</span>
                  </TableCell>
                  <TableCell className="whitespace-normal py-2 pr-4">
                    <span className="flex flex-col">
                    <a href={repoFile(problem.source.script)} className="path inline-flex min-h-11 items-center">{problem.source.script}</a>
                    <a href={repoFile(problem.source.file)} className="path inline-flex min-h-11 items-center">{problem.source.file}</a>
                    </span>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      </section>

      <section aria-labelledby="cases" className="border-y border-border bg-muted/50">
        <div className={SECTION}>
          <SectionHead id="cases" title="Companies to try" />
          <ul className="mt-6 divide-y divide-border border-y border-border">
            {examples.map((example) => (
              <li key={example.number}>
                <Link to={`/screen/${example.number}`} className="group grid items-center gap-x-8 gap-y-1 px-2 py-4 hover:bg-muted md:grid-cols-[18rem_1fr_1.5rem]">
                  <span className="flex flex-col">
                    <span className="font-heading text-xl font-semibold group-hover:underline decoration-primary/40 underline-offset-4">{example.name}</span>
                    <span className="num font-mono text-sm text-muted-foreground">{example.number}</span>
                    <span className="text-sm font-medium">{example.chip}</span>
                  </span>
                  <span className="text-muted-foreground line-clamp-3">{example.story}</span>
                  <ChevronRightIcon aria-hidden="true" className="hidden size-5 text-muted-foreground md:block" />
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-6 flex flex-wrap items-center gap-x-6 text-sm">
            <p className="font-medium">Also in the tool</p>
            <ul className="flex flex-wrap gap-x-6">
              {around.map((feature) => (
                <li key={feature.id}>
                  <Link to={feature.to ?? '/screen'} className="link inline-flex min-h-11 items-center">{feature.title}</Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section aria-labelledby="try" className={SECTION}>
        <h2 id="try" className="font-heading text-2xl font-semibold sm:text-[1.75rem]">Three ways, in a minute</h2>
        <div className="mt-6 max-w-3xl">
          <TryItTabs />
        </div>
      </section>

      <section aria-labelledby="where" className={`${SECTION} pt-0 sm:pt-0`}>
        <SectionHead id="where" title="Where the database is" />
        <div className="grid gap-8 pt-6 lg:grid-cols-2 lg:gap-12">
          <div className="min-w-0 space-y-4">
            <p className="text-muted-foreground">One file in the repository, opened read-only. Clone it and every line of a memo can be run again.</p>
            <CodeBlock code="relate --database ./linkmap.rl --read-only --mode envelope &quot;MATCH (n) RETURN count(n) AS n&quot;" label="query" />
            <p className="text-sm text-muted-foreground">In the browser the same engine runs as WebAssembly and loads only the slice of the register that one company needs.</p>
          </div>
          <div className="overflow-hidden rounded-lg bg-card ring-1 ring-foreground/10">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="pl-4">Source</TableHead>
                  <TableHead className="pr-4">Publisher and snapshot</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dataSources.map((source) => (
                  <TableRow key={source.id}>
                    <TableCell className="whitespace-normal pl-4"><a href={source.url} className="link inline-flex min-h-11 items-center font-medium">{source.name}</a></TableCell>
                    <TableCell className="whitespace-normal pr-4 text-muted-foreground">{source.publisher}, {source.snapshot}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      </section>
    </>
  );
}
