import { Link, useParams } from 'react-router-dom';
import { ArrowRightIcon } from 'lucide-react';
import { ChainSteps } from '@/components/ChainSteps';
import { CodeBlock } from '@/components/CodeBlock';
import { PageHeader } from '@/components/PageHeader';
import { CONTAINER } from '@/components/Section';
import { Seo } from '@/components/Seo';
import { repoFile } from '@/components/SourceLine';
import { buttonVariants } from '@/components/ui/button';
import { caseBySlug, caseMeta, caseStudies, type CaseStudy } from '@/content/cases';
import { ROUTES } from '@/lib/routes';
import { cn } from '@/lib/utils';
import NotFound from './NotFound';

function CaseList() {
  return (
    <>
      <Seo route={ROUTES.cases} />
      <PageHeader eyebrow="Cases" title="Six cases from the register">
        Each is a real company in the register snapshot, with the memo that found it. Every number on these pages is read from a results file in the repository.
      </PageHeader>
      <div className={cn(CONTAINER, 'py-12 sm:py-16')}>
        <ol className="divide-y divide-border border-y border-border">
          {caseStudies.map((study) => (
            <li key={study.slug}>
              <Link to={`/cases/${study.slug}`} className="group grid gap-x-10 gap-y-1 py-6 sm:grid-cols-[11rem_1fr_auto] sm:items-baseline">
                <span className="text-sm text-muted-foreground">{study.topic}</span>
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold tracking-[-0.012em] group-hover:underline group-hover:decoration-primary group-hover:underline-offset-4">{study.title}</h2>
                  <p className="mt-1 max-w-[64ch] text-muted-foreground">{study.summary}</p>
                </div>
                <span className="num hidden font-mono text-sm text-muted-foreground sm:block">{study.subject.id}</span>
              </Link>
            </li>
          ))}
        </ol>
      </div>
    </>
  );
}

function CaseChainPanel({ study }: { study: CaseStudy }) {
  if (!study.chain.path.length) return null;
  const listed = new Set(study.chain.listed);
  return (
    <figure className="rounded-lg border border-border bg-card">
      <div className="border-b border-border px-5 py-3">
        <p className="text-sm font-medium">{study.chain.closesLoop ? 'The loop' : 'The chain'}</p>
      </div>
      <div className="p-5">
        <ChainSteps
          path={study.chain.path}
          lo={study.chain.lo}
          hi={study.chain.hi}
          tagsOf={(name) => (listed.has(name) ? [study.chain.listedOn ?? ''] : [])}
          firstIsPerson={study.chain.firstIsPerson}
          lastLabel={study.chain.closesLoop ? 'back to the start' : 'the company screened'}
        />
        {study.chainCaption ? <figcaption className="mt-4 border-t border-border pt-3 text-sm text-muted-foreground">{study.chainCaption}</figcaption> : null}
      </div>
      {study.rulings.length ? (
        <dl className="grid grid-cols-3 border-t border-border">
          {study.rulings.map((ruling) => (
            <div key={ruling.regime} className="border-r border-border px-4 py-3 last:border-r-0">
              <dt className="text-xs text-muted-foreground">{ruling.regime}</dt>
              <dd className={cn('mt-0.5 text-sm font-medium', ruling.tone === 'blocked' ? 'text-danger' : 'text-foreground')}>{ruling.word}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </figure>
  );
}

function CaseDetail({ study }: { study: CaseStudy }) {
  const index = caseStudies.indexOf(study);
  const next = caseStudies[(index + 1) % caseStudies.length];
  return (
    <>
      <Seo route={caseMeta(study.slug)} />
      <PageHeader eyebrow={<Link to="/cases" className="inline-flex min-h-6 items-center hover:underline hover:underline-offset-4">Cases</Link>} title={study.title}>
        {study.summary}
      </PageHeader>
      <div className={cn(CONTAINER, 'grid gap-12 py-12 sm:py-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:gap-16')}>
        <article className="min-w-0">
          <p className="text-sm text-muted-foreground">
            {study.subject.idLabel} <span className="num font-mono text-foreground">{study.subject.id}</span>
          </p>
          <div className="mt-4 max-w-[64ch] space-y-5 text-lg leading-relaxed">
            {study.body.map((paragraph) => <p key={paragraph.slice(0, 40)}>{paragraph}</p>)}
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link to={study.memo.to} className={cn(buttonVariants({ size: 'lg' }), 'h-11 gap-1.5 px-5')}>
              {study.memo.label}
              <ArrowRightIcon aria-hidden="true" />
            </Link>
          </div>
          <div className="mt-10 max-w-[64ch]">
            <p className="mb-2 text-sm text-muted-foreground">Or run it on the store from the repository</p>
            <CodeBlock code={study.command} label="command" />
          </div>
        </article>
        <aside className="min-w-0 space-y-6">
          <CaseChainPanel study={study} />
          <dl className="divide-y divide-border rounded-lg border border-border bg-card">
            {study.facts.map((fact) => (
              <div key={fact.label} className="px-5 py-4">
                <dd className="num text-2xl font-semibold tracking-[-0.02em]">{fact.value}</dd>
                <dt className="mt-1 text-sm text-muted-foreground">{fact.label}</dt>
                <dd>
                  <a href={repoFile(fact.file)} className="path inline-flex min-h-11 items-center text-muted-foreground">{fact.file}</a>
                </dd>
              </div>
            ))}
          </dl>
        </aside>
      </div>
      {next && next !== study ? (
        <div className="border-t border-border">
          <div className={cn(CONTAINER, 'py-10')}>
            <p className="text-sm text-muted-foreground">Next case</p>
            <Link to={`/cases/${next.slug}`} className="group mt-1 inline-flex min-h-11 items-center gap-2 text-xl font-semibold tracking-[-0.012em]">
              {next.title}
              <ArrowRightIcon aria-hidden="true" className="size-5 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </div>
        </div>
      ) : null}
    </>
  );
}

export default function Cases() {
  const { slug } = useParams();
  if (!slug) return <CaseList />;
  const study = caseBySlug(slug);
  return study ? <CaseDetail study={study} /> : <NotFound />;
}

