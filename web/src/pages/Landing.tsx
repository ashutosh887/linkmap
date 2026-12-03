import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRightIcon, ArrowUpRightIcon, SearchIcon } from 'lucide-react';
import { TourLink } from '@/tour/TourLauncher';
import { Seo } from '@/components/Seo';
import { HeroBackdrop } from '@/components/HeroBackdrop';
import { HeroDossier } from '@/components/HeroDossier';
import { FilterPill, Pill, type PillTone } from '@/components/Pill';
import { repoFile } from '@/components/SourceLine';
import { TryItTabs } from '@/components/TryItTabs';
import { buttonVariants } from '@/components/ui/button';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { examples, faq, hero, site } from '@/content';
import { caseFilters, measuredStrip, steps, surfaces, trustRow } from '@/content/landing';
import { ROUTES } from '@/lib/routes';
import { useReveal } from '@/lib/reveal';
import { cn } from '@/lib/utils';

const WRAP = 'mx-auto max-w-6xl px-4 sm:px-6';
const SECTION = `${WRAP} py-16 sm:py-24`;
const H2 = 'font-heading text-3xl font-semibold tracking-[-0.025em] sm:text-4xl';
const LANDING_FAQ = ['What is LinkMap?', 'Is this legal advice?', 'How is this different from searching a sanctions list?', 'Why do the US and UK tests give different answers?', 'Does the browser send company names to a server?', 'How are people matched to sanctions lists?'];

const CHIP_TONE: Record<string, PillTone> = {
  '02873779': 'blocked',
  '01126618': 'blocked',
  '01544410': 'possible',
  '08539171': 'possible',
};

function SearchBox({ id, label, size = 'lg' }: { id: string; label: string; size?: 'lg' | 'md' }) {
  const navigate = useNavigate();
  const [text, setText] = useState('');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = text.trim();
    navigate(trimmed ? `/screen?q=${encodeURIComponent(trimmed)}` : '/screen');
  };
  return (
    <form onSubmit={submit} role="search" aria-label={label}>
      <label htmlFor={id} className="sr-only">{hero.searchLabel}</label>
      <InputGroup className={cn('shadow-soft rounded-xl bg-card', size === 'lg' ? 'h-14' : 'h-12')}>
        <InputGroupAddon>
          <SearchIcon aria-hidden="true" />
        </InputGroupAddon>
        <InputGroupInput id={id} value={text} onChange={(event) => setText(event.target.value)} placeholder="Company name or number, e.g. 02873779" autoComplete="off" className="md:text-base" />
        <InputGroupAddon align="inline-end">
          <InputGroupButton type="submit" variant="default" size="sm" className="h-11 rounded-lg px-5">Screen</InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}

function Kicker({ children }: { children: ReactNode }) {
  return <p className="mb-3 text-sm font-medium text-primary">{children}</p>;
}

