import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { SearchIcon } from 'lucide-react';
import { Seo } from '@/components/Seo';
import { Coverage } from '@/components/Coverage';
import { HeroDossier } from '@/components/HeroDossier';
import { CONTAINER, H2 } from '@/components/Section';
import { Cite } from '@/components/SourceLine';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { hero, site } from '@/content';
import { heroExamples } from '@/content/examples';
import { comparisons, surfaces } from '@/content/landing';
import { formatInteger, schemaCountsMeasured, store } from '@/content/measured';
import { ROUTES } from '@/lib/routes';
import { TOUR_PATH } from '@/tour/steps';
import { cn } from '@/lib/utils';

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
      <InputGroup className={cn('rounded-md border-foreground bg-card', size === 'lg' ? 'h-14' : 'h-12')}>
        <InputGroupAddon>
          <SearchIcon aria-hidden="true" className="text-foreground" />
        </InputGroupAddon>
        <InputGroupInput id={id} value={text} onChange={(event) => setText(event.target.value)} placeholder="Company name or number" autoComplete="off" className="text-base md:text-base" />
        <InputGroupAddon align="inline-end">
          <InputGroupButton type="submit" variant="default" size="sm" className="h-11 rounded-[3px] px-3 text-sm font-semibold sm:px-4"><span className="sm:hidden">Screen</span><span className="max-sm:hidden">Screen a company</span></InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}

