import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRightIcon, ArrowUpRightIcon, SearchIcon } from 'lucide-react';
import { TourLink } from '@/tour/TourLauncher';
import { Seo } from '@/components/Seo';
import { Coverage } from '@/components/Coverage';
import { HeroDossier } from '@/components/HeroDossier';
import { FilterPill, Pill, type PillTone } from '@/components/Pill';
import { Eyebrow } from '@/components/Section';
import { repoFile } from '@/components/SourceLine';
import { TryItTabs } from '@/components/TryItTabs';
import { buttonVariants } from '@/components/ui/button';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { examples, faq, hero, site } from '@/content';
import { caseFilters, measuredStrip, steps, surfaces, trustRow } from '@/content/landing';
import { formatInteger, schemaCountsMeasured, store } from '@/content/measured';
import { ROUTES } from '@/lib/routes';
import { useReveal } from '@/lib/reveal';
import { cn } from '@/lib/utils';

const WRAP = 'mx-auto max-w-6xl px-4 sm:px-6';
const SECTION = `${WRAP} py-14 sm:py-20`;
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
      <InputGroup className={cn('shadow-soft rounded-lg bg-card', size === 'lg' ? 'h-14' : 'h-12')}>
        <InputGroupAddon>
          <SearchIcon aria-hidden="true" />
        </InputGroupAddon>
        <InputGroupInput id={id} value={text} onChange={(event) => setText(event.target.value)} placeholder="Company name or number, e.g. 02873779" autoComplete="off" className="md:text-base" />
        <InputGroupAddon align="inline-end">
          <InputGroupButton type="submit" variant="default" size="sm" className="h-11 rounded-md px-5">Screen</InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}

