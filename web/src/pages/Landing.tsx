import { TourLink } from '@/tour/TourLauncher';
import { Seo } from '@/components/Seo';
import { ROUTES } from '@/lib/routes';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRightIcon, SearchIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CodeBlock } from '@/components/CodeBlock';
import { HeroDossier } from '@/components/HeroDossier';
import { repoFile } from '@/components/SourceLine';
import { TryItTabs } from '@/components/TryItTabs';
import { dataSources, examples, features, hero, problems, site } from '@/content';

const SECTION = 'mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16';
const PREVIEW = ['two-laws', 'chains', 'threshold-25', 'designation-date', 'flags', 'rerunnable-memo'];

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
      <form onSubmit={submit} role="search" className="flex flex-col gap-2 sm:flex-row">
        <label htmlFor="hero-query" className="sr-only">{hero.searchLabel}</label>
        <Input
          id="hero-query"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={hero.searchPlaceholder}
          autoComplete="off"
          className="h-12 px-4 sm:flex-1 md:text-base"
        />
        <Button type="submit" size="lg">
          <SearchIcon />
          Screen
        </Button>
      </form>
      <p className="eyebrow mt-6">{hero.examplesLead}</p>
      <ul className="mt-2 border-t border-rule">
        {examples.slice(0, 3).map((example) => (
          <li key={example.number} className="border-b border-rule">
            <Link to={`/screen/${example.number}`} className="group flex min-h-11 items-baseline justify-between gap-4 py-2.5 text-sm">
              <span className="font-medium group-hover:underline">{example.name}<span className="ml-2 font-normal text-ink-soft">{example.chip}</span></span>
              <span className="num shrink-0 font-mono text-[0.8125rem] text-ink-soft">{example.number}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SectionHead({ id, eyebrow, title, aside }: { id: string; eyebrow: string; title: string; aside?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2 border-b border-ink pb-4">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h2 id={id} className="mt-2 font-heading text-2xl font-medium sm:text-3xl">{title}</h2>
      </div>
      {aside}
    </div>
  );
}

export default function Landing() {
  const preview = PREVIEW.map((id) => features.find((feature) => feature.id === id)).filter((feature) => feature != null);
  const around = features.filter((feature) => feature.around);
  return (
    <>
      <Seo route={ROUTES.home} />
      <section className="border-b border-rule">
        <div className="mx-auto grid max-w-6xl gap-12 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1.1fr_0.9fr] lg:gap-16">
          <div className="lg:pt-4">
            <p className="eyebrow">UK company ownership and sanctions</p>
            <h1 className="display mt-4 text-4xl sm:text-5xl lg:text-[3.5rem]">Who really owns this company, and do sanctions reach it?</h1>
            <p className="prose-measure mt-6 text-lg text-ink-soft">LinkMap follows the Companies House register up through chains of owners, then applies the US 50% rule and the UK owned-or-controlled test to the same graph. Every line of the memo is a Cypher query you can run again.</p>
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
          eyebrow="Measured on the 1 December 2026 register"
          title="What a register page does not show"
          aside={<Link to="/results" className="link inline-flex min-h-11 items-center text-sm font-medium">Every result and its script</Link>}
        />
        <ul className="grid divide-y divide-rule lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          {problems.map((problem) => (
            <li key={problem.title} className="flex flex-col py-8 lg:px-8 lg:first:pl-0 lg:last:pr-0">
              <h3 className="font-heading text-lg">{problem.title}</h3>
              <p className="figure-number mt-6 text-4xl">{problem.number.value}</p>
              <p className="mt-3 text-sm text-ink-soft">{problem.number.label}</p>
              <p className="mt-auto flex flex-col pt-4 text-sm">
                <a href={repoFile(problem.source.script)} className="link inline-flex min-h-11 items-center break-all font-mono text-[0.8125rem]">{problem.source.script}</a>
                <a href={repoFile(problem.source.file)} className="link inline-flex min-h-11 items-center break-all font-mono text-[0.8125rem]">{problem.source.file}</a>
              </p>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="cases" className="border-y border-rule bg-sheet">
        <div className={SECTION}>
          <SectionHead id="cases" eyebrow="Real companies" title="Six companies, six kinds of finding" />
          <ul>
            {examples.map((example) => (
              <li key={example.number} className="border-b border-rule">
                <Link to={`/screen/${example.number}`} className="group grid gap-x-8 gap-y-2 py-6 md:grid-cols-[18rem_1fr]">
                  <span>
                    <span className="eyebrow block">{example.chip}</span>
                    <span className="mt-1 block font-heading text-xl font-medium group-hover:underline">{example.name}</span>
                    <span className="num mt-1 block font-mono text-[0.8125rem] text-ink-soft">{example.number}</span>
                  </span>
                  <span className="text-ink-soft line-clamp-3">{example.story}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="how" className={SECTION}>
        <SectionHead id="how" eyebrow="How it works" title="What the memo computes" aside={<Link to="/how-it-works" className="link inline-flex min-h-11 items-center text-sm font-medium">How the graph is built</Link>} />
        <dl className="grid gap-x-12 md:grid-cols-2">
          {preview.map((feature) => (
            <div key={feature.id} className="border-b border-rule py-6">
              <dt className="font-heading text-lg font-semibold">{feature.title}</dt>
              <dd className="mt-2 text-ink-soft">{feature.body}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-8 grid gap-4 md:grid-cols-[12rem_1fr]">
          <p className="eyebrow pt-3">Also in the tool</p>
          <ul className="flex flex-wrap gap-x-8">
            {around.map((feature) => (
              <li key={feature.id}>
                <Link to={feature.to ?? '/screen'} className="link inline-flex min-h-11 items-center text-sm font-medium">{feature.title}</Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section aria-labelledby="try" className="border-y border-rule bg-sheet">
        <div className={SECTION}>
          <SectionHead id="try" eyebrow="Try it" title="Three ways, in a minute" />
          <div className="mt-8 max-w-3xl">
            <TryItTabs />
          </div>
        </div>
      </section>

      <section aria-labelledby="where" className={SECTION}>
        <SectionHead id="where" eyebrow="Provenance" title="Where the database is" />
        <div className="grid gap-8 pt-8 lg:grid-cols-[1fr_1fr] lg:gap-16">
          <div className="min-w-0 space-y-4">
            <p className="text-ink-soft">One file in the repository, opened read-only. Clone it and every line of a memo can be run again.</p>
            <CodeBlock code="relate --database ./linkmap.rl --read-only --mode envelope &quot;MATCH (n) RETURN count(n) AS n&quot;" label="query" />
            <p className="text-sm text-ink-soft">In the browser the same engine runs as WebAssembly and loads only the slice of the register that one company needs.</p>
          </div>
          <ul className="border-t border-rule">
            {dataSources.map((source) => (
              <li key={source.id} className="border-b border-rule py-1 text-sm">
                <a href={source.url} className="link inline-flex min-h-11 items-center font-medium">{source.name}</a>
                <span className="-mt-2 block pb-2 text-ink-soft">{source.publisher}, {source.snapshot}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="border-t border-rule">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-12 sm:px-6 md:flex-row md:items-center">
          <div>
            <h2 className="font-heading text-2xl font-medium sm:text-3xl">Open a company and read its memo</h2>
            <p className="mt-2 text-sm text-ink-soft">{site.disclaimer}</p>
          </div>
          <Button size="lg" render={<Link to="/screen" />} nativeButton={false}>
            Screen a company <ArrowRightIcon />
          </Button>
        </div>
      </section>
    </>
  );
}
