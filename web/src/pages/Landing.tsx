import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRightIcon, SearchIcon } from 'lucide-react';
import { Seo } from '@/components/Seo';
import { HeroDossier } from '@/components/HeroDossier';
import { Coverage } from '@/components/Coverage';
import { CodeBlock } from '@/components/CodeBlock';
import { CONTAINER, Section } from '@/components/Section';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { features, hero } from '@/content';
import { comparisons, LANDING_FEATURES, surfaces } from '@/content/landing';
import { heroExamples } from '@/content/examples';
import { formatInteger, schemaCountsMeasured, store } from '@/content/measured';
import { ROUTES } from '@/lib/routes';
import { TOUR_PATH } from '@/tour/path';
import { cn } from '@/lib/utils';

function SearchBox({ id, label }: { id: string; label: string }) {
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
      <InputGroup className="h-14 rounded-lg bg-background shadow-xs">
        <InputGroupAddon className="pl-4">
          <SearchIcon aria-hidden="true" />
        </InputGroupAddon>
        <InputGroupInput id={id} value={text} onChange={(event) => setText(event.target.value)} placeholder={hero.searchPlaceholder} autoComplete="off" className="text-base md:text-base" />
        <InputGroupAddon align="inline-end" className="pr-1.5">
          <InputGroupButton type="submit" variant="default" size="sm" className="h-11 rounded-md px-4 text-sm">
            <span className="sm:hidden">Screen</span>
            <span className="max-sm:hidden">Screen a company</span>
          </InputGroupButton>
        </InputGroupAddon>
      </InputGroup>
    </form>
  );
}

function Hero() {
  return (
    <section aria-labelledby="hero-title" className="border-b bg-gradient-to-b from-muted/50 to-background">
      <div className={cn(CONTAINER, 'grid items-center gap-12 pt-14 pb-16 sm:pt-20 sm:pb-24 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:gap-16 lg:pt-24 lg:pb-28')}>
        <div className="min-w-0">
          <h1 id="hero-title" className="display max-w-[16ch] text-[2.5rem] sm:text-5xl lg:text-[3.5rem]">
            {hero.title}
          </h1>
          <p className="mt-6 max-w-[54ch] text-lg text-muted-foreground">{hero.lede}</p>
          <p data-testid="hero-demo" className="mt-4 max-w-[54ch] text-base text-muted-foreground">
            <Link to={`/screen/${hero.demo.number}`} className="font-medium text-foreground underline decoration-foreground/25 underline-offset-4 hover:decoration-foreground">{hero.demo.name}</Link> {hero.demo.text}
          </p>
          <p data-testid="hero-headline" className="num mt-4 max-w-[54ch] text-sm text-muted-foreground">{hero.headline}</p>
          <div className="mt-10 max-w-xl">
            <SearchBox id="hero-query" label="Screen a company" />
            <p className="mt-4 text-sm text-muted-foreground">
              {hero.examplesLead}:{' '}
              {heroExamples.map((example, index) => (
                <span key={example.number}>
                  <Link to={`/screen/${example.number}`} title={example.outcome} className="py-1 font-medium text-foreground underline decoration-foreground/25 underline-offset-4 hover:decoration-foreground">{example.name}</Link>
                  {index < heroExamples.length - 2 ? ', ' : index === heroExamples.length - 2 ? ' or ' : '.'}
                </span>
              ))}
            </p>
            <div className="mt-8">
              <Link to={TOUR_PATH} data-testid="tour-start" className={cn(buttonVariants({ variant: 'outline' }), 'gap-2')}>
                Take the tour of a real memo
                <ArrowRightIcon aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
        <HeroDossier />
      </div>
    </section>
  );
}

const firstSentence = (text: string) => {
  const match = text.match(/^.*?[.!?](?=\s|$)/);
  return match ? match[0] : text;
};

const shortLabel = (label: string) => (label.split(';')[0] ?? label).replace(/\s*\([^)]*\)/g, '').trim();