function Hero() {
  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden border-b border-border">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(to_right,rgb(20_20_43/0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgb(20_20_43/0.05)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_80%_70%_at_30%_30%,#000_30%,transparent_85%)]" />
      <div className={`${WRAP} grid items-center gap-12 pt-12 pb-16 sm:pt-16 lg:grid-cols-[1.02fr_0.98fr] lg:gap-16 lg:pt-20 lg:pb-24`}>
        <div>
          <a href="https://relate.devpost.com" className="enter inline-flex min-h-11 items-center">
            <Pill>Relate by Neo4j Hackathon entry</Pill>
          </a>
          <h1 id="hero-title" className="enter display mt-5 max-w-[16ch] text-[2.5rem] tracking-[-0.035em] sm:text-5xl lg:text-[3.5rem]" style={{ animationDelay: '60ms' }}>
            {hero.title}
          </h1>
          <p className="enter prose-measure mt-6 text-base text-muted-foreground sm:text-lg" style={{ animationDelay: '120ms' }}>
            {hero.lede}
          </p>
          <div className="enter mt-8 max-w-xl" style={{ animationDelay: '180ms' }}>
            <SearchBox id="hero-query" label="Screen a company" />
            <p className="mt-4 text-sm text-muted-foreground">{hero.examplesLead}</p>
            <ul className="mt-1 flex flex-wrap gap-x-2">
              {examples.slice(0, 4).map((example) => (
                <li key={example.number}>
                  <Link to={`/screen/${example.number}`} className="inline-flex min-h-11 items-center rounded-md px-1 text-sm font-medium underline decoration-border-strong underline-offset-4 transition-colors hover:decoration-primary">
                    {example.chip}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          <div className="enter mt-4 flex flex-wrap items-center gap-3" style={{ animationDelay: "240ms" }}>
            <TourLink className="h-11 rounded-md" />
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
      <div className={`${WRAP} flex flex-col gap-3 py-6 lg:flex-row lg:items-center lg:gap-10`}>
        <h2 id="sources-title" className="shrink-0 text-sm text-muted-foreground">Built from open data</h2>
        <ul className="flex flex-wrap gap-x-6">
          {trustRow.map((item) => (
            <li key={item.name}>
              <a href={item.url} title={item.detail} className="inline-flex min-h-11 items-center text-sm font-medium text-foreground/80 transition-colors hover:text-foreground">{item.name}</a>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function CoverageBand() {
  return (
    <div className={`${WRAP} pt-14 sm:pt-20`}>
      <Coverage className="reveal bg-card" />
    </div>
  );
}

function Numbers() {
  return (
    <section aria-labelledby="numbers-title" className={SECTION}>
      <div className="reveal flex flex-wrap items-end justify-between gap-4">
        <div>
          <Eyebrow>Measured on the register snapshot of {store.snapshot}</Eyebrow>
          <h2 id="numbers-title" className={`${H2} max-w-[22ch]`}>What a list lookup and a register page miss</h2>
        </div>
        <Link to="/results" className="group inline-flex min-h-11 items-center gap-1.5 text-sm font-medium">
          Each result with its script
          <ArrowRightIcon aria-hidden="true" className="size-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
      </div>
      <dl className="mt-10 grid overflow-hidden rounded-lg border border-border bg-border sm:grid-cols-2 lg:grid-cols-4" style={{ gap: '1px' }}>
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
          <Eyebrow>How it works</Eyebrow>
          <h2 id="how-title" className={`${H2} max-w-[24ch]`}>From the register to a verdict in Cypher</h2>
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
          <Link to="/how-it-works" className={cn(buttonVariants({ variant: 'outline', size: 'lg' }), 'rounded-lg')}>Read the full method</Link>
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
          <Eyebrow>Real UK companies</Eyebrow>
          <h2 id="cases-title" className={H2}>Open a memo for a real company</h2>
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
            <Link to={`/screen/${example.number}`} className="group flex h-full flex-col rounded-lg border border-border bg-card p-6 transition-[border-color,box-shadow] hover:border-foreground/30">
              <span className="flex flex-wrap items-center justify-between gap-3">
                <Pill tone={CHIP_TONE[example.number] ?? 'neutral'}>{example.chip}</Pill>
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
            <Eyebrow>Relate and Neo4j</Eyebrow>
            <h2 id="relate-title" className={H2}>One store, read by the CLI, the browser, MCP and Bolt</h2>
          </div>
          <p className="text-muted-foreground lg:pb-1">The store is one Relate file, linkmap.rl, committed to the repository. The page, the CLI, Neo4j Browser, the Neo4j driver and an MCP client read that file. Each card links the output file behind its claim.</p>
        </div>
        <ul className="mt-12 divide-y divide-border border-y border-border">
          {surfaces.map((surface) => (
            <li key={surface.title} className="reveal grid min-w-0 gap-x-8 gap-y-3 py-6 lg:grid-cols-[1fr_1.1fr_0.8fr]">
              <div>
                <h3 className="font-heading text-lg font-semibold">{surface.title}</h3>
                <p className="mt-1.5 text-sm text-muted-foreground">{surface.body}</p>
              </div>
              <code className="block self-start rounded-md border border-border bg-muted px-3 py-2.5 font-mono text-xs break-all whitespace-pre-wrap">{surface.command}</code>
              <div className="flex flex-col items-start gap-1 lg:items-end lg:text-right">
                <Pill size="sm">{surface.proof}</Pill>
                <a href={repoFile(surface.source)} title={`Source: ${surface.source}`} className="path inline-flex min-h-11 items-center text-muted-foreground">{surface.source}</a>
              </div>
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
          <Eyebrow>Try it</Eyebrow>
          <h2 id="try-title" className={H2}>In the browser, the terminal or your agent</h2>
          <p className="mt-4 text-muted-foreground">The browser needs nothing installed. The terminal and the agent read the committed store, so a memo there is the same one the page shows.</p>
        </div>
        <div className="reveal min-w-0 rounded-lg border border-border bg-card p-5 sm:p-6">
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
          <Eyebrow>Questions</Eyebrow>
          <h2 id="faq-title" className={H2}>Questions a compliance analyst asks</h2>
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
      <div className="reveal relative isolate grid gap-8 overflow-hidden rounded-lg border border-border bg-card p-6 sm:p-12 lg:grid-cols-[1fr_1.1fr] lg:items-center lg:gap-16">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[linear-gradient(to_right,rgb(20_20_43/0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgb(20_20_43/0.05)_1px,transparent_1px)] bg-[size:48px_48px] [mask-image:radial-gradient(ellipse_70%_90%_at_100%_0%,#000_20%,transparent_80%)]" />
        <div>
          <h2 id="closing-title" className={`${H2} max-w-[16ch]`}>Screen a UK company</h2>
          <p className="mt-4 max-w-md text-muted-foreground">Any of {formatInteger(schemaCountsMeasured.nodes.Company ?? 0)} UK companies. Nothing to install, and no company name leaves your browser.</p>
          <p className="mt-6">
            <a href={site.repoUrl} className="group inline-flex min-h-11 items-center gap-1 text-sm font-medium">
              Read the source on GitHub
              <ArrowUpRightIcon aria-hidden="true" className="size-4" />
            </a>
          </p>
        </div>
        <div>
          <SearchBox id="closing-query" label="Screen another company" size="md" />
          <p className="mt-4 text-sm text-muted-foreground">{site.disclaimer}</p>
        </div>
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
      <CoverageBand />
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
