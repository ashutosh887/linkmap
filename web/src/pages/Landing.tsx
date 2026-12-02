import { TourLink } from '@/tour/TourLauncher';
import { Seo } from '@/components/Seo';
import { ROUTES } from '@/lib/routes';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRightIcon, SearchIcon } from 'lucide-react';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { CodeBlock } from '@/components/CodeBlock';
import { FeatureIcon } from '@/components/FeatureIcon';
import { HeroDossier } from '@/components/HeroDossier';
import { SourceLine } from '@/components/SourceLine';
import { TryItTabs } from '@/components/TryItTabs';
import { dataSources, examples, features, hero, problems, site } from '@/content';
import { cn } from '@/lib/utils';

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
      <form onSubmit={submit} role="search" className="flex gap-2">
        <label htmlFor="hero-query" className="sr-only">{hero.searchLabel}</label>
        <Input
          id="hero-query"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={hero.searchPlaceholder}
          autoComplete="off"
          className="h-12 flex-1 bg-sheet px-4 text-base md:text-base"
        />
        <Button type="submit" size="lg" className="h-12 gap-2 px-5 text-base">
          <SearchIcon />
          Screen
        </Button>
      </form>
      <p className="mt-4 text-sm font-medium">{hero.examplesLead}</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {examples.slice(0, 4).map((example) => (
          <li key={example.number}>
            <Link
              to={`/screen/${example.number}`}
              className="inline-flex flex-col rounded-md border border-rule bg-sheet px-3 py-1.5 text-left transition-colors hover:border-teal hover:bg-accent"
            >
              <span className="text-sm font-semibold text-teal">{example.chip}</span>
              <span className="text-sm text-ink-soft">{example.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function Landing() {
  return (
    <>
      <Seo route={ROUTES.home} />
      <section className="survey-grid border-b border-rule">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[1.05fr_0.95fr] lg:items-center">
          <div>
            <h1 className="font-heading text-[2.15rem] leading-[1.08] font-semibold sm:text-5xl lg:text-[3.1rem]">{hero.title}</h1>
            <p className="prose-measure mt-5 text-lg leading-relaxed text-ink-soft">{hero.lede}</p>
            <div className="mt-8">
              <HeroSearch />
            </div>
            <p className="mt-6 flex flex-wrap gap-x-5 gap-y-1 text-sm">
              <Link to={hero.secondary.to} className="font-medium text-teal underline underline-offset-4">{hero.secondary.label}</Link>
              <a href={site.repoUrl} className="font-medium text-teal underline underline-offset-4">Read the source</a>
            </p>
            <TourLink className="mt-6" />
          </div>
          <HeroDossier />
        </div>
      </section>

      <section aria-labelledby="problem" className="border-b border-rule bg-sheet">
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <div className="mb-8 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="problem" className="font-heading text-3xl font-semibold sm:text-4xl">Why a register page is not enough</h2>
            <Link to="/results" className="text-sm font-medium text-teal underline underline-offset-4">Every result and its script</Link>
          </div>
          <ul className="grid gap-px overflow-hidden rounded-md border border-rule bg-rule lg:grid-cols-3">
            {problems.map((problem) => (
              <li key={problem.title} className="flex flex-col bg-sheet p-6">
                <h3 className="font-heading text-xl leading-snug">{problem.title}</h3>
                <p className="mt-2 text-[0.95rem] leading-relaxed text-ink-soft">{problem.body}</p>
                <p className="num mt-5 border-t border-rule pt-4 font-heading text-3xl leading-none font-semibold text-teal-deep">{problem.number.value}</p>
                <p className="mt-1.5 text-sm">{problem.number.label}</p>
                <div className="mt-auto pt-4"><SourceLine {...problem.source} /></div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="features" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-[0.8fr_1.6fr]">
          <div className="lg:sticky lg:top-24 lg:self-start">
            <h2 id="features" className="font-heading text-3xl leading-tight font-semibold sm:text-4xl">What the memo tells you</h2>
            <p className="mt-3 text-ink-soft">Everything below is computed from the register and the two sanctions lists, and every figure links back to the Cypher that produced it.</p>
            <Link to="/screen" className={cn(buttonVariants({ size: 'lg' }), 'mt-6 h-11 gap-2 px-5 text-base')}>
              Screen a company <ArrowRightIcon />
            </Link>
          </div>
          <ul className="grid gap-x-10 gap-y-9 sm:grid-cols-2">
            {features.map((feature) => (
              <li key={feature.id} className="border-t-2 border-teal pt-4">
                <FeatureIcon name={feature.icon} className="size-6 text-teal" />
                <h3 className="mt-3 font-heading text-xl">{feature.title}</h3>
                <p className="mt-1.5 text-[0.95rem] leading-relaxed text-ink-soft">{feature.body}</p>
                {feature.to ? <Link to={feature.to} className="mt-2 inline-block text-sm font-medium text-teal underline underline-offset-4">Read more<span className="sr-only"> about {feature.title.toLowerCase()}</span></Link> : null}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="cases" className="border-t border-rule">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 id="cases" className="font-heading text-3xl font-semibold sm:text-4xl">Six real companies, six kinds of finding</h2>
          <p className="mt-2 max-w-2xl text-ink-soft">Each one opens in the screening page with its full memo, from the 1 December 2026 register.</p>
          <ul className="mt-8 grid gap-x-8 gap-y-6 md:grid-cols-2">
            {examples.map((example) => (
              <li key={example.number}>
                <Link to={`/screen/${example.number}`} className="group block h-full rounded-md border border-rule bg-sheet p-5 transition-colors hover:border-teal">
                  <span className="text-sm font-semibold text-teal">{example.chip}</span>
                  <span className="mt-1 flex items-baseline justify-between gap-3">
                    <span className="font-heading text-xl font-semibold group-hover:underline">{example.name}</span>
                    <span className="num shrink-0 text-sm text-ink-soft">{example.number}</span>
                  </span>
                  <span className="mt-2 block text-[0.95rem] leading-relaxed text-ink-soft">{example.story}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="try" className="border-y border-rule bg-sheet">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <h2 id="try" className="font-heading text-3xl font-semibold sm:text-4xl">Try it three ways in a minute</h2>
          <p className="mt-2 max-w-2xl text-ink-soft">The same graph answers in a browser tab, on the command line and from your own agent.</p>
          <div className="mt-8 max-w-3xl">
            <TryItTabs />
          </div>
        </div>
      </section>

      <section aria-labelledby="where" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="grid gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.6fr)]">
          <div>
            <h2 id="where" className="font-heading text-3xl font-semibold sm:text-4xl">Where the database is</h2>
            <p className="mt-3 text-ink-soft">One file in the repository. Clone it and every line of a memo can be run again.</p>
          </div>
          <div className="min-w-0 space-y-4">
            <CodeBlock code="relate --database ./linkmap.rl --read-only --mode envelope &quot;MATCH (n) RETURN count(n) AS n&quot;" label="query" />
            <p className="text-sm text-ink-soft">
              The store is <code className="font-mono text-[0.85em]">linkmap.rl</code> at the repo root, opened read-only. In the browser, the same engine runs as WebAssembly and loads only the slice of the register that one company needs.{' '}
              <Link to="/how-it-works" className="font-medium text-teal underline underline-offset-4">How the graph is built</Link>.
            </p>
            <Separator />
            <ul className="grid gap-3 sm:grid-cols-2">
              {dataSources.map((source) => (
                <li key={source.id} className="text-sm">
                  <a href={source.url} className="font-medium text-teal underline underline-offset-4">{source.name}</a>
                  <span className="block text-ink-soft">{source.publisher}, {source.snapshot}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="bg-teal-deep text-white">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-14 sm:px-6 md:flex-row md:items-center">
          <div>
            <h2 className="font-heading text-3xl font-semibold">Open a company and read its memo</h2>
            <p className="mt-2 text-[#b4cbc5]">{site.disclaimer}</p>
          </div>
          <Link to="/screen" className={cn(buttonVariants({ size: 'lg' }), 'h-12 gap-2 bg-white px-6 text-base text-teal-deep hover:bg-[#e4efec]')}>
            Screen a company <ArrowRightIcon />
          </Link>
        </div>
      </section>
    </>
  );
}