function Features() {
  const picked = LANDING_FEATURES.map((id) => features.find((feature) => feature.id === id)).filter((feature) => feature !== undefined);
  return (
    <Section
      id="features"
      title="What it does"
      lede="LinkMap writes one memo per company. It shows who owns the company through every chain and what each sanctions regime decides. You can check any memo yourself: set a record aside, read Relate's query plan, or replay it on an earlier date."
      action={<Link to="/results" className={cn(buttonVariants({ variant: 'outline' }), 'gap-2')}>See every number and its script<ArrowRightIcon aria-hidden="true" /></Link>}
    >
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {picked.map((feature) => (
          <li key={feature.id} className="min-w-0">
            <Link to={feature.to ?? '/results'} className="group block h-full rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
            <Card className="h-full gap-0 py-6 transition-colors group-hover:ring-foreground/20 [--card-spacing:--spacing(6)]">
              {feature.measured ? (
                <CardContent className="pb-5">
                  <p className="num text-3xl font-semibold tracking-tight">{feature.measured.value}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{shortLabel(feature.measured.label)}</p>
                </CardContent>
              ) : null}
              <CardHeader className="pt-1">
                <CardTitle className="text-base font-semibold">
                  <span className="group-hover:underline">{feature.title}</span>
                </CardTitle>
                <CardDescription className="leading-relaxed">{firstSentence(feature.body)}</CardDescription>
              </CardHeader>
            </Card>
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Misses() {
  return (
    <Section id="misses" title="What a list lookup misses" lede="The same questions, answered by a sanctions list lookup and by following the ownership graph.">
      <div className="overflow-hidden rounded-xl border">
        <Table>
          <caption className="sr-only">A sanctions list lookup compared with LinkMap, each row measured by a script in the repository</caption>
          <TableHeader className="bg-muted/50">
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-4">Measured</TableHead>
              <TableHead className="w-[24%]">List lookup</TableHead>
              <TableHead className="w-[28%] pr-4">LinkMap</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {comparisons.map((row) => (
              <TableRow key={row.id} data-testid={`miss-${row.id}`} className="align-top">
                <TableHead scope="row" className="h-auto py-4 pl-4 font-normal whitespace-normal">{row.question}</TableHead>
                <TableCell className="num py-4 whitespace-normal text-muted-foreground">{row.lookup}</TableCell>
                <TableCell className="num py-4 pr-4 whitespace-normal">
                  <span className={cn('font-semibold', row.linkmapTone === 'incomplete' ? 'text-caution' : 'text-foreground')}>{row.linkmap}</span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </Section>
  );
}

const SURFACE_TABS = ['Browser', 'CLI', 'MCP', 'Neo4j Browser', 'HTTP API'] as const;

function Surfaces() {
  return (
    <Section
      id="every-way-in"
      title="Use the same file anywhere"
      lede={<>All the data sits in one Relate file, linkmap.rl, built from the register snapshot of <span className="num">{store.snapshot}</span>. Each tool below opens that same file.</>}
      action={<Link to="/how-it-works#open-in" className={cn(buttonVariants({ variant: 'ghost' }), 'gap-2')}>Setup guide<ArrowRightIcon aria-hidden="true" /></Link>}
    >
      <Tabs defaultValue={SURFACE_TABS[0]} className="gap-6">
        <TabsList className="max-w-full flex-wrap justify-start group-data-horizontal/tabs:h-auto">
          {SURFACE_TABS.map((label) => (
            <TabsTrigger key={label} value={label} className="min-h-11 flex-none px-4">{label}</TabsTrigger>
          ))}
        </TabsList>
        {surfaces.map((surface, index) => (
          <TabsContent key={surface.title} value={SURFACE_TABS[index] ?? surface.title} className="max-w-3xl rounded-md focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-4 focus-visible:outline-ring">
            <p className="text-base">
              <span className="font-medium">{surface.title}.</span> <span className="text-muted-foreground">{surface.body}</span>
            </p>
            <CodeBlock code={surface.command} label={`${SURFACE_TABS[index]} command`} className="mt-4" />
            <p className="num mt-3 text-sm text-muted-foreground">{surface.proof}</p>
          </TabsContent>
        ))}
      </Tabs>
    </Section>
  );
}

function CoverageSection() {
  return (
    <Section id="coverage" title="Registers it reads" lede="Each register is its own Relate store, and each runs the same OFAC, UK and EU ownership rules.">
      <Coverage compact />
    </Section>
  );
}

function Closing() {
  return (
    <section id="closing" aria-labelledby="closing-title" className={cn(CONTAINER, 'pt-4 pb-16 sm:pb-24')}>
      <div className="rounded-2xl border bg-muted/40 px-6 py-12 sm:px-12 sm:py-16">
        <div className="mx-auto max-w-2xl text-center">
          <h2 id="closing-title" className="text-3xl font-semibold tracking-tight sm:text-4xl">Screen a UK company</h2>
          <p className="mt-4 text-lg text-muted-foreground">
            Search any of the <span className="num">{formatInteger(schemaCountsMeasured.nodes.Company ?? 0)}</span> UK companies by name or number. There is nothing to install, and no company name leaves your browser.
          </p>
          <div className="mx-auto mt-8 max-w-xl text-left">
            <SearchBox id="closing-query" label="Screen another company" />
          </div>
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
      <Features />
      <Misses />
      <Surfaces />
      <CoverageSection />
      <Closing />
    </>
  );
}