function Hero() {
  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden border-b border-border">
      <HeroBackdrop />
      <div className={`${WRAP} grid gap-14 pt-14 pb-16 sm:pt-20 lg:grid-cols-[1.08fr_0.92fr] lg:gap-16 lg:pt-24 lg:pb-24`}>
        <div>
          <a href="https://relate.devpost.com" className="enter inline-flex min-h-11 items-center">
            <Pill tone="brand" dot>Relate by Neo4j Hackathon entry</Pill>
          </a>
          <h1 id="hero-title" className="enter display mt-5 max-w-[15ch] text-[2.6rem] tracking-[-0.035em] sm:text-6xl lg:text-[4.1rem]" style={{ animationDelay: '60ms' }}>
            {hero.title}
          </h1>
          <p className="enter prose-measure mt-6 text-lg text-muted-foreground sm:text-xl" style={{ animationDelay: '120ms' }}>
            {hero.lede}
          </p>
          <div className="enter mt-8 max-w-xl" style={{ animationDelay: '180ms' }}>
            <SearchBox id="hero-query" label="Screen a company" />
            <p className="mt-5 text-sm text-muted-foreground">{hero.examplesLead}</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {examples.slice(0, 4).map((example) => (
                <li key={example.number}>
                  <Link to={`/screen/${example.number}`} className="inline-flex min-h-11 items-center rounded-full border border-border bg-card px-4 text-sm font-medium transition-colors hover:border-foreground/40">
                    {example.chip}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="enter mt-8 flex flex-wrap items-center gap-3" style={{ animationDelay: '240ms' }}>
            <TourLink className="h-12 rounded-xl" />
            <Link to="/how-it-works" className="group inline-flex min-h-11 items-center gap-1.5 px-2 text-sm font-medium">
              How it works
              <ArrowRightIcon aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
        </div>
        <HeroDossier />
      </div>
    </section>
  );
}

function TrustRow() {
  return (
    <section aria-labelledby="sources-title" className="border-b border-border bg-card">
      <div className={`${WRAP} py-8`}>
        <h2 id="sources-title" className="text-center text-sm font-medium text-muted-foreground">Built on public registers and open tools</h2>
        <ul className="mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">
          {trustRow.map((item) => (
            <li key={item.name} className="text-center">
              <a href={item.url} className="inline-flex min-h-11 flex-col items-center justify-center rounded-md px-2 text-foreground/80 transition-colors hover:text-foreground">
                <span className="font-heading text-lg font-semibold tracking-[-0.02em]">{item.name}</span>
                <span className="text-xs text-muted-foreground">{item.detail}</span>
              </a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function Numbers() {
  return (
    <section aria-labelledby="numbers-title" className={SECTION}>
      <div className="reveal flex flex-wrap items-end justify-between gap-4">
        <div>
          <Kicker>Measured on the 1 December 2026 register</Kicker>
          <h2 id="numbers-title" className={`${H2} max-w-[22ch]`}>What a register page and a list lookup miss</h2>
        </div>
        <Link to="/results" className="group inline-flex min-h-11 items-center gap-1.5 text-sm font-medium">
          Every result with its script
          <ArrowRightIcon aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
      <dl className="mt-10 grid overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-4" style={{ gap: '1px' }}>
        {measuredStrip.map((item, index) => (
          <div key={item.file} className="reveal flex flex-col bg-card p-6" style={{ transitionDelay: `${index * 80}ms` }}>
            <dt className="order-2 mt-3 text-sm text-muted-foreground">{item.label}</dt>
            <dd className="num order-1 font-heading text-4xl font-semibold tracking-[-0.03em]">{item.value}</dd>
            <dd className="order-3 mt-auto pt-4">
              <a href={repoFile(item.file)} title={`Source: ${item.file}`} className="path inline-flex min-h-11 items-center text-muted-foreground">{item.file}</a>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Steps() {
  return (
    <section aria-labelledby="how-title" className="border-y border-border bg-card">
      <div className={SECTION}>
        <div className="reveal">
          <Kicker>How it works</Kicker>
          <h2 id="how-title" className={`${H2} max-w-[24ch]`}>From the register to a ruling in three Cypher steps</h2>
        </div>
        <ol className="mt-12 grid gap-10 lg:grid-cols-3 lg:gap-8">
          {steps.map((step, index) => (
            <li key={step.title} className="reveal min-w-0 border-t border-foreground/80 pt-5" style={{ transitionDelay: `${index * 100}ms` }}>
              <p className="num font-mono text-sm text-muted-foreground">Step {index + 1}</p>
              <h3 className="mt-2 font-heading text-xl font-semibold">{step.title}</h3>
              <p className="mt-3 text-muted-foreground">{step.body}</p>
              <code className="mt-5 block rounded-lg border border-border bg-muted px-3 py-2.5 font-mono text-xs break-all whitespace-pre-wrap">{step.code}</code>
            </li>
          ))}
        </ol>
        <p className="reveal mt-10">
          <Link to="/how-it-works" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'rounded-xl')}>Read the full method</Link>
        </p>
      </div>
    </section>
  );
}

function Cases() {
  const [filter, setFilter] = useState<string>('all');
  const active = caseFilters.find((item) => item.id === filter);
  const shown = examples.filter((example) => !active || !('numbers' in active) || (active.numbers as readonly string[]).includes(example.number));
  return (
    <section aria-labelledby="cases-title" className={SECTION}>
      <div className="reveal flex flex-wrap items-end justify-between gap-6">
        <div>
          <Kicker>Real companies</Kicker>
          <h2 id="cases-title" className={H2}>Companies to try</h2>
        </div>
        <div role="group" aria-label="Filter the companies" className="flex flex-wrap gap-2">
          {caseFilters.map((item) => (
            <FilterPill key={item.id} active={filter === item.id} onClick={() => setFilter(item.id)}>{item.label}</FilterPill>
          ))}
        </div>
      </div>
      <ul className="mt-10 grid gap-4 md:grid-cols-2">
        {shown.map((example) => (
          <li key={example.number}>
            <Link to={`/screen/${example.number}`} className="group flex h-full flex-col rounded-2xl border border-border bg-card p-6 transition-[border-color,box-shadow] hover:border-foreground/30 hover:shadow-[var(--shadow-soft)]">
              <span className="flex flex-wrap items-center justify-between gap-3">
                <Pill tone={CHIP_TONE[example.number] ?? 'neutral'} dot>{example.chip}</Pill>
                <span className="num font-mono text-sm text-muted-foreground">{example.number}</span>
              </span>
              <span className="mt-4 font-heading text-xl font-semibold">{example.name}</span>
              <span className="mt-2 text-muted-foreground">{example.story}</span>
              <span className="mt-auto inline-flex items-center gap-1.5 pt-5 text-sm font-medium">
                Open the memo
                <ArrowRightIcon aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-0.5" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Surfaces() {
  return (
    <section aria-labelledby="relate-title" className="border-y border-border bg-card">
      <div className={SECTION}>
        <div className="reveal grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-end">
          <div>
            <Kicker>Relate and Neo4j</Kicker>
            <h2 id="relate-title" className={H2}>One store file, six ways to open it</h2>
          </div>
          <p className="text-muted-foreground lg:pb-1">The graph is one Relate file committed to the repository. The page, the CLI, Neo4j Browser, the Neo4j driver and an MCP agent all read that same file. Each claim below has its output under results/.</p>
        </div>
        <ul className="mt-12 grid overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-2 lg:grid-cols-3" style={{ gap: '1px' }}>
          {surfaces.map((surface, index) => (
            <li key={surface.title} className="reveal flex min-w-0 flex-col bg-card p-6" style={{ transitionDelay: `${(index % 3) * 80}ms` }}>
              <h3 className="font-heading text-lg font-semibold">{surface.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{surface.body}</p>
              <code className="mt-4 block rounded-lg bg-foreground px-3 py-2.5 font-mono text-xs break-all whitespace-pre-wrap text-background">{surface.command}</code>
              <p className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4">
                <Pill className="h-6 px-2.5 text-xs">{surface.proof}</Pill>
                <a href={repoFile(surface.source)} title={`Source: ${surface.source}`} className="path inline-flex min-h-11 items-center text-muted-foreground">{surface.source}</a>
              </p>
            </li>
          ))}
        </ul>
        <p className="reveal mt-8">
          <Link to="/how-it-works#open-in" className="group inline-flex min-h-11 items-center gap-1.5 text-sm font-medium">
            Open the store in Neo4j or your agent
            <ArrowRightIcon aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-0.5" />
          </Link>
        </p>
      </div>
    </section>
  );
}

function TryIt() {
  return (
    <section aria-labelledby="try-title" className={SECTION}>
      <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <div className="reveal">
          <Kicker>Try it three ways</Kicker>
          <h2 id="try-title" className={H2}>In the browser, the terminal or your agent</h2>
          <p className="mt-4 text-muted-foreground">The browser needs nothing installed. The terminal and the agent read the committed store, so a memo there is the same one the page shows.</p>
        </div>
        <div className="reveal min-w-0 rounded-2xl border border-border bg-card p-5 sm:p-6">
          <TryItTabs />
        </div>
      </div>
    </section>
  );
}

function Questions() {
  const items = LANDING_FAQ.map((question) => faq.find((item) => item.question === question)).filter((item) => item !== undefined);
  return (
    <section aria-labelledby="faq-title" className="border-t border-border bg-card">
      <div className={`${SECTION} grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16`}>
        <div className="reveal">
          <Kicker>Questions</Kicker>
          <h2 id="faq-title" className={H2}>Plain answers</h2>
          <p className="mt-4 text-muted-foreground">
            More answers are on the how-it-works page, and every number is on the results page.
          </p>
          <p className="mt-4 flex flex-wrap gap-x-6">
            <Link to="/how-it-works#faq" className="link inline-flex min-h-11 items-center">All questions</Link>
            <Link to="/results" className="link inline-flex min-h-11 items-center">All results</Link>
          </p>
        </div>
        <dl className="divide-y divide-border border-y border-border">
          {items.map((item) => (
            <div key={item.question} className="reveal py-6">
              <dt className="font-heading text-lg font-semibold">{item.question}</dt>
              <dd className="mt-2 text-muted-foreground">{item.answer}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function Closing() {
  return (
    <section aria-labelledby="closing-title" className={`${WRAP} py-16 sm:py-24`}>
      <div className="reveal relative isolate overflow-hidden rounded-3xl border border-border bg-card px-6 py-14 text-center sm:px-12">
        <div aria-hidden="true" className="bg-grid mask-fade absolute inset-0 -z-10" />
        <h2 id="closing-title" className={`${H2} mx-auto max-w-[20ch]`}>Screen a company in the next minute</h2>
        <p className="mx-auto mt-4 max-w-xl text-muted-foreground">Any of 1,011,235 UK companies. Nothing to install, and no company name leaves your browser.</p>
        <div className="mx-auto mt-8 max-w-xl text-left">
          <SearchBox id="closing-query" label="Screen a company, again" size="md" />
        </div>
        <p className="mt-6 text-sm text-muted-foreground">{site.disclaimer}</p>
        <p className="mt-4">
          <a href={site.repoUrl} className="group inline-flex min-h-11 items-center gap-1 text-sm font-medium">
            Read the source on GitHub
            <ArrowUpRightIcon aria-hidden="true" className="size-4" />
          </a>
        </p>
      </div>
    </section>
  );
}

export default function Landing() {
  useReveal('landing');
  return (
    <>
      <Seo route={ROUTES.home} />
      <Hero />
      <TrustRow />
      <Numbers />
      <Steps />
      <Cases />
      <Surfaces />
      <TryIt />
      <Questions />
      <Closing />
    </>
  );
}
