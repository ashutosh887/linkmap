import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { SearchIcon } from 'lucide-react';
import { Seo } from '@/components/Seo';
import { HeroDossier } from '@/components/HeroDossier';
import { Coverage } from '@/components/Coverage';
import { CONTAINER, Section } from '@/components/Section';
import { Cite } from '@/components/SourceLine';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { features, hero } from '@/content';
import { comparisons, surfaces } from '@/content/landing';
import { heroExamples } from '@/content/examples';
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
            <p className="mt-4 flex flex-wrap gap-x-6">
              <Link to={TOUR_PATH} data-testid="tour-start" className="link inline-flex min-h-11 items-center font-semibold">Take the tour of a real memo</Link>
              <Link to="/how-it-works" className="link inline-flex min-h-11 items-center">How it works</Link>
              <Link to="/results" className="link inline-flex min-h-11 items-center">Every result with its script</Link>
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

const LANDING_FEATURES = ['two-laws', 'chains', 'one-away', 'incomplete', 'ownership-loops', 'badge'] as const;

const tools = [
  { title: 'Screen a portfolio', body: 'Paste Companies House numbers and get the OFAC 50% and UK verdicts, register flags and ownership loops for each, with CSV and Markdown downloads. Nothing leaves the browser.', to: '/portfolio', action: 'Screen a portfolio' },
  { title: 'What if one owner were designated', body: 'Owners ranked by how many UK companies one designation would newly block under the OFAC 50% rule. Each is a rolled-back Relate transaction.', to: '/what-if', action: 'See the ranking' },
] as const;

function Features() {
  const picked = LANDING_FEATURES.map((id) => features.find((feature) => feature.id === id)).filter((feature) => feature !== undefined);
  return (
    <Section id="features" title="What the memo gives a compliance analyst" lede="Every company gets one memo: who owns it through every chain, what each sanctions regime decides, and where the register runs out. Each claim below is counted by a script in the repository." action={<Link to="/how-it-works" className="link inline-flex min-h-11 items-center text-sm">How it works</Link>}>
      <ul className="grid border-t border-foreground md:grid-cols-2 md:gap-x-10">
        {picked.map((feature) => (
          <li key={feature.id} className="border-b border-border py-4">
            <h3 className="text-base font-bold">{feature.to ? <Link to={feature.to} className="hover:underline hover:decoration-1 hover:underline-offset-4">{feature.title}</Link> : feature.title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{feature.body}</p>
            {feature.measured && (
              <p className="mt-2 text-sm">
                <span className="num font-bold">{feature.measured.value}</span> <span className="text-muted-foreground">{feature.measured.label}</span>
              </p>
            )}
            {feature.source && <Cite file={feature.source.file} />}
          </li>
        ))}
        {tools.map((tool) => (
          <li key={tool.to} className="border-b border-border py-4">
            <h3 className="text-base font-bold"><Link to={tool.to} className="hover:underline hover:decoration-1 hover:underline-offset-4">{tool.title}</Link></h3>
            <p className="mt-1 text-sm text-muted-foreground">{tool.body}</p>
            <Link to={tool.to} className="link mt-1 inline-flex min-h-11 items-center text-sm font-semibold">{tool.action}</Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Misses() {
  return (
    <Section id="misses" title="What a list lookup misses" action={<Link to="/results" className="link inline-flex min-h-11 items-center text-sm">Every result with its script</Link>}>
      <table className="w-full border-collapse text-left max-md:border-t max-md:border-foreground">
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
    </Section>
  );
}

function Surfaces() {
  return (
    <Section id="every-way-in" title="One Relate file, every way in" lede={<>The store is linkmap.rl, one {store.snapshot} snapshot committed to the repository. Each surface below reads that same file.</>} action={<Link to="/how-it-works#open-in" className="link inline-flex min-h-11 items-center text-sm">Open the store in Neo4j or your agent</Link>}>
      <ul className="border-t border-foreground">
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
    </Section>
  );
}

function CoverageSection() {
  return (
    <Section id="coverage" title="Registers it reads" lede="Each register is its own Relate store with the same OFAC, UK and EU statements.">
      <Coverage />
    </Section>
  );
}

function Closing() {
  return (
    <Section id="closing" title="Screen a UK company" lede={<>Any of <span className="num">{formatInteger(schemaCountsMeasured.nodes.Company ?? 0)}</span> UK companies. Nothing to install, and no company name leaves your browser.</>}>
      <div className="max-w-xl">
        <SearchBox id="closing-query" label="Screen another company" size="md" />
              </div>
    </Section>
  );
}

export default function Landing() {
  return (
    <>
      <Seo route={ROUTES.home} />
      <Hero />
      <Features />
      <Misses />
      <Surfaces />
      <CoverageSection />
      <Closing />
    </>
  );
}