function Hero() {
  return (
    <section aria-labelledby="hero-title">
      <div className={cn(CONTAINER, 'grid items-start gap-10 pt-8 pb-10 sm:pt-12 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)] lg:gap-14 lg:pt-12 lg:pb-12')}>
        <div>
          <h1 id="hero-title" className="display max-w-[17ch] text-[2.375rem] sm:text-5xl lg:text-[3.375rem]">
            {hero.title}
          </h1>
          <p className="mt-5 max-w-[56ch] text-lead text-muted-foreground">{hero.lede}</p>
          <div className="mt-7 max-w-xl">
            <SearchBox id="hero-query" label="Screen a company" />
            <h2 className="mt-8 text-sm font-semibold">{hero.examplesLead}</h2>
            <ul className="mt-2 border-t border-foreground">
              {heroExamples.map((example) => (
                <li key={example.number} className="border-b border-border">
                  <Link to={`/screen/${example.number}`} className="group grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 py-3 hover:bg-subtle">
                    <span className="font-semibold group-hover:underline group-hover:decoration-1 group-hover:underline-offset-4">{example.name}</span>
                    <span className="num text-sm text-muted-foreground">{example.number}</span>
                    <span className="col-span-2 text-sm text-muted-foreground">{example.outcome}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <p className="mt-3">
              <Link to={TOUR_PATH} data-testid="tour-start" className="link inline-flex min-h-11 items-center font-semibold">Take the tour of a real memo</Link>
            </p>
            <p className="text-sm text-muted-foreground">
              An entry to the <a href="https://relate.devpost.com" className="link text-muted-foreground">Relate by Neo4j Hackathon</a>. Register snapshot of <span className="num">{store.snapshot}</span>.
            </p>
          </div>
        </div>
        <HeroDossier />
      </div>
    </section>
  );
}

function Misses() {
  return (
    <section id="misses" aria-labelledby="misses-title" className="border-t border-foreground">
      <div className={cn(CONTAINER, 'py-10 sm:py-12')}>
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
          <h2 id="misses-title" className={H2}>What a list lookup misses</h2>
          <Link to="/results" className="link inline-flex min-h-11 items-center text-sm">Every result with its script</Link>
        </div>
        <table className="mt-6 w-full border-collapse text-left max-md:border-t max-md:border-foreground">
          <caption className="sr-only">A sanctions list lookup compared with LinkMap, each row measured by a script in the repository</caption>
          <thead className="max-md:sr-only">
            <tr className="border-b border-foreground text-sm">
              <th scope="col" className="py-2 pr-6 font-semibold">Measured</th>
              <th scope="col" className="w-[22%] py-2 pr-6 font-semibold">List lookup</th>
              <th scope="col" className="w-[28%] py-2 pr-6 font-semibold">LinkMap</th>
              <th scope="col" className="w-[15rem] py-2 font-semibold max-lg:sr-only">Source</th>
            </tr>
          </thead>
          <tbody>
            {comparisons.map((row) => (
              <tr key={row.id} data-testid={`miss-${row.id}`} className="grid grid-cols-2 gap-x-4 gap-y-1 border-b border-border py-4 md:table-row md:py-0">
                <th scope="row" className="col-span-2 pr-6 align-top text-base font-normal md:py-3">{row.question}</th>
                <td className="num pr-6 align-top md:py-3">
                  <span className="block text-xs text-muted-foreground md:hidden">List lookup</span>
                  <span className="text-muted-foreground">{row.lookup}</span>
                </td>
                <td className="num pr-6 align-top md:py-3">
                  <span className="block text-xs text-muted-foreground md:hidden">LinkMap</span>
                  <span className={cn('font-bold', row.linkmapTone === 'incomplete' ? 'text-caution' : 'text-foreground')}>{row.linkmap}</span>
                </td>
                <td className="col-span-2 align-top md:py-3 lg:border-l lg:border-border lg:pl-4">
                  <Cite file={row.file} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Surfaces() {
  return (
    <section id="every-way-in" aria-labelledby="surfaces-title" className="border-t border-foreground">
      <div className={cn(CONTAINER, 'py-10 sm:py-12')}>
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
          <div className="max-w-[68ch]">
            <h2 id="surfaces-title" className={H2}>One Relate file, every way in</h2>
            <p className="mt-3 text-muted-foreground">The store is linkmap.rl, one {store.snapshot} snapshot committed to the repository. Each surface below reads that same file.</p>
          </div>
          <Link to="/how-it-works#open-in" className="link inline-flex min-h-11 items-center text-sm">Open the store in Neo4j or your agent</Link>
        </div>
        <ul className="mt-6 border-t border-foreground">
          {surfaces.map((surface) => (
            <li key={surface.title} className="grid gap-x-8 gap-y-2 border-b border-border py-3 lg:grid-cols-[17rem_minmax(0,1fr)_15rem]">
              <div>
                <h3 className="text-base font-bold">{surface.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{surface.body}</p>
              </div>
              <code className="block self-start rounded-md bg-subtle px-3 py-2 text-[0.8125rem] leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">{surface.command}</code>
              <div className="text-sm lg:border-l lg:border-border lg:pl-4">
                <p className="num font-medium">{surface.proof}</p>
                <Cite file={surface.source} />
              </div>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function CoverageSection() {
  return (
    <section id="coverage" aria-labelledby="coverage-title" className="border-t border-foreground">
      <div className={cn(CONTAINER, 'py-10 sm:py-12')}>
        <div className="max-w-[68ch]">
          <h2 id="coverage-title" className={H2}>Registers it reads</h2>
          <p className="mt-3 text-muted-foreground">Each register is its own Relate store with the same OFAC, UK and EU statements.</p>
        </div>
        <Coverage className="mt-6" />
      </div>
    </section>
  );
}

function Closing() {
  return (
    <section aria-labelledby="closing-title" className="border-t border-foreground bg-subtle">
      <div className={cn(CONTAINER, 'grid gap-6 py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] lg:items-center lg:gap-14')}>
        <div>
          <h2 id="closing-title" className={H2}>Screen a UK company</h2>
          <p className="mt-3 max-w-md text-muted-foreground">Any of <span className="num">{formatInteger(schemaCountsMeasured.nodes.Company ?? 0)}</span> UK companies. Nothing to install, and no company name leaves your browser.</p>
        </div>
        <div>
          <SearchBox id="closing-query" label="Screen another company" size="md" />
          <p className="mt-3 text-sm text-muted-foreground">{site.disclaimer} <a href={site.repoUrl} className="link text-muted-foreground">Read the source on GitHub</a>.</p>
        </div>
      </div>
    </section>
  );
}

export default function Landing() {
  return (
    <>
      <Seo route={ROUTES.home} />
      <Hero />
      <Misses />
      <Surfaces />
      <CoverageSection />
      <Closing />
    </>
  );
}
